export function logoUrl(domain: string, token: string | undefined) {
	const key = token?.trim();
	if (!key || !/^pk_[A-Za-z0-9_-]+$/.test(key)) return null;
	const host = domain
		.trim()
		.toLowerCase()
		.replace(/^https?:\/\//, "")
		.split("/")[0];
	if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(host)) return null;
	return `https://img.logo.dev/${host}?token=${encodeURIComponent(key)}`;
}

// Let the first real image check the key. A missing brand only affects its own image.
export function createLogoLoader() {
	let first: Promise<void> | undefined;
	let retryAt = 0;
	const pending = new Map<string, Promise<Blob | null>>();

	async function request(url: string) {
		try {
			const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(8000) });
			if (response.status === 401) retryAt = Date.now() + 60_000;
			if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) return null;
			return await response.blob();
		} catch {
			return null;
		}
	}

	return function load(url: string): Promise<Blob | null> {
		if (Date.now() < retryAt) return Promise.resolve(null);
		if (retryAt) {
			first = undefined;
			retryAt = 0;
		}
		const existing = pending.get(url);
		if (existing) return existing;
		const loading = first ? first.then(() => (Date.now() < retryAt ? null : request(url))) : request(url);
		first ??= loading.then(() => undefined);
		pending.set(url, loading);
		void loading.finally(() => pending.delete(url));
		return loading;
	};
}

export const loadLogo = createLogoLoader();
