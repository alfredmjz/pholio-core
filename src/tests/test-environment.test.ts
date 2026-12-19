import { expect, test } from "bun:test";
import { assertTestEnvironment } from "../e2e/support/test-environment";

function local(port: number) {
	return {
		PHOLIO_TEST_PROJECT: "local-ci",
		PHOLIO_DIRECT: "true",
		POSTGREST_URL: "http://127.0.0.1:55875",
		PGRST_DB_URI: "postgres://pholio_gateway@127.0.0.1:" + port + "/pholio_ci",
		IDENTITY_DATABASE_URL: "postgres://pholio_identity@127.0.0.1:" + port + "/pholio_ci",
	};
}

test("local and CI runs each require their own isolated database", () => {
	assertTestEnvironment(local(15491));
	assertTestEnvironment({ ...local(55432), GITHUB_ACTIONS: "true" });
	expect(() => assertTestEnvironment({ ...local(15491), GITHUB_ACTIONS: "true" })).toThrow();
	expect(() => assertTestEnvironment(local(5432))).toThrow();
});

test("browser tests reject unintended hosts, roles, databases and real email", () => {
	const env = local(15491);
	for (const override of [
		{ RESEND_API_KEY: "configured" },
		{ PGRST_DB_URI: env.PGRST_DB_URI.replace("127.0.0.1", "example.org") },
		{ IDENTITY_DATABASE_URL: env.IDENTITY_DATABASE_URL.replace("pholio_ci", "neondb") },
		{ IDENTITY_DATABASE_URL: env.PGRST_DB_URI },
		{ PGRST_DB_URI: env.PGRST_DB_URI + "?host=example.org" },
		{ PHOLIO_TEST_PROJECT: "unknown" },
	])
		expect(() => assertTestEnvironment({ ...env, ...override })).toThrow();
});
