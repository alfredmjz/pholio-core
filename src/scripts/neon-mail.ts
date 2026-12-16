// Synthetic inbox for the browser suite. Never sends external mail.
const messages = new Map<string, { HTML: string; To: { Email: string }[] }>();
Bun.serve({
	hostname: "127.0.0.1",
	port: 54324,
	async fetch(req) {
		const url = new URL(req.url);
		if (url.pathname === "/api/v1/send" && req.method === "POST") {
			const body = (await req.json()) as { To: { Email: string }[]; HTML: string };
			if (!body.To.every((t) => t.Email.endsWith("@pholio.test"))) return new Response(null, { status: 403 });
			const ID = crypto.randomUUID();
			messages.set(ID, body);
			return Response.json({ ID });
		}
		if (url.pathname === "/api/v1/search")
			return Response.json({
				messages: [...messages]
					.filter(([, m]) => m.To.some((t) => "to:" + t.Email === url.searchParams.get("query")))
					.map(([ID]) => ({ ID })),
			});
		const hit = messages.get(url.pathname.split("/").at(-1)!);
		return hit ? Response.json(hit) : new Response(null, { status: 404 });
	},
});
