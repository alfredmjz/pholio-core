import { processGlobalMonthlyInterest } from "@/lib/monthly-interest";
import { schedules } from "@/lib/job-schedules";
import { signedJob } from "@/lib/qstash-jobs";

export const maxDuration = 300;
export const POST = signedJob(schedules.interest.path, async () => {
	const result = await processGlobalMonthlyInterest();
	if (!result.success) throw new Error("interest job incomplete");
});
