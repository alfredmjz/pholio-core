import { syncAll } from "@/app/allocations/handshake/sync";
import { schedules } from "@/lib/job-schedules";
import { signedJob } from "@/lib/qstash-jobs";

export const maxDuration = 300;
export const POST = signedJob(schedules.handshake.path, async () => {
	const result = await syncAll();
	if (result.failed) throw new Error("handshake job incomplete");
});
