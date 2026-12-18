import { z } from "zod";
import { snapshot, uuid, type Scope } from "./model";

export class ImportError extends Error {}
export async function read(token: string, path: string): Promise<unknown> {
	if (!token) throw new ImportError("Connect Handshake first.");
	const origin = process.env.HANDSHAKE_ORIGIN;
	if (!origin) throw new ImportError("Handshake is not configured on this server.");
	const url = new URL(origin);
	if (
		url.protocol !== "https:" &&
		!(
			process.env.HANDSHAKE_LOCAL_FIXTURE === "true" &&
			!process.env.VERCEL &&
			url.hostname === "127.0.0.1" &&
			url.protocol === "http:"
		)
	)
		throw Error();
	const res = await fetch(url.origin + "/api/v1/" + path, {
		headers: { Authorization: "Bearer " + token },
		cache: "no-store",
		redirect: "error",
		signal: AbortSignal.timeout(12000),
	});
	if (res.status !== 200)
		throw new ImportError(
			res.status === 401
				? "Check your Handshake token."
				: res.status === 429
					? "Try again in a minute."
					: "Could not read Handshake. Try again."
		);
	return res.json();
}
export async function feed({ token, group, month }: Scope) {
	const [me, data] = await Promise.all([
		read(token, "me"),
		read(token, "groups/" + group + "/expenses?month=" + month),
	]);
	const { expenses } = snapshot.parse(data);
	if (expenses.some((e) => !e.entryDate.startsWith(month + "-"))) throw Error();
	return { owner: z.object({ userId: uuid }).parse(me).userId, expenses };
}
