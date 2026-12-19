import { expect, test } from "bun:test";
import { setupJobs } from "@/scripts/schedule-jobs";

test("setup targets only the configured origin and preserves all four UTC schedules on rerun", async () => {
	const env = { ...process.env };
	const original = globalThis.fetch;
	const calls: string[][] = [];
	try {
		Object.assign(process.env, {
			NEXT_PUBLIC_SITE_URL: "https://pholio.test",
			QSTASH_URL: "https://queue.test",
			QSTASH_TOKEN: "fixture",
			VERCEL_ENV: "production",
			NEXT_PUBLIC_USE_SAMPLE_DATA: "false",
		});
		globalThis.fetch = Object.assign(
			async (input: RequestInfo | URL, init?: RequestInit) => {
				const req = new Request(input, init);
				const header = (name: string) => req.headers.get("upstash-" + name) ?? "";
				calls.push([
					header("schedule-id"),
					header("cron"),
					header("method"),
					req.url.split("https://pholio.test")[1],
					header("retries"),
				]);
				return Response.json({ scheduleId: header("schedule-id") });
			},
			{ preconnect: original.preconnect }
		);
		await expect(setupJobs("https://other.test")).rejects.toThrow();
		expect(calls).toHaveLength(0);
		const expected = [
			["pholio-reminders", "*/5 * * * *", "POST", "/api/cron/reminders/schedule", "3"],
			["pholio-handshake", "15 8 * * *", "POST", "/api/cron/handshake", "3"],
			["pholio-process-interest", "0 0 1 * *", "POST", "/api/cron/process-interest", "3"],
			["pholio-post-account-charges", "0 9 * * *", "POST", "/api/cron/post-account-charges", "3"],
		];
		await setupJobs("https://pholio.test");
		await setupJobs("https://pholio.test");
		expect(calls).toEqual([...expected, ...expected]);
	} finally {
		process.env = env;
		globalThis.fetch = original;
	}
});
