import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import type { Sql } from "postgres";
import { POST as interest } from "@/app/api/cron/process-interest/route";
import { POST as charges } from "@/app/api/cron/post-account-charges/route";
import { POST as handshake } from "@/app/api/cron/handshake/route";
import { schedules } from "@/lib/job-schedules";

// Run after the disposable database and intercepted fetch are set up in test-reminder-delivery.
export async function checkScheduledJobs(sql: Sql, uid: string) {
	const key = randomUUID();
	Object.assign(process.env, {
		QSTASH_CURRENT_SIGNING_KEY: key,
		QSTASH_NEXT_SIGNING_KEY: randomUUID(),
		NEXT_PUBLIC_USE_SAMPLE_DATA: "false",
		HANDSHAKE_ORIGIN: "",
		HANDSHAKE_SYNC_KEY: "",
	});
	const account = randomUUID();
	await sql`insert into accounts(id,user_id,name,account_type_id,current_balance,interest_rate)
 select ${account},${uid},'Fixture',id,1000,0.12 from account_types where code='savings' and user_id is null limit 1`;
	await sql`insert into account_charges(user_id,account_id,name,frequency,amount,charge_day,next_charge_date)
 values(${uid},${account},'Fixture','monthly',5,1,date_trunc('month',now() at time zone 'America/Toronto')::date)`;
	const handlers = { interest, charges, handshake };
	for (const name of ["interest", "charges", "handshake"] as const) {
		const url = new URL(schedules[name].path, process.env.NEXT_PUBLIC_SITE_URL).href;
		const body = "{}";
		const signature = await new SignJWT({ body: createHash("sha256").update(body).digest("base64url") })
			.setIssuer("Upstash")
			.setSubject(url)
			.setExpirationTime("1m")
			.setProtectedHeader({ alg: "HS256" })
			.sign(new TextEncoder().encode(key));
		const run = handlers[name];
		assert.equal(
			(await run(new Request(url, { method: "POST", headers: { authorization: "Bearer obsolete" } }))).status,
			401
		);
		const invoke = () => run(new Request(url, { method: "POST", headers: { "upstash-signature": signature }, body }));
		if (name === "interest") {
			// Reject one account in the disposable database to exercise the partial-failure response.
			await sql`alter table account_transactions add constraint fixture_reject_interest check(transaction_type <> 'interest') not valid`;
			try {
				assert.equal((await invoke()).status, 503);
			} finally {
				await sql`alter table account_transactions drop constraint fixture_reject_interest`;
			}
		}
		const responses = await Promise.all([invoke(), invoke()]);
		assert.deepEqual(
			responses.map((r) => r.status),
			[204, 204],
			name
		);
	}
	const rows =
		await sql`select transaction_type,amount::text from account_transactions where account_id=${account} order by transaction_type`;
	assert.deepEqual(
		rows.map((row) => [row.transaction_type, Number(row.amount)]),
		[
			["fee", -5],
			["interest", 10],
		]
	);
	console.info("Signed job routes and concurrent financial delivery checks passed");
}
