import { expect, test, spyOn } from "bun:test";
import { NextRequest } from "next/server";
import { GET as search } from "@/app/api/logos/search/route";
import { GET as image } from "@/app/api/logos/[domain]/route";
import { createLogoCache } from "@/lib/logo-cache";

const results = [{ name: "Example", domain: "example.org" }];
const picture = { data: "YWJj", contentType: "image/png" };
function memory() {
	const rows = new Map<string, string>();
	const expiry = new Map<string, number>();
	return {
		rows,
		expiry,
		close() {},
		async get(key: string) {
			return rows.get(key) ?? null;
		},
		async set(key: string, value: string, mode: "EX", ttl: number) {
			if (mode !== "EX") throw Error();
			rows.set(key, value);
			expiry.set(key, ttl);
		},
	};
}

test("logo search and images cache separately with atomic expiry and real hits", async () => {
	const db = memory();
	const cache = createLogoCache(async () => db);
	expect((await cache.search(" Example ", async () => results)).hit).toBe(false);
	expect(await cache.search("example", async () => [])).toEqual({ value: results, hit: true });
	expect((await cache.image("Example.org", async () => picture)).hit).toBe(false);
	expect(
		await cache.image("example.org", async () => {
			throw Error();
		})
	).toEqual({ value: picture, hit: true });
	expect(db.expiry.get("logo:search:example")).toBe(86400);
	expect(db.expiry.get("logo:example.org")).toBe(604800);
});

test("malformed entries reload and failed upstream requests stay uncached", async () => {
	const db = memory();
	const cache = createLogoCache(async () => db);
	for (const raw of ["{", "null", "[{}]"]) {
		db.rows.set("logo:search:example", raw);
		expect(await cache.search("example", async () => results)).toEqual({ value: results, hit: false });
	}
	await expect(
		cache.image("missing.test", async () => {
			throw Error("missing");
		})
	).rejects.toThrow("missing");
	expect(db.rows.has("logo:missing.test")).toBe(false);
});

test("outages temporarily bypass Redis and a later lookup reconnects", async () => {
	let now = 0,
		attempts = 0;
	const db = memory();
	const cache = createLogoCache(
		async () => {
			if (++attempts === 1) throw Error("offline");
			return db;
		},
		() => now
	);
	const load = () => cache.search("example", async () => results);
	expect((await load()).hit).toBe(false);
	expect((await load()).hit).toBe(false);
	expect(attempts).toBe(1);
	now = 30001;
	expect((await load()).hit).toBe(false);
	expect((await load()).hit).toBe(true);
	expect(attempts).toBe(2);
});

test("read and write failures do not discard origin data", async () => {
	for (const method of ["get", "set"] as const) {
		const db = memory();
		db[method] = async () => {
			throw Error("offline");
		};
		const cache = createLogoCache(async () => db);
		expect(await cache.image("example.org", async () => picture)).toEqual({ value: picture, hit: false });
	}
});

test("both routes serve upstream results as misses with Redis unset", async () => {
	const keys = ["REDIS_URL", "LOGO_DEV_SECRET_KEY", "NEXT_PUBLIC_LOGO_DEV_TOKEN"];
	const old = keys.map((k) => process.env[k]);
	const fetcher = spyOn(globalThis, "fetch");
	try {
		delete process.env.REDIS_URL;
		process.env.LOGO_DEV_SECRET_KEY = "example";
		process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN = "pk_example";
		fetcher.mockResolvedValueOnce(Response.json(results));
		const res = await search(new NextRequest("https://example.test/api/logos/search?q=Example"));
		expect(res.headers.get("x-cache")).toBe("MISS");
		expect(await res.json()).toEqual({ results });
		fetcher.mockResolvedValueOnce(new Response("abc", { headers: { "content-type": "image/png" } }));
		const logo = await image(new NextRequest("https://example.test/api/logos/example.org"), {
			params: Promise.resolve({ domain: "example.org" }),
		});
		expect(logo.headers.get("x-cache")).toBe("MISS");
		expect(await logo.text()).toBe("abc");
	} finally {
		fetcher.mockRestore();
		keys.forEach((key, i) => {
			if (old[i] === undefined) delete process.env[key];
			else process.env[key] = old[i];
		});
	}
});
