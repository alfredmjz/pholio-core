import { Client } from "@upstash/qstash";
import { siteOrigin } from "@/lib/neon/site-origin";

const origin = siteOrigin();
if (
	!process.env.QSTASH_TOKEN ||
	origin.protocol !== "https:" ||
	process.argv[2] !== origin.origin ||
	process.env.VERCEL_ENV === "preview"
)
	throw Error("Pass the production HTTPS origin matching NEXT_PUBLIC_SITE_URL and configure QSTASH_TOKEN.");
await new Client({ token: process.env.QSTASH_TOKEN }).schedules.create({
	scheduleId: "pholio-reminders",
	destination: new URL("/api/cron/reminders/schedule", origin).href,
	cron: "*/5 * * * *",
	method: "POST",
	body: "{}",
	retries: 3,
});
console.info("Reminder schedule saved for", origin.origin);
