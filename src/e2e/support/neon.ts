import { randomBytes, createHash } from "node:crypto";
import { identity } from "@/lib/neon/identity";
import { createAdminClient } from "@/lib/supabase/server";
import { assertTestEnvironment } from "./test-environment";

export function adminClient() {
	assertTestEnvironment(process.env);
	const sql = identity();
	return Object.assign(createAdminClient(), {
		auth: {
			admin: {
				async createUser({ email }: { email: string; email_confirm: boolean }) {
					if (!/^e2e-[\w-]+@pholio\.test$/.test(email)) throw Error("Synthetic users only");
					const [user] = await sql`insert into auth.users(email) values(${email}) returning id`;
					return { data: { user }, error: null as Error | null };
				},
				async generateLink({ email }: { email: string; type: string }) {
					if (!/^e2e-[\w-]+@pholio\.test$/.test(email)) throw Error("Synthetic users only");
					const raw = randomBytes(32).toString("hex");
					const digest = createHash("sha256").update(raw).digest("hex");
					await sql`insert into auth.links(digest,email) values(${digest},${email})`;
					return { data: { properties: { hashed_token: raw } }, error: null as Error | null };
				},
				async getUserById(id: string) {
					const [user] = await sql`select id from auth.users where id=${id}`;
					return { data: { user: user ?? null } };
				},
			},
		},
	});
}
