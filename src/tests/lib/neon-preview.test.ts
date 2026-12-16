import { test, expect } from "bun:test";
import { siteOrigin } from "@/lib/neon/site-origin";
import { compile } from "@/lib/neon/query";

test("preview sign-in links stay on the deployment", () => {
	expect(
		siteOrigin({
			VERCEL_ENV: "preview",
			VERCEL_URL: "preview-1.vercel.app",
			NEXT_PUBLIC_SITE_URL: "https://example.com",
		}).origin
	).toBe("https://preview-1.vercel.app");
	expect(() => siteOrigin({ VERCEL_ENV: "preview", VERCEL_URL: "preview.vercel.app/redirect" })).toThrow();
	expect(() => siteOrigin({ VERCEL_ENV: "preview" })).toThrow();
});
test("direct adapter binds input and fails closed on unsupported operations", () => {
	const url = new URL("https://database.invalid/accounts");
	url.searchParams.set("name", "eq.O'Reilly");
	const query = compile(url, "GET", "", null);
	expect(query.args).toEqual(["O'Reilly"]);
	expect(query.sql).not.toContain("O'Reilly");
	expect(() => compile(new URL("https://database.invalid/auth.users"), "GET", "", null)).toThrow();
	expect(() => compile(new URL("https://database.invalid/users"), "DELETE", "", null)).toThrow();
	const deletion = compile(new URL("https://database.invalid/users?id=eq.fixture"), "DELETE", "", undefined);
	expect(deletion.sql).toContain('where p."id"=$1');
	expect(deletion.args).toEqual(["fixture"]);
	expect(() => compile(new URL("https://database.invalid/rpc/unknown"), "POST", "", {})).toThrow();
});
