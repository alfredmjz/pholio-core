"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthUser } from "@/lib/supabase/server";
import { isSampleDataMode } from "@/lib/demo-mode.server";
import { scopeSchema, selection, uuid, type Scope, type Choice } from "./model";
import { handshakeOrigin, syncOrigin } from "./config";
import { ImportError, read } from "./feed";
import { connection, connectionStatus, disconnect, refreshConnection, confirmed } from "./sync";
import { cancel, prepare, verify, PairingFailure } from "./pairing";
import { reconcile } from "./store";

async function run<T>(
	task: (user: string) => Promise<T>,
	fallback = "Could not complete the import. Review again before retrying."
) {
	try {
		if (!handshakeOrigin()) throw new ImportError("Handshake is not configured on this server.");
		if (await isSampleDataMode()) throw new ImportError("Sign in outside the demo to import bills.");
		const user = await getAuthUser();
		if (!user) throw new ImportError("Please sign in again.");
		return { data: await task(user.id) };
	} catch (error) {
		return {
			recovery: error instanceof PairingFailure ? error.recovery : undefined,
			error: error instanceof ImportError ? error.message : fallback,
		};
	}
}
export async function status() {
	if (!syncOrigin()) return { data: { enabled: false, failed: false, due: false } };
	return run(connectionStatus, "Could not check the Handshake connection.");
}
export async function retrySync() {
	if (!syncOrigin()) return { data: undefined, error: "Handshake sync is not configured on this server." };
	return run((user) => refreshConnection(user, "retry"), "Handshake could not sync. Try again or turn it off.");
}
export async function tick() {
	if (!syncOrigin()) return { data: { enabled: false, failed: false, changed: false } };
	return run((user) => refreshConnection(user, "poll"), "Could not sync Handshake.");
}
export async function startPairing(token: string, owner: string, state: string) {
	return run((user) => prepare(user, token, owner, state), "Could not prepare verification. Start again.");
}
export async function cancelPairing(ticket: string) {
	return run((user) => cancel(user, ticket));
}
export async function configure(request: { ticket: string; code: string } | null) {
	return run(async (user) => {
		if (request === null) await disconnect(user);
		else
			await verify(
				user,
				z.string().max(2048).parse(request.ticket),
				z
					.string()
					.regex(/^\d{6}$/)
					.parse(request.code)
			);
		revalidatePath("/allocations");
		revalidatePath("/dashboard");
		return true;
	}, "Could not update Handshake. Try again.");
}
export async function groups(token: string) {
	return run(async (user) => {
		const saved = await connection(user);
		if (saved) {
			const data = await confirmed(saved.token());
			if (data.userId !== saved.owner) throw Error();
			return data.groups.map(({ id, name }) => ({ id, name }));
		}
		return z
			.object({ groups: z.array(z.object({ id: uuid, name: z.string().min(1) })) })
			.parse(await read(scopeSchema.shape.token.parse(token), "groups")).groups;
	});
}
export async function preview(scope: Scope) {
	return run((user) => reconcile(user, scopeSchema.parse(scope)));
}
export async function save(scope: Scope, revision: string, choices: Choice[]) {
	return run(async (user) => {
		await reconcile(user, scopeSchema.parse(scope), {
			revision: z.string().length(64).parse(revision),
			choices: z.array(selection).parse(choices),
		});
		revalidatePath("/allocations");
		revalidatePath("/dashboard");
		return true;
	});
}
