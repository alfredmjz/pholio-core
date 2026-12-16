import { mock } from "bun:test";
import assert from "node:assert/strict";
assert.equal(new URL(process.env.POSTGREST_URL!).hostname, "127.0.0.1");
const host = new URL(process.env.IDENTITY_DATABASE_URL!).hostname;
assert.equal(new URL(process.env.PGRST_DB_URI!).hostname, host);
assert(
	host === "127.0.0.1" ||
		(host === "ep-odd-field-aqllhkho.c-8.us-east-1.aws.neon.tech" &&
			process.env.PHOLIO_TEST_PROJECT === "shiny-shadow-84437382")
);
const jar = new Map<string, string>();
mock.module("next/headers", () => ({
	cookies: async () => ({
		set: (k: string, v: string) => jar.set(k, v),
		delete: (k: string) => jar.delete(k),
		get: (k: string) => ({ value: jar.get(k) }),
	}),
}));
let key = "";
mock.module("@/lib/email", () => ({
	isEmailConfigured: () => true,
	emailNotConfiguredMessage: () => "Local fixture",
	sendEmail: async ({ text }: { text: string }) => {
		key = new URL(text.split(" ").at(-1)!).searchParams.get("token_hash")!;
		return { sent: true };
	},
}));
process.env.NEXT_PUBLIC_SITE_URL = "http://127.0.0.1:3000";
const { createClient, createAdminClient, deleteIdentity } = await import("@/lib/supabase/server");
const { issue, redeem, identity, lookup, SESSION } = await import("@/lib/neon/identity");
const ids: string[] = [];
async function login() {
	await issue(crypto.randomUUID() + "@example.invalid");
	await redeem(key, null);
	await assert.rejects(redeem(key, null));
	const db = await createClient();
	const user = (await db.auth.getUser()).data.user!;
	ids.push(user.id);
	return { db, user, session: jar.get(SESSION)! };
}
try {
	const a = await login(),
		b = await login();
	const type = await a.db.from("account_types").select("id").eq("code", "chequing").single().throwOnError();
	const { data: account } = await a.db
		.from("accounts")
		.insert({ name: "Fixture", account_type_id: type.data.id, user_id: a.user.id })
		.select()
		.single()
		.throwOnError();
	const payload = {
		p_budget_row: null,
		p_legs: [
			{
				account_id: account.id,
				amount: 12.34,
				transaction_type: "deposit",
				description: "Fixture",
				transaction_date: "2026-01-01",
			},
		],
	};
	await a.db.rpc("post_ledger_entries", payload).throwOnError();
	assert.equal(
		(await a.db.from("accounts").select("current_balance").eq("id", account.id).single().throwOnError()).data
			.current_balance,
		12.34
	);
	assert.deepEqual((await b.db.from("accounts").select("*").eq("id", account.id).throwOnError()).data, []);
	assert.ok((await b.db.rpc("post_ledger_entries", payload)).error);
	assert.ok((await b.db.rpc("post_due_account_charges", { p_today: "2026-01-01" })).error);
	if (host === "127.0.0.1")
		await createAdminClient().rpc("post_due_account_charges", { p_today: "2026-01-01" }).throwOnError();
	const { accountDataStore } = await import("@/app/settings/account-data-store");
	const { GET } = await import("@/app/api/avatar/route");
	const store = accountDataStore({ kind: "supabase", db: b.db, userId: b.user.id });
	const bytes = Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
		"base64"
	);
	await store.uploadAvatar(new File([bytes], "fixture.png", { type: "image/png" }));
	const response = await GET();
	assert.equal(response.status, 200);
	assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
	await assert.rejects(store.uploadAvatar(new File(["bad"], "fixture.txt", { type: "text/plain" })));
	const loggedIn = jar.get(SESSION)!;
	jar.set(SESSION, a.session);
	assert.equal((await GET()).status, 404);
	jar.set(SESSION, loggedIn);
	console.info("Passed private avatar upload, retrieval, invalid format and cross-account denial");
	const previous = jar.get(SESSION);
	const replacement = crypto.randomUUID() + "@example.invalid";
	await issue(replacement, b.user.id);
	await assert.rejects(redeem(key, a.user.id));
	await redeem(key, b.user.id);
	assert.equal(await lookup(previous), null);
	assert.equal((await lookup(jar.get(SESSION)))?.email, replacement);
	const old = jar.get(SESSION);
	await b.db.auth.signOut();
	assert.equal(await lookup(old), null);
	console.info("Passed login, replay, ledger, isolation, jobs and revocation");
} finally {
	for (const id of ids) assert.equal((await deleteIdentity(id)).error, null);
	await identity().end();
}
