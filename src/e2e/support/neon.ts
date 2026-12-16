import { randomBytes, createHash } from "node:crypto";
import { identity } from "@/lib/neon/identity";
import { createAdminClient } from "@/lib/supabase/server";

export function adminClient() {
	const localCI = process.env.GITHUB_ACTIONS === "true" && process.env.PHOLIO_TEST_PROJECT === "local-ci";
	const host = localCI ? "127.0.0.1" : "ep-odd-field-aqllhkho.c-8.us-east-1.aws.neon.tech";
	if (
		new URL(process.env.PGRST_DB_URI!).hostname !== host ||
		(!localCI && process.env.PHOLIO_TEST_PROJECT !== "shiny-shadow-84437382") ||
		new URL(process.env.IDENTITY_DATABASE_URL!).hostname !== host ||
		process.env.PHOLIO_DIRECT !== "true" ||
		process.env.POSTGREST_URL !== "http://127.0.0.1:55875" ||
		process.env.RESEND_API_KEY
	)
		throw Error("Requires the isolated Pholio test environment");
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
