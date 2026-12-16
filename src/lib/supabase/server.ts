import { databaseFetch } from "@/lib/neon/transport";
import { cache } from "react";
import { cookies } from "next/headers";
import { PostgrestClient } from "@supabase/postgrest-js";
import { SignJWT } from "jose";
import { identity, issue, lookup, redeem, SESSION, signOut, type Member } from "@/lib/neon/identity";

function gateway(member: Member | null, admin = false) {
	if (process.env.VERCEL || process.env.PHOLIO_DIRECT === "true")
		return new PostgrestClient("https://database.invalid", { fetch: databaseFetch(member?.id ?? null, admin) });
	const url = process.env.POSTGREST_URL;
	const secret = process.env.PGRST_JWT_SECRET;
	if (!url || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname) || !secret || secret.length < 32)
		throw Error("Missing PostgREST configuration");
	return new PostgrestClient(url, {
		fetch: Object.assign(
			async (input: RequestInfo | URL, options?: RequestInit) => {
				if (!admin && !member) throw Error("Authentication required");
				const jwt = new SignJWT({ role: admin ? "service_role" : "authenticated", sub: member?.id })
					.setProtectedHeader({ alg: "HS256" })
					.setExpirationTime("60s");
				const headers = new Headers(options?.headers);
				headers.set("Authorization", "Bearer " + (await jwt.sign(new TextEncoder().encode(secret))));
				return fetch(input, { ...options, headers, cache: "no-store" });
			},
			{ preconnect: fetch.preconnect }
		),
	});
}
export function createAdminClient() {
	return gateway(null, true);
}
async function attempt(fn: () => Promise<unknown>) {
	try {
		await fn();
		return { error: null };
	} catch {
		return { error: new Error("Could not complete the request. Try again.") };
	}
}
async function current() {
	return lookup((await cookies()).get(SESSION)?.value);
}
export const getAuthUser = cache(current);
export async function createClient() {
	const user = await current();
	return Object.assign(gateway(user), {
		auth: {
			getUser: async () => ({ data: { user }, error: null }),
			signOut,
			updateUser: ({ email }: { email: string }) =>
				attempt(async () => {
					if (!user) throw Error();
					await issue(email, user.id);
				}),
			verifyOtp: ({ token_hash }: { token_hash: string }) => attempt(() => redeem(token_hash, user?.id ?? null)),
			signInWithOtp: ({ email }: { email: string }) => attempt(() => issue(email)),
		},
	});
}
export async function getReadUserId(db: Awaited<ReturnType<typeof createClient>>) {
	return (await db.auth.getUser()).data.user?.id ?? null;
}
export async function deleteIdentity(id: string) {
	return attempt(() => identity()`delete from auth.users where id=${id}`);
}
