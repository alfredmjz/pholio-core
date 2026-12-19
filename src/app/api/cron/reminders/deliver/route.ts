import { z } from "zod";
import { signedJob } from "@/lib/qstash-jobs";
import { deliverReminder } from "@/lib/reminder-delivery";
export const POST = signedJob("/api/cron/reminders/deliver", async (body) => {
	const { deliveryId } = z.object({ deliveryId: z.uuid() }).parse(JSON.parse(body));
	await deliverReminder(deliveryId);
});
