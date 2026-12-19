// Run only against a disposable, freshly installed destination. Defaults to rollback.
import postgres from "postgres";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const source = process.env.SOURCE_DATABASE_URL;
const target = process.env.TARGET_DATABASE_URL;
assert(source && target && source !== target);
const src = postgres(source, { max: 1, prepare: false });
const dst = postgres(target, { max: 1, prepare: false });
const commit = process.argv.includes("--commit");
const tables =
	"users account_types accounts account_history recurring_expenses deleted_accounts allocations allocation_categories allocation_templates template_categories transactions account_transactions transaction_presets recurring_recorded_occurrences account_promotions contribution_rooms contribution_limits notification_sends notifications account_charges".split(
		" "
	);
const rollback = new Error("dry run");
try {
	await src.begin("isolation level repeatable read read only", async (from) => {
		await dst.begin(async (to) => {
			await to.unsafe(
				"LOCK TABLE auth.users," + tables.map((t) => "public." + t).join(",") + " IN ACCESS EXCLUSIVE MODE"
			);
			assert.equal((await to`select count(*) as n from auth.users`)[0].n, "0", "Destination already has identities");
			const fks =
				await to`select c.relname as name,conname,condeferrable,condeferred from pg_constraint k join pg_class c on c.oid=k.conrelid where c.relnamespace='public'::regnamespace and contype='f'`;
			for (const fk of fks) {
				assert(tables.includes(fk.name));
				await to`alter table public.${to(fk.name)} alter constraint ${to(fk.conname)} deferrable initially deferred`;
			}
			await to`set constraints all deferred`;
			await to`alter table auth.users disable trigger user`;
			const members = await from`select id,email,created_at::text as created_at from auth.users`;
			for (const member of members) {
				assert(member.email);
				await to`insert into auth.users(id,email,created_at) values(${member.id},${member.email},${member.created_at})`;
			}
			await to`alter table auth.users enable trigger user`;
			for (const name of tables) await to`alter table public.${to(name)} disable trigger user`;
			for (const name of tables) {
				const table = to(name);

				if (name === "account_types" || name === "contribution_limits") await to`delete from public.${table}`;
				else assert.equal((await to`select count(*) as n from public.${table}`)[0].n, "0");
				// Keep the JSON text opaque so JS never rounds a monetary value.
				const rows = await from.unsafe("select row_to_json(t)::text as payload from public." + name + " t");
				for (const { payload } of rows) {
					await to.unsafe(
						"insert into public." +
							name +
							" overriding system value select * from json_populate_record(null::public." +
							name +
							",$1::text::json)",
						[payload]
					);
				}
				assert.equal(Number((await to`select count(*) as n from public.${table}`)[0].n), rows.length);
				if (name === "users") {
					assert.equal(rows.length, members.length);
					const avatars = await to`select id,avatar_url from public.users where avatar_url is not null`;
					for (const { id, avatar_url } of avatars) {
						const leaf = new URL(avatar_url).pathname.split("/").at(-1)!;
						assert(/^[\w-]+\.(png|jpe?g|webp)$/i.test(leaf));
						const image = await readFile(join(process.env.AVATAR_DIR!, id, leaf));
						const mime =
							image[0] === 137
								? "image/png"
								: image[0] === 255
									? "image/jpeg"
									: image.toString("ascii", 8, 12) === "WEBP"
										? "image/webp"
										: null;
						assert(mime && image.length <= 2097152);
						await to`insert into auth.avatars(user_id,mime,image) values(${id},${mime},${image})`;
						await to`update public.users set avatar_url='/api/avatar' where id=${id}`;
					}
				}

				console.info(name, rows.length);
			}
			await to`set constraints all immediate`;
			for (const name of tables) await to`alter table public.${to(name)} enable trigger user`;
			for (const fk of fks) {
				const mode = !fk.condeferrable
					? "not deferrable"
					: fk.condeferred
						? "deferrable initially deferred"
						: "deferrable initially immediate";
				await to`alter table public.${to(fk.name)} alter constraint ${to(fk.conname)} ${to.unsafe(mode)}`;
			}
			const [{ next }] = await to`select (coalesce(max(id),0)+1)::text as next from public.notification_sends`;
			assert(/^\d+$/.test(next));
			await to.unsafe("alter table public.notification_sends alter column id restart with " + next);
			if (!commit) throw rollback;
		});
	});
	console.info("Transfer committed");
} catch (error) {
	if (error !== rollback) throw error;
	console.info("Verified and rolled back");
} finally {
	await Promise.all([src.end(), dst.end()]);
}
