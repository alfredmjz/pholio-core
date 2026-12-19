import { postDueAccountCharges } from "@/lib/account-charges-job";
import { schedules } from "@/lib/job-schedules";
import { signedJob } from "@/lib/qstash-jobs";

export const maxDuration = 300;
export const POST = signedJob(schedules.charges.path, async () => {
	const result = await postDueAccountCharges();
	if (!result.success) throw new Error("charges job incomplete");
});
