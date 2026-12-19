// One-time imports need the API origin. Automatic sync also needs a valid encryption key.
export function handshakeOrigin() {
	const raw = process.env.HANDSHAKE_ORIGIN;
	if (!raw) return null;
	try {
		const url = new URL(raw);
		const local =
			process.env.HANDSHAKE_LOCAL_FIXTURE === "true" &&
			!process.env.VERCEL &&
			url.hostname === "127.0.0.1" &&
			url.protocol === "http:";
		if (
			url.pathname !== "/" ||
			url.search ||
			url.hash ||
			(url.protocol !== "https:" && !local) ||
			url.username ||
			url.password
		)
			return null;
		return url.origin;
	} catch {
		return null;
	}
}

export function syncKey() {
	const value = process.env.HANDSHAKE_SYNC_KEY;
	return value && /^[0-9a-f]{64}$/i.test(value) ? value : null;
}
export function syncOrigin() {
	return syncKey() ? handshakeOrigin() : null;
}
