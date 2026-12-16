export function siteOrigin(env: Partial<NodeJS.ProcessEnv> = process.env) {
	if (env.VERCEL_ENV === "preview") {
		const host = env.VERCEL_URL;
		if (!host || !/^[a-z0-9-]+\.vercel\.app$/i.test(host)) throw Error("Missing trusted preview hostname");
		return new URL("https://" + host);
	}
	const origin = new URL(env.NEXT_PUBLIC_SITE_URL!);
	if (
		origin.protocol !== "https:" &&
		!(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname) && !env.VERCEL)
	)
		throw Error("Invalid site URL");
	return origin;
}
