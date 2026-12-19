"use server";
import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { ActionError } from "@/lib/action-result";
import { defineAction } from "@/lib/define-action.server";
import { SESSION } from "@/lib/neon/identity";
import { reminderDb } from "@/lib/reminder-db";
import { push, subscriptionSchema, vapidSettings, type Device } from "@/lib/web-push";

async function session() {
	const value = (await cookies()).get(SESSION)?.value;
	if (!value) throw new ActionError("unauthorized", "Sign in again to use push notifications.");
	return createHash("sha256").update(value).digest("hex");
}

export const enablePush = defineAction("enablePush", [subscriptionSchema], async (ctx, subscription) => {
	if (ctx.kind === "demo" || !vapidSettings()) throw new ActionError("failed", "Push is unavailable.");
	const { endpoint, keys } = subscription;
	const digest = await session();
	await reminderDb(async (sql) => {
		// Replacing a browser subscription also cancels any jobs for its old endpoint.
		await sql`delete from push_subscriptions
			where user_id=${ctx.userId} and session_digest=${digest} and endpoint<>${endpoint}`;
		const [device] = await sql`
			insert into push_subscriptions(user_id,session_digest,endpoint,p256dh,auth)
			values(${ctx.userId},${digest},${endpoint},${keys.p256dh},${keys.auth})
			on conflict(endpoint) do update set session_digest=excluded.session_digest,p256dh=excluded.p256dh,auth=excluded.auth
			where push_subscriptions.user_id=excluded.user_id returning id`;
		if (!device) throw new ActionError("failed", "Remove the previous subscription from this browser and try again.");
	});
});

export const devicePush = defineAction(
	"devicePush",
	[z.enum(["status", "disable", "test"]), z.string().max(2048)],
	async (ctx, action, endpoint) => {
		if (ctx.kind === "demo") return false;
		const digest = await session();
		const result = await reminderDb(async (sql) => {
			const owner = sql`user_id=${ctx.userId} and endpoint=${endpoint} and session_digest=${digest}`;
			if (action === "disable") {
				await sql`delete from push_subscriptions where ${owner}`;
				return false;
			}
			if (action === "status") return !!(await sql`select id from push_subscriptions where ${owner}`).length;
			const [device] = await sql<Device[]>`
				update push_subscriptions set last_test=now()
				where ${owner} and (last_test is null or last_test<now()-interval '1 minute')
				returning endpoint,p256dh,auth`;
			if (!device) throw new ActionError("failed", "Wait a minute before sending another test.");
			return device;
		});
		if (typeof result === "boolean") return result;
		if ((await push(result, randomUUID(), true)) === "sent") return true;
		await reminderDb(
			(sql) => sql`delete from push_subscriptions
			where user_id=${ctx.userId} and endpoint=${endpoint} and session_digest=${digest}`
		);
		return false;
	}
);
