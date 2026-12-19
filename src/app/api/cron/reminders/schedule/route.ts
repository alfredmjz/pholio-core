import { schedules } from "@/lib/job-schedules";
import { signedJob } from "@/lib/qstash-jobs";
import { scheduleReminders } from "@/lib/reminder-outbox";
export const POST = signedJob(schedules.reminders.path, scheduleReminders);
