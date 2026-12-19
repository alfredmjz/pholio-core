import { z } from "zod";
import { signedReminder } from "@/lib/qstash-reminders";
import { deliverReminder } from "@/lib/reminder-delivery";
export const POST = signedReminder("/api/cron/reminders/deliver", async (body) => {
	const { deliveryId } = z.object({ deliveryId: z.uuid() }).parse(JSON.parse(body));
	await deliverReminder(deliveryId);
});
