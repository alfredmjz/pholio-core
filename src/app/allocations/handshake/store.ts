import { createHash } from "node:crypto";
import { database } from "@/lib/neon/transport";
import { confirmed, connection } from "./sync";
import { ImportError, feed } from "./feed";
import { suggest, preferences, type Choice, type Scope, type Previous, type Preferences, type Review } from "./model";

export async function reconcile(
	user: string,
	scope: Scope,
	confirm?: { revision: string; choices: Choice[] }
): Promise<Review> {
	// Read again before committing. Never reconcile an error or an unreviewed change.
	const saved = await connection(user);
	const snapshot = saved ? await confirmed(saved.token()) : null;
	const selected = snapshot?.groups.find((g) => g.id === scope.group);
	if (saved && (!selected || snapshot?.userId !== saved.owner)) throw new ImportError("Group unavailable.");
	const { owner, expenses } =
		saved && selected
			? {
					owner: saved.owner,
					expenses: selected.expenses.filter(
						(b) => !selected.pendingIds.includes(b.id) && b.entryDate.startsWith(scope.month + "-")
					),
				}
			: await feed(scope);
	const { month, group } = scope;
	const first = month + "-01";
	const [year, num] = month.split("-").map(Number);
	return database().begin(async (sql) => {
		await sql`select set_config('role','authenticated',true),set_config('request.jwt.claims',${JSON.stringify({ role: "authenticated", sub: user })},true)`;
		await sql`select pg_advisory_xact_lock(hashtextextended(${user},0))`;
		const [current] = await sql`select generation from handshake_connections where user_id=${user}`;
		if (current?.generation !== saved?.generation) throw new ImportError("Sync changed. Review again.");
		const [budget] =
			await sql`select id from allocations where user_id=${user} and year=${year} and month=${num} for update`;
		if (!budget) throw new ImportError("Start this month's budget first.");
		const categories =
			await sql`select id,name from allocation_categories where allocation_id=${budget.id} and user_id=${user} order by id for update`;
		const targets = new Map<string, string>(categories.map((c) => [c.name, c.id]));
		const names = [...targets.keys()];
		const [settings] =
			await sql`select owner_id,choices from handshake_preferences where user_id=${user} and group_id=${group} for update`;
		if (settings && settings.owner_id !== owner)
			throw new ImportError("Reconnect with the original Handshake account for this group.");
		const prefs: Preferences = settings?.choices ?? {};
		const ids = new Set(expenses.map((e) => e.id));
		const prior = await sql<
			Previous[]
		>`select t.handshake_bill as id,t.name,t.transaction_date::text as date,(-t.amount*100)::bigint::text as cents,c.name as target
 from transactions t left join allocation_categories c on t.category_id=c.id
 where t.user_id=${user} and t.handshake_group=${group} and
 ((t.transaction_date>=${first}::date and t.transaction_date<${first}::date+interval '1 month') or t.handshake_bill=any(${[...ids]}::uuid[]))
 order by t.id for update of t`;
		const manual =
			await sql`select name,transaction_date::text as date,(-amount*100)::bigint::text as cents from transactions
 where user_id=${user} and handshake_bill is null and amount<0 and transaction_date>=${first}::date and transaction_date<${first}::date+interval '1 month' order by id`;
		const revision = createHash("sha256")
			.update(JSON.stringify([user, owner, group, month, budget.id, categories, prefs, prior, manual, expenses]))
			.digest("hex");
		const removed = prior.filter((p) => !ids.has(p.id));
		const rows = expenses.map((bill) => {
			const previous = prior.find((p) => p.id === bill.id);
			const possible = manual
				.filter((m) => m.date === bill.entryDate && m.cents === String(bill.amountCents))
				.map((m) => String(m.name));
			const { name, reason } = suggest(bill, names, prefs, previous);
			const preferred = bill.category ? prefs[bill.category] : undefined;
			const remember =
				!!bill.category &&
				preferred === undefined &&
				!previous &&
				name !== null &&
				!possible.length &&
				expenses.find((e) => e.category === bill.category)?.id === bill.id;
			return {
				...bill,
				previous,
				possible,
				reason,
				preferred,
				choice: { id: bill.id, name, remember, create: false, skip: !previous && possible.length > 0 },
			};
		});
		const review = { revision, names, removed, rows };
		if (!confirm) return review;
		if (revision !== confirm.revision) throw new ImportError("The bills or budget changed. Go back and review again.");
		const choices = confirm.choices;
		const next = preferences(review, choices, prefs);
		await sql`insert into handshake_preferences(user_id,group_id,owner_id,choices) values(${user},${group},${owner},${sql.json(next)})
 on conflict(user_id,group_id) do update set choices=excluded.choices`;
		for (const row of rows) {
			const choice = choices.find((c) => c.id === row.id)!;
			if (choice.skip) continue;
			if (choice.name && !targets.has(choice.name)) {
				const [created] =
					await sql`insert into allocation_categories(user_id,allocation_id,name) values(${user},${budget.id},${choice.name}) returning id`;
				targets.set(choice.name, created.id);
			}
			const category = choice.name ? targets.get(choice.name)! : null;
			await sql`insert into transactions(user_id,handshake_owner,handshake_group,handshake_bill,source,name,amount,transaction_date,category_id)
 values(${user},${owner},${group},${row.id},'handshake',left(${row.description || "Shared bill"},200),-${row.amountCents}::numeric/100,${row.entryDate},${category})
 on conflict(user_id,handshake_group,handshake_bill) do update set
 name=excluded.name,amount=excluded.amount,transaction_date=excluded.transaction_date,category_id=excluded.category_id,handshake_auto=false`;
		}
		if (removed.length)
			await sql`delete from transactions where user_id=${user} and handshake_group=${group} and handshake_owner=${owner} and handshake_bill=any(${removed.map((r) => r.id)}::uuid[])`;
		return review;
	});
}
