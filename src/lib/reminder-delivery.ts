import { sendEmail } from "@/lib/email";
import { identity } from "@/lib/neon/identity";
import { siteOrigin } from "@/lib/neon/site-origin";
import { reminderDb } from "@/lib/reminder-db";
import {
	formatSettingsFor,
	loadReminderItems,
	reminderLinks,
	remindersFor,
	type ReminderUser,
} from "@/lib/reminder-jobs";
import { eventKey } from "@/lib/reminder-outbox";
import { buildReminderEmail } from "@/lib/reminders";
import { createAdminClient } from "@/lib/supabase/server";
import { push, type Device } from "@/lib/web-push";

interface Delivery {
	user_id: string;
	subscription_id: string | null;
	items: string[];
	attempts: number;
}
async function send(id: string, job: Delivery) {
	const [user] = await reminderDb(
		(sql) =>
			sql<
				ReminderUser[]
			>`select id,email,timezone,locale,default_currency,notify_lead_days,notify_email from users where id=${job.user_id}`
	);
	if (!user || (!job.subscription_id && !user.notify_email)) return "skipped";
	const items = await loadReminderItems(createAdminClient(), [user.id]);
	const due = remindersFor(user, items.get(user.id)!).reminders.filter((r) => job.items.includes(eventKey(r)));
	if (!due.length) return "skipped";
	if (!job.subscription_id) {
		const message = buildReminderEmail(due, formatSettingsFor(user), reminderLinks(siteOrigin().origin));
		const result = await sendEmail({ to: user.email, ...message }, id);
		if (!result.sent) throw Error("Email unavailable");
		return "sent";
	}
	const [device] = await reminderDb(
		(sql) => sql<
			(Device & { session_digest: string })[]
		>`select endpoint,p256dh,auth,session_digest from push_subscriptions
 where user_id=${user.id} and id=${job.subscription_id}`
	);
	if (!device) return "skipped";
	const sessions =
		await identity()`select 1 from auth.sessions where digest=${device.session_digest} and user_id=${user.id} and expires>now()`;
	if (sessions.length && (await push(device, id)) === "sent") return "sent";
	await reminderDb(
		(sql) =>
			sql`delete from push_subscriptions where id=${job.subscription_id} and user_id=${user.id} and session_digest=${device.session_digest}`
	);
	return "skipped";
}

export async function deliverReminder(id: string) {
	const [job] = await reminderDb(
		(sql) => sql<
			Delivery[]
		>`update notification_deliveries set status='processing',attempts=attempts+1,available_at=now()+interval '5 minutes'
 where id=${id} and status='queued' and attempts<5 and created_at>now()-interval '23 hours'
 returning user_id,subscription_id,items,attempts`
	);
	if (!job) return;
	let status: string;
	try {
		status = await send(id, job);
	} catch {
		await reminderDb(
			(sql) => sql`update notification_deliveries set status=case when attempts>=5 then 'failed' else 'queued' end,
 available_at=now()+interval '15 minutes' where id=${id} and attempts=${job.attempts} and status='processing'`
		);
		throw Error("Retry reminder");
	}
	await reminderDb(
		(
			sql
		) => sql`update notification_deliveries set status=${status},sent_at=case when ${status}::text='sent' then now() end
 where id=${id} and status='processing' and attempts=${job.attempts}`
	);
}
