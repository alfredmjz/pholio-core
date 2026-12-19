import { afterEach, expect, mock, test } from "bun:test";
import { createLogoLoader, logoUrl } from "@/lib/service-logo";

const original = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = original;
});

test("only accepts a publishable key and a valid host", () => {
	expect(logoUrl("https://Brand.com/", " pk_example ")).toBe("https://img.logo.dev/brand.com?token=pk_example");
	expect(logoUrl("brand.com", "sk_private")).toBeNull();
	expect(logoUrl("brand.com", undefined)).toBeNull();
	expect(logoUrl("brand.com?token=extra", "pk_example")).toBeNull();
});

test("one unauthorized request stops concurrent and subsequent logo requests", async () => {
	const request = mock(async () => new Response(null, { status: 401 }));
	globalThis.fetch = request as unknown as typeof fetch;
	const load = createLogoLoader();
	expect(await Promise.all([load("a"), load("b"), load("a")])).toEqual([null, null, null]);
	expect(await load("c")).toBeNull();
	expect(request).toHaveBeenCalledTimes(1);
});

test("a missing logo does not block other brands and matching requests share a response", async () => {
	const request = mock(async (url: string) =>
		url === "a"
			? new Response(null, { status: 404 })
			: new Response("image", { headers: { "content-type": "image/png" } })
	);
	globalThis.fetch = request as unknown as typeof fetch;
	const load = createLogoLoader();
	const [missing, logo, duplicate] = await Promise.all([load("a"), load("b"), load("b")]);
	expect(missing).toBeNull();
	expect(logo?.type).toBe("image/png");
	expect(logo).toBe(duplicate);
	expect(request).toHaveBeenCalledTimes(2);
});
