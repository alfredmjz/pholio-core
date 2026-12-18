import { createHash } from "node:crypto";
import { z } from "zod";
import { ImportError, read } from "./feed";
import { scopeSchema, uuid } from "./model";
import { asUser, seal, unseal, synchronize } from "./sync";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const identity = z.object({ userId: uuid, displayName: z.string().min(1).max(60) });
export async function prepare(user: string, token: string, owner: string, state: string) {
	const me = identity.parse(await read(scopeSchema.shape.token.parse(token), "me"));
	if (me.userId !== uuid.parse(owner)) throw new ImportError("Handshake account changed. Start again.");
	const ticket = seal(user, JSON.stringify({ token, me, state: uuid.parse(state) }));
	await asUser(user, async (sql) => {
		await sql`insert into handshake_pairings(user_id,proof,expires_at) values(${user},${digest(ticket)},now()+interval '10 minutes')
 on conflict(user_id) do update set proof=excluded.proof,expires_at=excluded.expires_at,attempts=0`;
	});
	return { ticket, name: me.displayName };
}
export async function cancel(user: string, ticket: string) {
	await asUser(user, async (sql) => {
		await sql`delete from handshake_pairings where user_id=${user} and proof=${digest(ticket)}`;
	});
	return true;
}
export async function verify(user: string, ticket: string, code: string) {
	const { token, me, state } = JSON.parse(unseal(user, ticket));
	const expected = String(
		createHash("sha256")
			.update("Pholio verification " + state + token)
			.digest()
			.readUInt32BE() % 1000000
	).padStart(6, "0");
	const correct = expected === code;
	const valid = await asUser(user, async (sql) => {
		const rows = correct
			? await sql`delete from handshake_pairings where user_id=${user} and proof=${digest(ticket)} and expires_at>now() and attempts<5 returning user_id`
			: await sql`update handshake_pairings set attempts=attempts+1 where user_id=${user} and proof=${digest(ticket)} and expires_at>now() and attempts<5 returning user_id`;
		return rows.length === 1;
	});
	if (!valid) throw new ImportError("Verification expired or used. Cancel and start again.");
	if (!correct) throw new ImportError("That code does not match. Check the Handshake window.");
	await synchronize(user, token, me);
}
