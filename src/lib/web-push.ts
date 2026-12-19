import { sendNotification } from "web-push";
import { z } from "zod";

export function validEndpoint(endpoint: string) {
	try {
		const url = new URL(endpoint);
		if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash) return false;
		return (
			["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(url.hostname) ||
			url.hostname.endsWith(".push.apple.com") ||
			url.hostname.endsWith(".notify.windows.com")
		);
	} catch {
		return false;
	}
}
export const subscriptionSchema = z.object({
	endpoint: z.string().max(2048).refine(validEndpoint, "This browser’s push service isn’t supported."),
	keys: z.object({ p256dh: z.string().regex(/^B[A-Za-z0-9_-]{86}$/), auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/) }),
});

export function vapidSettings() {
	const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
	if (
		!publicKey ||
		!privateKey ||
		!subject ||
		process.env.VERCEL_ENV === "preview" ||
		process.env.NEXT_PUBLIC_USE_SAMPLE_DATA === "true"
	)
		return null;
	return { publicKey, privateKey, subject };
}
export interface Device {
	endpoint: string;
	p256dh: string;
	auth: string;
}
export async function push(device: Device, id: string, test = false) {
	const vapidDetails = vapidSettings();
	if (!vapidDetails || !validEndpoint(device.endpoint)) throw Error("Push unavailable");
	try {
		await sendNotification(
			{ endpoint: device.endpoint, keys: { auth: device.auth, p256dh: device.p256dh } },
			JSON.stringify({ id, test }),
			{ vapidDetails, TTL: 3600, timeout: 10000, topic: id.replaceAll("-", "") }
		);
		return "sent";
	} catch (e) {
		if (e && typeof e === "object" && "statusCode" in e && (e.statusCode === 404 || e.statusCode === 410))
			return "expired";
		throw Error("Push service unavailable");
	}
}
