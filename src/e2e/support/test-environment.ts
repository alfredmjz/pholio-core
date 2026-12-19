export function assertTestEnvironment(env: Record<string, string | undefined>) {
	const local = env.PHOLIO_TEST_PROJECT === "local-ci";
	const dev = env.PHOLIO_TEST_PROJECT === "shiny-shadow-84437382" && env.GITHUB_ACTIONS !== "true";
	function allowed(uri: string | undefined, role: string) {
		if (!uri || !URL.canParse(uri)) return false;
		const url = new URL(uri);
		if (!["postgres:", "postgresql:"].includes(url.protocol) || url.username !== role) return false;
		return local
			? url.hostname === "127.0.0.1" &&
					url.port === (env.GITHUB_ACTIONS === "true" ? "55432" : "15491") &&
					url.pathname === "/pholio_ci" &&
					!url.search
			: dev && url.hostname === "ep-odd-field-aqllhkho.c-8.us-east-1.aws.neon.tech";
	}
	if (
		!allowed(env.PGRST_DB_URI, "pholio_gateway") ||
		!allowed(env.IDENTITY_DATABASE_URL, "pholio_identity") ||
		env.PHOLIO_DIRECT !== "true" ||
		env.POSTGREST_URL !== "http://127.0.0.1:55875" ||
		env.RESEND_API_KEY
	)
		throw Error("Requires the isolated Pholio test environment with local email");
}
