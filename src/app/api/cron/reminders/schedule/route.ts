import { signedReminder } from "@/lib/qstash-reminders";
import { scheduleReminders } from "@/lib/reminder-outbox";
export const POST = signedReminder("/api/cron/reminders/schedule", scheduleReminders);
