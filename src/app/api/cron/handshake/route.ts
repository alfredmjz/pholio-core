import { withCronAuth } from "@/lib/cron-auth";
import { syncAll } from "@/app/allocations/handshake/sync";

export const maxDuration = 300;
export const GET = withCronAuth("sync Handshake", async () => {
	if (process.env.NEXT_PUBLIC_USE_SAMPLE_DATA === "true") return Response.json({ total: 0 });
	const result = await syncAll();
	return Response.json(result, { status: result.failed ? 503 : 200 });
});
