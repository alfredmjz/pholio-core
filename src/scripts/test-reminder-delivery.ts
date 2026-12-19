// Called only by the disposable PostgreSQL smoke harness, before the application starts.
import assert from "node:assert/strict";
import postgres from "postgres";
import { checkScheduledJobs } from "./test-scheduled-jobs";
import { scheduleReminders } from "@/lib/reminder-outbox";
import { mock } from "bun:test";
import { database } from "@/lib/neon/transport";
import { identity } from "@/lib/neon/identity";

const { PGPORT, PGHOST, PGDATABASE, PGPASSWORD, PHOLIO_REMINDER_FIXTURE } = process.env;
assert(
	PGHOST === "127.0.0.1" &&
		PGDATABASE === "pholio_ci" &&
		PGPASSWORD &&
		PHOLIO_REMINDER_FIXTURE &&
		(PGPORT === "15491" || PGPORT === "55432")
);
const local = `${PGHOST}:${PGPORT}/pholio_ci`;
Object.assign(process.env, {
	PGRST_DB_URI: `postgres://pholio_gateway:${PHOLIO_REMINDER_FIXTURE}@${local}`,
	IDENTITY_DATABASE_URL: `postgres://pholio_identity:${PHOLIO_REMINDER_FIXTURE}@${local}`,
	PHOLIO_DIRECT: "true",
	NEXT_PUBLIC_SITE_URL: "https://pholio.test",
	RESEND_API_KEY: "fixture",
	VAPID_PUBLIC_KEY: "fixture",
	VAPID_PRIVATE_KEY: "fixture",
	VAPID_SUBJECT: "mailto:test@pholio.test",
	QSTASH_TOKEN: "fixture",
	QSTASH_URL: "https://queue.test",
});
const sql = postgres({
	host: PGHOST,
	port: Number(PGPORT),
	database: PGDATABASE,
	username: "postgres",
	password: PGPASSWORD,
});
const published: string[] = [];
let emailAttempts = 0;
globalThis.fetch = Object.assign(
	async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : input);
		if (url.hostname === "queue.test") {
			const messages = JSON.parse(String(init?.body));
			for (const message of messages) {
				const body = JSON.parse(message.body);
				assert.deepEqual(Object.keys(body), ["deliveryId"]);
				published.push(body.deliveryId);
			}
			return Response.json(messages.map(() => ({ messageId: "queued" })));
		}
		assert.equal(url.hostname, "api.resend.com");
		assert(new Headers(init?.headers).has("Idempotency-Key"));
		return new Response(null, { status: ++emailAttempts === 1 ? 503 : 200 });
	},
	{ preconnect: fetch.preconnect }
);
const sent: string[] = [];
mock.module("web-push", () => ({
	sendNotification: async (_: unknown, payload: string) => {
		const message = JSON.parse(payload);
		assert.deepEqual(Object.keys(message).sort(), ["id", "test"]);
		sent.push(message.id);
	},
}));
const { deliverReminder } = await import("@/lib/reminder-delivery");
const uid = crypto.randomUUID();
try {
	await sql`insert into auth.users(id,email) values(${uid},'reminder@pholio.test')`;
	await sql`update users set timezone='UTC',notify_email=true,notify_time='00:00' where id=${uid}`;
	await sql`insert into auth.sessions(digest,user_id) values('fixture',${uid})`;
	await sql`insert into push_subscriptions(user_id,session_digest,endpoint,p256dh,auth) values(${uid},'fixture','https://fcm.googleapis.com/fcm/send/fixture','test','test')`;
	await sql`insert into recurring_expenses(user_id,name,amount,billing_period,next_due_date,category)
 values(${uid},'Example',10,'1:months',(now() at time zone 'UTC')::date,'bill')`;
	await Promise.all([scheduleReminders(), scheduleReminders()]);
	const jobs = await sql`select id,channel from notification_deliveries where user_id=${uid}`;
	assert.equal(jobs.length, 2);
	assert.equal(published.length, 2);
	assert.equal((await sql`select id from notifications where user_id=${uid}`).length, 1);
	const email = jobs.find((j) => j.channel === "email")!.id;
	await assert.rejects(deliverReminder(email));
	await Promise.all([deliverReminder(email), deliverReminder(email)]);
	assert.equal(emailAttempts, 2);
	assert.equal((await sql`select status from notification_deliveries where id=${email}`)[0].status, "sent");

	const push = jobs.find((j) => j.channel === "push")!.id;
	await Promise.all([deliverReminder(push), deliverReminder(push)]);
	assert.deepEqual(sent, [push]);
	await sql`update users set reminders_checked_on=null where id=${uid}`;
	await scheduleReminders();
	assert.equal(published.length, 2);
	await sql`update recurring_expenses set is_active=false where user_id=${uid}`;
	await sql`update notification_deliveries set status='queued' where id=${push}`;
	await deliverReminder(push);
	assert.deepEqual(sent, [push]);
	assert.equal((await sql`select status from notification_deliveries where id=${push}`)[0].status, "skipped");
	await sql`delete from auth.sessions where user_id=${uid}`;
	assert.equal((await sql`select id from push_subscriptions where user_id=${uid}`).length, 0);
	await checkScheduledJobs(sql, uid);
	console.info("Reminder scheduling, retries, replay, cancellation and sign-out passed");
} finally {
	await sql`delete from auth.users where id=${uid}`;
	await Promise.all([sql.end(), database().end(), identity().end()]);
}
