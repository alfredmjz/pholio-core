import { expect, spyOn, test } from "bun:test";
import { Logger } from "@/lib/logger";
import { issue } from "@/lib/neon/identity";

test("sign-in diagnostics identify bad configuration without logging private input", async () => {
	const env = { ...process.env };
	const log = spyOn(Logger, "error").mockImplementation(() => {});
	try {
		process.env.VERCEL = "1";
		process.env.VERCEL_ENV = "production";
		process.env.NEXT_PUBLIC_SITE_URL = "https://example.com";
		process.env.IDENTITY_DATABASE_URL = "postgresql://wrong:private@db.invalid/example";
		await expect(issue("private@example.com")).rejects.toThrow("Sign-in unavailable");
		expect(log.mock.calls).toEqual([["Sign-in link failure", { stage: "identity-config", code: "UNKNOWN" }]]);
	} finally {
		process.env = env;
		log.mockRestore();
	}
});
