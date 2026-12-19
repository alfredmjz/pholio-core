import { Receiver } from "@upstash/qstash";
import { siteOrigin } from "@/lib/neon/site-origin";
import { Logger } from "@/lib/logger";

export function signedReminder(path: string, run: (body: string) => Promise<void>) {
	return async function POST(request: Request) {
		if (process.env.VERCEL_ENV === "preview" || process.env.NEXT_PUBLIC_USE_SAMPLE_DATA === "true")
			return new Response(null, { status: 404 });
		const { QSTASH_CURRENT_SIGNING_KEY: currentSigningKey, QSTASH_NEXT_SIGNING_KEY: nextSigningKey } = process.env;
		if (!currentSigningKey || !nextSigningKey) return new Response(null, { status: 503 });
		const signature = request.headers.get("upstash-signature");
		const body = await request.text();
		const receiver = new Receiver({ currentSigningKey, nextSigningKey, devMode: false });
		if (
			!signature ||
			!(await receiver.verify({ signature, body, url: new URL(path, siteOrigin()).href }).catch(() => false))
		)
			return new Response(null, { status: 401 });
		try {
			await run(body);
			return new Response(null, { status: 204 });
		} catch {
			Logger.error("Reminder job failed", { path });
			return new Response(null, { status: 503 });
		}
	};
}
