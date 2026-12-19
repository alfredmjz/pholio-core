import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import { database } from "@/lib/neon/transport";
import { syncKey, syncOrigin } from "./config";
import { read, ImportError } from "./feed";
import { uuid, scopeSchema, snapshot, suggest, type Preferences } from "./model";

const payload = z
	.object({
		userId: uuid,
		groups: z.array(
			z
				.object({ id: uuid, name: z.string().min(1), pendingIds: z.array(uuid) })
				.and(snapshot)
				.refine((g) => g.pendingIds.every((id) => g.expenses.some((b) => b.id === id)))
		),
	})
	.refine((data) => new Set(data.groups.map((g) => g.id)).size === data.groups.length);
function key() {
	const value = syncKey();
	if (!value) throw new ImportError("Handshake sync needs a server encryption key.");
	return Buffer.from(value, "hex");
}
function binding(user: string) {
	return Buffer.from(user + "|" + new URL(process.env.HANDSHAKE_ORIGIN!).origin);
}
export function seal(user: string, token: string) {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", key(), iv);
	cipher.setAAD(binding(user));
	const bytes = Buffer.concat([cipher.update(token), cipher.final()]);
	return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64");
}
export function unseal(user: string, encoded: string) {
	const bytes = Buffer.from(encoded, "base64");
	const cipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12));
	cipher.setAAD(binding(user));
	cipher.setAuthTag(bytes.subarray(12, 28));
	return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString();
}
export async function asUser<T>(user: string, task: (sql: TransactionSql) => Promise<T>) {
	return database().begin(async (sql) => {
		await sql`select set_config('role','authenticated',true),set_config('request.jwt.claims',${JSON.stringify({ role: "authenticated", sub: user })},true)`;
		return task(sql);
	});
}
const POLL_AGE_MS = 45000;
function due(synced: Date | null) {
	return !synced || Date.now() - synced.getTime() > POLL_AGE_MS;
}

export async function connectionStatus(user: string) {
	return asUser(user, async (sql) => {
		const [row] = await sql`select failed,synced_at from handshake_connections where user_id=${user}`;
		return { enabled: !!row, failed: !!row?.failed, due: !!row && due(row.synced_at) };
	});
}
export async function connection(user: string) {
	return asUser(user, async (sql) => {
		const [row] =
			await sql`select display_name,ciphertext,generation,owner_id,failed,synced_at from handshake_connections where user_id=${user}`;
		if (!row) return null;
		return {
			name: row.display_name as string | null,
			failed: Boolean(row.failed),
			synced: row.synced_at as Date | null,
			owner: String(row.owner_id),
			generation: String(row.generation),
			token: () => unseal(user, row.ciphertext),
		};
	});
}
export async function disconnect(user: string) {
	await asUser(user, async (sql) => {
		await sql`delete from handshake_pairings where user_id=${user}`;
		await sql`delete from handshake_connections where user_id=${user}`;
	});
}
export async function confirmed(token: string) {
	return payload.parse(await read(scopeSchema.shape.token.parse(token), "spending"));
}
export async function synchronize(user: string, newToken?: string, verified?: { userId: string; displayName: string }) {
	const before = await connection(user);
	if (!newToken && !before) return false;
	return writeSync(user, before, newToken, verified);
}

type Saved = Awaited<ReturnType<typeof connection>>;
export async function refreshConnection(user: string, mode: "poll" | "retry" | "scheduled") {
	const saved = await connection(user);
	if (!saved) return { enabled: false, failed: false, changed: false };
	if (mode === "poll" && !due(saved.synced)) return { enabled: true, failed: saved.failed, changed: false };
	const changed = await writeSync(user, saved);
	return { enabled: true, failed: false, changed };
}

// Reuse the read that decided freshness. Recheck the generation under lock after spending arrives.
async function writeSync(
	user: string,
	before: Saved,
	newToken?: string,
	verified?: { userId: string; displayName: string }
) {
	try {
		const data = await confirmed(newToken ?? before!.token());
		if (newToken && (!verified || data.userId !== verified.userId || before))
			throw new ImportError("Account changed. Start again.");
		if (before && data.userId !== before.owner)
			throw new ImportError("Disconnect the current Handshake account first.");
		return await asUser(user, async (sql) => {
			// Compare generations after the network request so a late response cannot undo a disable or a newer sync.
			await sql`select pg_advisory_xact_lock(hashtextextended(${user},0))`;
			const [current] = await sql`select generation from handshake_connections where user_id=${user} for update`;
			if (current?.generation !== before?.generation) throw new ImportError("Connection changed. Please try again.");
			if (newToken) {
				await sql`insert into handshake_connections(user_id,owner_id,ciphertext,display_name) values(${user},${data.userId},${seal(user, newToken)},${verified!.displayName})`;
			}
			const changed = await applySnapshot(sql, user, data);
			await sql`update handshake_connections set generation=gen_random_uuid(),synced_at=now(),failed=false where user_id=${user}`;
			return changed;
		});
	} catch (error) {
		if (before && !newToken)
			await asUser(user, async (sql) => {
				await sql`update handshake_connections set failed=true where user_id=${user} and generation=${before.generation}`;
			});
		throw error;
	}
}

async function applySnapshot(sql: TransactionSql, user: string, data: z.infer<typeof payload>) {
	const groups = data.groups.map((g) => g.id);
	if (!groups.length) return false;
	const preferences =
		await sql`select group_id,owner_id,choices from handshake_preferences where user_id=${user} and group_id=any(${groups}::uuid[])`;
	if (preferences.some((p) => p.owner_id !== data.userId))
		throw new ImportError("A group belongs to another Handshake connection.");
	// Pin each group to its original owner even before the first category review.
	await sql`insert into handshake_preferences(user_id,group_id,owner_id)
 select ${user},gid,${data.userId} from unnest(${groups}::uuid[]) gid on conflict do nothing`;
	const all = data.groups.flatMap((g) =>
		g.expenses.map((b) => ({ ...b, group: g.id, groupName: g.name, pending: g.pendingIds.includes(b.id) }))
	);
	const bills = all.filter((b) => !b.pending);
	const pending = all
		.filter((b) => b.pending)
		.map(({ group, groupName, id, entryDate, description, amountCents }) => ({
			group,
			groupName,
			id,
			entryDate,
			description,
			amountCents,
		}));
	const [prior] = await sql`select pending from handshake_connections where user_id=${user}`;
	const combined = [...pending, ...prior.pending.filter((p: { group: string }) => !groups.includes(p.group))];
	const changedPending =
		await sql`update handshake_connections set pending=${sql.json(combined)} where user_id=${user} and pending is distinct from ${sql.json(combined)}::jsonb`;
	const months = [...new Set(all.map((b) => b.entryDate.slice(0, 7)))];
	await sql`insert into allocations(user_id,year,month)
 select ${user},left(m,4)::int,right(m,2)::int from unnest(${months}::text[]) m on conflict do nothing`;
	const categories = await sql`select c.id,c.name,a.year||'-'||lpad(a.month::text,2,'0') as month
 from allocation_categories c join allocations a on c.allocation_id=a.id where c.user_id=${user} and a.user_id=${user}`;
	const previous = await sql`select t.handshake_bill,t.handshake_group,t.category_id,c.name,t.handshake_category,
 t.handshake_auto and t.handshake_target is not distinct from t.category_id as automatic,
 to_char(t.transaction_date,'YYYY-MM') as month
 from transactions t left join allocation_categories c on c.id=t.category_id
 where t.user_id=${user} and t.handshake_group=any(${groups}::uuid[]) for update of t`;
	const existing = new Map(previous.map((p) => [p.handshake_group + ":" + p.handshake_bill, p]));
	const input = bills.map((b) => {
		const old = existing.get(b.group + ":" + b.id);
		const month = b.entryDate.slice(0, 7);
		const available = categories.filter((c) => c.month === month);
		const prefs: Preferences = preferences.find((p) => p.group_id === b.group)?.choices ?? {};
		const automatic = !old || !!old.automatic;
		const name = automatic
			? suggest(
					b,
					available.map((c) => String(c.name)),
					prefs
				).name
			: old.name;
		const target =
			!automatic && old.month === month ? old.category_id : (available.find((c) => c.name === name)?.id ?? null);
		return {
			bill: b.id,
			gid: b.group,
			title: b.description || "Shared bill",
			day: b.entryDate,
			cents: b.amountCents,
			source_key: b.category,
			target,
			automatic,
		};
	});
	const removed = await sql`delete from transactions where user_id=${user} and handshake_owner=${data.userId}
 and handshake_group=any(${groups}::uuid[]) and not(handshake_bill=any(${bills.map((b) => b.id)}::uuid[]))`;
	const written =
		await sql`insert into transactions as t(user_id,handshake_owner,handshake_group,handshake_bill,source,name,amount,transaction_date,category_id,handshake_auto,handshake_category,handshake_target)
 select ${user},${data.userId},gid,bill,'handshake',left(title,200),-cents/100,day,target,automatic,source_key,target
 from jsonb_to_recordset(${sql.json(input)}) as r(gid uuid,bill uuid,title text,day date,cents numeric,target uuid,automatic boolean,source_key text)
 where exists(select from transactions x where x.user_id=${user} and x.handshake_group=gid and x.handshake_bill=bill)
 or not exists(select from transactions x where x.user_id=${user} and x.handshake_bill is null and x.transaction_date=day and x.amount=-cents/100)
 on conflict(user_id,handshake_group,handshake_bill) do update set
 name=excluded.name,amount=excluded.amount,transaction_date=excluded.transaction_date,category_id=excluded.category_id,
 handshake_auto=excluded.handshake_auto,handshake_category=excluded.handshake_category,handshake_target=excluded.handshake_target
 where t.handshake_owner=excluded.handshake_owner and
 (t.name,t.amount,t.transaction_date,t.category_id,t.handshake_auto,t.handshake_category) is distinct from
 (excluded.name,excluded.amount,excluded.transaction_date,excluded.category_id,excluded.handshake_auto,excluded.handshake_category)`;
	return changedPending.count + removed.count + written.count > 0;
}

export type PendingBill = {
	id: string;
	groupName: string;
	entryDate: string;
	description: string;
	amountCents: number;
};
export async function pendingBills(user: string, month: string): Promise<PendingBill[]> {
	if (!syncOrigin()) return [];
	return asUser(user, async (sql) => {
		const [row] = await sql`select pending from handshake_connections where user_id=${user}`;
		return ((row?.pending ?? []) as PendingBill[]).filter((b) => b.entryDate.startsWith(month + "-"));
	});
}
export async function syncAll() {
	if (!syncOrigin()) return { failed: 0, total: 0 };
	const users = await database().begin(async (sql) => {
		await sql`set local role service_role`;
		return sql`select user_id from handshake_connections order by synced_at nulls first`;
	});
	let failed = 0;
	for (let i = 0; i < users.length; i += 4) {
		const results = await Promise.allSettled(
			users.slice(i, i + 4).map((row) => refreshConnection(row.user_id, "scheduled"))
		);
		failed += results.filter((r) => r.status === "rejected").length;
	}
	return { failed, total: users.length };
}
