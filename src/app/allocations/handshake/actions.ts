"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthUser } from "@/lib/supabase/server";
import { isSampleDataMode } from "@/lib/demo-mode.server";
import { scopeSchema, selection, uuid, type Scope, type Choice } from "./model";
import { ImportError, read } from "./feed";
import { connection, disconnect, synchronize, confirmed } from "./sync";
import { cancel, prepare, verify } from "./pairing";
import { reconcile } from "./store";

async function run<T>(task: (user: string) => Promise<T>) {
	try {
		if (await isSampleDataMode()) throw new ImportError("Sign in outside the demo to import bills.");
		const user = await getAuthUser();
		if (!user) throw new ImportError("Please sign in again.");
		return { data: await task(user.id) };
	} catch (error) {
		return {
			error:
				error instanceof ImportError ? error.message : "Could not complete the import. Review again before retrying.",
		};
	}
}
export async function status() {
	return run(async (user) => {
		const saved = await connection(user);
		return { name: saved?.name, enabled: !!saved, failed: saved?.failed ?? false };
	});
}
export async function tick() {
	return run(async (user) => {
		const saved = await connection(user);
		if (!saved) return { enabled: false, changed: false };
		const changed = !saved.synced || Date.now() - saved.synced.getTime() > 45000 ? await synchronize(user) : false;
		return { enabled: true, changed };
	});
}
export async function startPairing(token: string, owner: string, state: string) {
	return run((user) => prepare(user, token, owner, state));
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
	});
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
