import postgres from "postgres";
import { compile } from "@/lib/neon/query";
let pool: ReturnType<typeof postgres> | undefined;
export function database() {
	const uri = process.env.PGRST_DB_URI;
	if (!uri) throw Error("Missing application database");
	const url = new URL(uri);
	const local = ["127.0.0.1", "localhost"].includes(url.hostname);
	if (
		url.username !== "pholio_gateway" ||
		(!local && !url.hostname.endsWith(".neon.tech")) ||
		(local && process.env.VERCEL)
	)
		throw Error("Expected restricted database role");
	return (pool ??= postgres(uri, {
		ssl: local ? undefined : "verify-full",
		prepare: false,
		max: 4,
		idle_timeout: 5,
		connect_timeout: 10,
	}));
}

export function databaseFetch(userId: string | null, admin: boolean) {
	return Object.assign(
		async (input: RequestInfo | URL, options?: RequestInit) => {
			if (!admin && !userId) throw Error("Authentication required");
			const url = new URL(input instanceof Request ? input.url : input);
			const method = options?.method ?? "GET";
			const headers = new Headers(options?.headers);
			const prefer = headers.get("prefer") ?? "";
			const single = headers.get("accept")?.includes("vnd.pgrst.object");
			try {
				const body = typeof options?.body === "string" ? JSON.parse(options.body) : undefined;
				const query = compile(url, method, prefer, body);
				return await database().begin(async (tx) => {
					// Transaction-local settings are reset before this connection can serve another user.
					const role = admin ? "service_role" : "authenticated";
					const claims = JSON.stringify(admin ? { role } : { role, sub: userId });
					await tx`select set_config('role', ${role}, true), set_config('request.jwt.claims', ${claims}, true)`;
					const result = await tx.unsafe(
						"with result as (" +
							query.sql +
							(/^(insert|delete|update)/.test(query.sql) && !query.sql.includes(" returning ") ? " returning 1" : "") +
							") select coalesce(json_agg(result),'[]')::text as payload from result",
						query.args
					);
					const rows = JSON.parse(result[0].payload);
					if (single && !query.scalar && rows.length !== 1)
						throw Object.assign(Error("Expected one row"), { code: "PGRST116" });
					const count = method === "HEAD" ? Number(rows[0].total) : rows.length;
					const responseHeaders = new Headers({ "content-type": "application/json" });
					if (prefer.includes("count=")) responseHeaders.set("content-range", "*/" + count);
					const payload = query.scalar ? rows[0].value : single ? rows[0] : rows;
					return new Response(method === "HEAD" ? null : JSON.stringify(payload), { headers: responseHeaders });
				});
			} catch (error) {
				const code =
					error instanceof postgres.PostgresError ? error.code : ((error as { code?: string }).code ?? "QUERY_ERROR");
				const message = error instanceof postgres.PostgresError ? error.message : "Database operation failed";
				return Response.json({ code, message, details: null, hint: null }, { status: code === "PGRST116" ? 406 : 400 });
			}
		},
		{ preconnect: fetch.preconnect }
	);
}
