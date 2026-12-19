import { Client } from "@upstash/qstash";
import { siteOrigin } from "@/lib/neon/site-origin";
import { reminderDb } from "@/lib/reminder-db";
import { loadReminderItems, remindersFor, type ReminderUser } from "@/lib/reminder-jobs";
import type { DueReminder } from "@/lib/reminders";
import { createAdminClient } from "@/lib/supabase/server";

export function eventKey(r: DueReminder) {
	return `${r.kind}:${r.refId}:${r.dueDate}`;
}

type Candidate = ReminderUser & { local_day: string };

// The row lock and daily marker commit with the inbox and outbox, before any network send.
async function stage(user: Candidate, reminders: DueReminder[]) {
	await reminderDb(async (sql) => {
		const claimed = await sql`update users set reminders_checked_on=${user.local_day} where id=${user.id}
 and (reminders_checked_on is null or reminders_checked_on<${user.local_day}) returning id`;
		if (!claimed.length || !reminders.length) return;
		if (user.notify_in_app)
			await sql`insert into notifications ${sql(
				reminders.map((r) => ({
					user_id: user.id,
					kind: r.kind,
					ref_id: r.refId,
					due_date: r.dueDate,
					name: r.name,
					detail: r.detail,
					amount: r.amount,
				}))
			)} on conflict(user_id,kind,ref_id,due_date) do nothing`;

		const history = await sql<{ subscription_id: string | null; items: string[] }[]>`
 select subscription_id,items from notification_deliveries where user_id=${user.id} and status<>'skipped'
 union all select null,jsonb_agg(kind||':'||ref_id::text||':'||due_date::text)
 from notification_sends where user_id=${user.id} and kind<>'test' having count(*)>0`;
		const devices = await sql<{ id: string }[]>`select id from push_subscriptions where user_id=${user.id}`;
		const targets: (string | null)[] = devices.map((d) => d.id);
		if (user.notify_email) targets.push(null);
		for (const target of targets) {
			const seen = new Set(history.filter((row) => row.subscription_id === target).flatMap((row) => row.items));
			const fresh = reminders.map(eventKey).filter((key) => !seen.has(key));
			if (fresh.length)
				await sql`insert into notification_deliveries(user_id,subscription_id,channel,items)
 values(${user.id},${target},${target ? "push" : "email"},${sql.json(fresh)})`;
		}
	});
}

async function scan() {
	const users = await reminderDb(
		(sql) => sql<Candidate[]>`
 select u.id,u.email,t.name as timezone,u.locale,u.default_currency,u.notify_lead_days,u.notify_in_app,u.notify_email,
 clock.local_now::date::text as local_day
 from users u left join pg_timezone_names t on t.name=u.timezone
 cross join lateral (select now() at time zone coalesce(t.name,'America/Toronto') as local_now) clock
 where (notify_in_app or notify_email or exists(select 1 from push_subscriptions s where s.user_id=u.id))
 and clock.local_now::time>=notify_time and (reminders_checked_on is null or reminders_checked_on<clock.local_now::date)
 order by reminders_checked_on nulls first,u.id limit 100`
	);
	if (!users.length) return;
	const items = await loadReminderItems(
		createAdminClient(),
		users.map((user) => user.id)
	);
	const results = await Promise.allSettled(
		users.map(async (user) => stage(user, remindersFor(user, items.get(user.id)!).reminders))
	);
	if (results.some((r) => r.status === "rejected")) throw Error("Reminder scan incomplete");
}

async function publish() {
	const client = new Client({ token: process.env.QSTASH_TOKEN! });
	const url = new URL("/api/cron/reminders/deliver", siteOrigin()).href;
	const jobs = await reminderDb(async (sql) => {
		for (const table of ["notification_sends", "notifications", "notification_deliveries"]) {
			await sql`delete from ${sql(table)} where created_at<now()-interval '60 days'`;
		}
		// Reclaim interrupted sends and lost publish acknowledgments after a bounded lease.
		await sql`update notification_deliveries set status='failed' where status in ('processing','queued','pending')
 and available_at<=now() and (attempts>=5 or created_at<now()-interval '23 hours')`;
		return sql<
			{ id: string }[]
		>`update notification_deliveries set status='queued',available_at=now()+interval '15 minutes'
 where id in (select id from notification_deliveries where status in ('pending','queued','processing')
 and available_at<=now() order by available_at limit 100 for update skip locked) returning id`;
	});
	if (!jobs.length) return;
	const results = await client.batchJSON(
		jobs.map(({ id }) => ({
			url,
			body: { deliveryId: id },
			deduplicationId: id,
			retries: 3,
			retryDelay: "60000 * pow(2, retried)",
		}))
	);
	if (results.length !== jobs.length || results.some((result) => !result.messageId)) throw Error("Incomplete publish");
}

export async function scheduleReminders() {
	if (!process.env.QSTASH_TOKEN) throw Error("Missing QStash token");
	try {
		await scan();
	} finally {
		await publish();
	}
}
