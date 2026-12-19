import { verifyHandshake } from "@/scripts/verify-handshake";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { handshakeOrigin, syncOrigin } from "@/app/allocations/handshake/config";
import { status, tick, retrySync, groups } from "@/app/allocations/handshake/actions";
import { pendingBills, syncAll } from "@/app/allocations/handshake/sync";

const keys = ["HANDSHAKE_ORIGIN", "HANDSHAKE_SYNC_KEY", "HANDSHAKE_LOCAL_FIXTURE", "VERCEL", "PGRST_DB_URI"];
const original = keys.map((key) => process.env[key]);
beforeEach(() => {
	for (const key of keys) delete process.env[key];
});
afterEach(() => {
	keys.forEach((key, i) => {
		const value = original[i];
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	});
});

test("an unconfigured deployment needs no database, auth session or Handshake tables", async () => {
	expect(await status()).toEqual({ data: { enabled: false, failed: false, due: false } });
	expect(await tick()).toEqual({ data: { enabled: false, failed: false, changed: false } });
	expect(await pendingBills("unused", "2026-12")).toEqual([]);
	expect(await syncAll()).toEqual({ failed: 0, total: 0 });
	expect((await groups("")).error).toContain("not configured");
	expect((await retrySync()).error).toContain("not configured");
});

test("a valid origin can support manual imports without activating automatic sync", async () => {
	process.env.HANDSHAKE_ORIGIN = "https://handshake.test/";
	expect(handshakeOrigin()).toBe("https://handshake.test");
	for (const key of ["", "bad", "z".repeat(64)]) {
		process.env.HANDSHAKE_SYNC_KEY = key;
		expect(syncOrigin()).toBeNull();
		expect((await status()).data?.enabled).toBe(false);
	}
	process.env.HANDSHAKE_SYNC_KEY = "ab".repeat(32);
	expect(syncOrigin()).toBe("https://handshake.test");
});

test("invalid URLs and hosted HTTP fixtures cannot start sync", () => {
	process.env.HANDSHAKE_SYNC_KEY = "ab".repeat(32);
	for (const origin of ["invalid", "http://example.test", "https://user:pass@example.test", "http://127.0.0.1:15492"]) {
		process.env.HANDSHAKE_ORIGIN = origin;
		expect(syncOrigin()).toBeNull();
	}
	process.env.HANDSHAKE_LOCAL_FIXTURE = "true";
	expect(syncOrigin()).toBe("http://127.0.0.1:15492");
	process.env.VERCEL = "1";
	expect(syncOrigin()).toBeNull();
});

test("readiness distinguishes disabled, manual, malformed and configured deployments", async () => {
	let calls = 0;
	const available = async () => {
		calls++;
		return true;
	};
	expect(await verifyHandshake(available)).toBe("disabled");
	process.env.HANDSHAKE_SYNC_KEY = "bad";
	await expect(verifyHandshake(available)).rejects.toThrow("HANDSHAKE_ORIGIN");
	process.env.HANDSHAKE_ORIGIN = "https://example.test/api";
	await expect(verifyHandshake(available)).rejects.toThrow("HANDSHAKE_ORIGIN");
	process.env.HANDSHAKE_ORIGIN = "https://example.test";
	await expect(verifyHandshake(available)).rejects.toThrow("64 hexadecimal");
	expect(calls).toBe(0);
	delete process.env.HANDSHAKE_SYNC_KEY;
	expect(await verifyHandshake(available)).toBe("manual");
	process.env.HANDSHAKE_SYNC_KEY = "ab".repeat(32);
	await expect(
		verifyHandshake(async () => {
			throw Error("sensitive detail");
		})
	).rejects.toThrow("migrations");
	expect(await verifyHandshake(available)).toBe("sync");
});
