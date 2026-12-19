import { z } from "zod";

const DAY = 86400;
export const LOGO_MAX_AGE = 7 * DAY;
const brands = z.array(z.object({ name: z.string(), domain: z.string() })).max(10);
const image = z.object({ data: z.base64().min(1), contentType: z.string().regex(/^image\/[\w.+-]+(?:;[^\r\n]*)?$/i) });

type Store = {
	get(key: string): Promise<string | null>;
	set(key: string, value: string, mode: "EX", ttl: number): Promise<unknown>;
	close(): void;
};
async function connect(): Promise<Store | null> {
	const url = process.env.REDIS_URL?.trim();
	if (!url || typeof Bun === "undefined") return null;
	const { RedisClient } = await import("bun");
	const client = new RedisClient(url, { connectionTimeout: 300, autoReconnect: false });
	await client.connect();
	return client;
}

// A Redis outage must not disable logo lookups or permanently disable caching.
export function createLogoCache(open = connect, now = Date.now) {
	let pending: Promise<Store | null> | undefined;
	let retryAt = 0;

	async function lookup<T>(key: string, ttl: number, schema: z.ZodType<T>, load: () => Promise<T>) {
		let store: Store | null = null;
		const current = now() >= retryAt ? (pending ??= open()) : undefined;
		function unavailable() {
			if (!current || pending !== current) return;
			pending = undefined;
			retryAt = now() + 30000;
			store?.close();
		}
		if (current) {
			try {
				store = await current;
				const raw = await store?.get(key);
				if (raw) {
					try {
						const parsed = schema.safeParse(JSON.parse(raw));
						if (parsed.success) return { value: parsed.data, hit: true };
					} catch {
						/* A malformed entry is a miss. */
					}
				}
			} catch {
				unavailable();
				store = null;
			}
		}
		const value = await load();
		if (store) {
			// SET with EX writes the value and its lifetime atomically.
			const writer = store;
			void Promise.resolve()
				.then(() => writer.set(key, JSON.stringify(value), "EX", ttl))
				.catch(unavailable);
		}
		return { value, hit: false };
	}
	return {
		search: (query: string, load: () => Promise<z.infer<typeof brands>>) =>
			lookup("logo:search:" + query.trim().toLowerCase(), DAY, brands, load),
		image: (domain: string, load: () => Promise<z.infer<typeof image>>) =>
			lookup("logo:" + domain.toLowerCase(), LOGO_MAX_AGE, image, load),
	};
}
export const logoCache = createLogoCache();
