import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, test, mock } from "bun:test";
import { SignJWT } from "jose";
import { signedJob } from "@/lib/qstash-jobs";
import { validEndpoint } from "@/lib/web-push";
import { toPreferenceColumns, toUserPreferences } from "@/app/settings/preferences";

const env = { ...process.env };
const path = "/api/cron/reminders/deliver";
const origin = "https://example.test";
const key = "fixture-current-key-for-signed-reminders";
beforeEach(() => {
	Object.assign(process.env, {
		QSTASH_CURRENT_SIGNING_KEY: key,
		QSTASH_NEXT_SIGNING_KEY: key + "2",
		NEXT_PUBLIC_SITE_URL: origin,
		NEXT_PUBLIC_USE_SAMPLE_DATA: "false",
		VERCEL_ENV: "production",
	});
});
afterEach(() => {
	process.env = { ...env };
});
async function request(body: string, secret = key) {
	const signature = await new SignJWT({ body: createHash("sha256").update("{}").digest("base64url") })
		.setIssuer("Upstash")
		.setSubject(origin + path)
		.setExpirationTime("1m")
		.setProtectedHeader({ alg: "HS256" })
		.sign(new TextEncoder().encode(secret));
	return new Request(origin + path, { method: "POST", headers: { "upstash-signature": signature }, body });
}
test("QStash verifies the raw body, signing key and destination before execution", async () => {
	const run = mock(async () => {});
	const handle = signedJob(path, run);
	expect((await handle(await request("changed"))).status).toBe(401);
	expect((await handle(await request("{}", "other"))).status).toBe(401);
	expect((await signedJob(path + "2", run)(await request("{}"))).status).toBe(401);
	expect(run).not.toHaveBeenCalled();
	expect((await handle(await request("{}", key + "2"))).status).toBe(204);
	expect(run).toHaveBeenCalledTimes(1);
});
test("disabled environments do no work and retryable failures return 503", async () => {
	const handle = signedJob(path, async () => {
		throw Error("temporary");
	});
	expect((await handle(await request("{}"))).status).toBe(503);
	process.env.VERCEL_ENV = "preview";
	expect((await handle(await request("{}"))).status).toBe(404);
	process.env.VERCEL_ENV = "production";
	delete process.env.QSTASH_CURRENT_SIGNING_KEY;
	expect((await handle(await request("{}"))).status).toBe(503);
	process.env.NEXT_PUBLIC_USE_SAMPLE_DATA = "true";
	expect((await handle(await request("{}"))).status).toBe(404);
});
test("push endpoints must belong to browser push services", () => {
	for (const host of [
		"fcm.googleapis.com",
		"updates.push.services.mozilla.com",
		"web.push.apple.com",
		"wns2-db5p.notify.windows.com",
	])
		expect(validEndpoint("https://" + host + "/test")).toBeTrue();
	for (const url of [
		"http://fcm.googleapis.com",
		"https://fcm.googleapis.com.example.org",
		"https://localhost",
		"https://web.push.apple.com:8080",
		"https://test@web.push.apple.com",
	])
		expect(validEndpoint(url)).toBeFalse();
});
test("time is saved at minute precision", () => {
	expect(toUserPreferences({ notify_time: "16:05:00" }).notifyTime).toBe("16:05");
	expect(toPreferenceColumns({ notifyTime: "00:00" }).columns).toEqual({ notify_time: "00:00" });
	for (const time of ["24:00", "12:60", "-1:30", "1:1"])
		expect(toPreferenceColumns({ notifyTime: time }).error).toBeDefined();
});
