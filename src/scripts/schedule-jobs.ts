import { Client } from "@upstash/qstash";
import { schedules } from "@/lib/job-schedules";
import { siteOrigin } from "@/lib/neon/site-origin";

export async function setupJobs(expectedOrigin: string | undefined) {
	const origin = siteOrigin();
	if (
		!process.env.QSTASH_TOKEN ||
		origin.protocol !== "https:" ||
		expectedOrigin !== origin.origin ||
		process.env.VERCEL_ENV === "preview" ||
		process.env.NEXT_PUBLIC_USE_SAMPLE_DATA === "true"
	)
		throw Error("Pass the production HTTPS origin matching NEXT_PUBLIC_SITE_URL and configure QSTASH_TOKEN.");
	const client = new Client({ token: process.env.QSTASH_TOKEN, devMode: false });
	for (const { scheduleId, path, cron } of Object.values(schedules)) {
		await client.schedules.create({
			scheduleId,
			destination: new URL(path, origin).href,
			cron,
			method: "POST",
			body: "{}",
			retries: 3,
			retryDelay: "60000 * pow(2, retried)",
		});
		console.info("Saved", scheduleId, cron, "UTC", origin.origin);
	}
}
if (import.meta.main) await setupJobs(process.argv[2]);
