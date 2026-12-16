import assert from "node:assert/strict";
import { identity } from "@/lib/neon/identity";
import { createAdminClient } from "@/lib/supabase/server";
import { GET as interest } from "@/app/api/cron/process-interest/route";
import { GET as charges } from "@/app/api/cron/post-account-charges/route";
import { GET as reminders } from "@/app/api/cron/send-reminders/route";

// Never run global jobs on a populated or unrecognized environment.
assert.equal(process.env.PHOLIO_TEST_PROJECT, "shiny-shadow-84437382");
assert.equal(
	new URL(process.env.IDENTITY_DATABASE_URL!).hostname,
	"ep-odd-field-aqllhkho.c-8.us-east-1.aws.neon.tech"
);
assert.equal(new URL(process.env.PGRST_DB_URI!).hostname, new URL(process.env.IDENTITY_DATABASE_URL!).hostname);
assert.equal(process.env.POSTGREST_URL, "http://127.0.0.1:55875");
assert.equal(process.env.NEXT_PUBLIC_USE_SAMPLE_DATA, "false");
assert(!process.env.RESEND_API_KEY && process.env.CRON_SECRET);
const sql = identity();
try {
	const users = await sql`select id,email from auth.users`;
	const profiles = await createAdminClient().from("users").select("id,email").throwOnError();
	assert(users.length > 0 && users.length === profiles.data.length);
	assert(
		users.every(
			(u) =>
				/^e2e-[\w-]+@pholio\.test$/.test(u.email) && profiles.data.some((p) => p.id === u.id && p.email === u.email)
		)
	);
	for (const [name, run] of Object.entries({ interest, charges, reminders })) {
		const url = "http://127.0.0.1:3100/api/cron/" + name;
		assert.equal((await run(new Request(url))).status, 401);
		const result = await run(new Request(url, { headers: { authorization: "Bearer " + process.env.CRON_SECRET } }));
		assert.equal(result.status, 200);
		const data = await result.json();
		assert.equal(data.failed ?? 0, 0);
		console.info(name, "authorized and unauthorized responses passed");
	}
} finally {
	await sql.end();
}
