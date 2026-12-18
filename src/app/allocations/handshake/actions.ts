"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getAuthUser } from "@/lib/supabase/server";
import { isSampleDataMode } from "@/lib/demo-mode.server";
import { scopeSchema, selection, uuid, type Scope, type Choice } from "./model";
import { ImportError, read } from "./feed";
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
export async function groups(token: string) {
	return run(
		async () =>
			z
				.object({ groups: z.array(z.object({ id: uuid, name: z.string().min(1) })) })
				.parse(await read(scopeSchema.shape.token.parse(token), "groups")).groups
	);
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
