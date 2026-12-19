import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import postgres from "postgres";
import { sendEmail } from "@/lib/email";
import { Logger } from "@/lib/logger";
import { signInEmail } from "@/lib/neon/sign-in-email";
import { siteOrigin } from "@/lib/neon/site-origin";

export const SESSION = "pholio_session";
let pool: ReturnType<typeof postgres> | undefined;
export function identity() {
	const url = process.env.IDENTITY_DATABASE_URL;
	if (!url) throw Error("Missing identity database");
	if (process.env.VERCEL) {
		const endpoint = new URL(url);
		if (endpoint.username !== "pholio_identity" || !endpoint.hostname.endsWith(".neon.tech"))
			throw Error("Expected restricted identity role");
	}
	return (pool ??= postgres(url, {
		ssl: new URL(url).hostname.endsWith(".neon.tech") ? "verify-full" : undefined,
		max: 3,
		idle_timeout: 5,
		prepare: false,
	}));
}
export type Member = { id: string; email: string; created_at: string };
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const token = () => randomBytes(32).toString("hex");

export async function lookup(value?: string) {
	if (!value) return null;
	const sql = identity();
	const [member] = await sql<
		Member[]
	>`select id,email,created_at::text from auth.sessions join auth.users on user_id=id where digest=${digest(value)} and expires>now()`;
	return member ?? null;
}

export async function issue(email: string, changeFor: string | null = null) {
	let stage = "site-origin";
	try {
		const origin = siteOrigin();
		const url = new URL("/confirm", origin);
		const key = token();
		url.searchParams.set("token_hash", key);
		url.searchParams.set("type", "email");
		url.searchParams.set("next", "/dashboard");
		stage = "identity-config";
		const sql = identity();
		stage = "expire-links";
		await sql`delete from auth.links where expires<=now()`;
		stage = "expire-sessions";
		await sql`delete from auth.sessions where expires<=now()`;
		stage = "create-link";
		await sql`insert into auth.links(digest,email,change_for) values(${digest(key)},${email.toLowerCase().trim()},${changeFor})`;
		stage = "delivery";
		const subject = "Confirm your Pholio email change";
		const result = await sendEmail(
			changeFor
				? {
						to: email,
						subject,
						text: subject + " " + url.href,
						html: '<a href="' + url.href + '">' + subject + "</a><p>This link expires in 15 minutes.</p>",
					}
				: signInEmail(email, url)
		);
		if (!result.sent) {
			await sql`delete from auth.links where digest=${digest(key)}`;
			throw Error("Email unavailable");
		}
	} catch (error) {
		const code = (error as { code?: unknown } | null)?.code;
		Logger.error("Sign-in link failure", {
			stage,
			code: typeof code === "string" && /^[A-Z0-9_]{2,40}$/.test(code) ? code : "UNKNOWN",
		});
		throw new Error("Sign-in unavailable");
	}
}

export async function redeem(key: string, current: string | null) {
	const sql = identity();
	const session = token();
	await sql.begin(async (tx) => {
		const [link] =
			await tx`delete from auth.links where digest=${digest(key)} and expires>now() returning email,change_for`;
		if (!link || (link.change_for && link.change_for !== current)) throw Error("Invalid link");
		if (link.change_for) {
			await tx`update auth.users set email=${link.email} where id=${current}`;
			await tx`delete from auth.sessions where user_id=${current}`;
			await tx`delete from auth.links where change_for=${current}`;
		} else {
			await tx`insert into auth.users(email) values(${link.email}) on conflict do nothing`;
		}
		const [user] = await tx`select id from auth.users where lower(email)=${link.email} for update`;
		await tx`insert into auth.sessions(digest,user_id) values(${digest(session)},${user.id})`;
	});
	(await cookies()).set(SESSION, session, {
		httpOnly: true,
		sameSite: "lax",
		secure: siteOrigin().protocol === "https:",
		path: "/",
		maxAge: 2592000,
	});
}

export async function signOut() {
	const jar = await cookies();
	const value = jar.get(SESSION)?.value;
	if (value) await identity()`delete from auth.sessions where digest=${digest(value)}`;
	jar.delete(SESSION);
}
