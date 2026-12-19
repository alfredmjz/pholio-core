import { handshakeOrigin, syncKey } from "../app/allocations/handshake/config";
import { database } from "../lib/neon/transport";

// Use the same restricted roles as pairing and scheduled sync. No account data is read.
export async function checkSchema() {
	const sql = database();
	try {
		return await sql.begin(async (tx) => {
			await tx`set transaction read only`;
			await tx`set local role authenticated`;
			await tx`select handshake_owner,handshake_group,handshake_bill,handshake_auto,handshake_category,handshake_target from public.transactions limit 0`;
			await tx`select user_id,group_id,owner_id,choices from public.handshake_preferences limit 0`;
			await tx`select user_id,proof,expires_at,attempts from public.handshake_pairings limit 0`;
			await tx`select user_id,owner_id,display_name,ciphertext,generation,failed,synced_at,pending from public.handshake_connections limit 0`;
			const [access] = await tx`select bool_and(has_table_privilege(current_user,t,p)) as writable
 from unnest(array['public.handshake_connections','public.handshake_preferences','public.handshake_pairings']) t
 cross join unnest(array['INSERT','UPDATE','DELETE']) p`;
			await tx`set local role service_role`;
			await tx`select user_id,synced_at from public.handshake_connections limit 0`;
			return access.writable === true;
		});
	} finally {
		await sql.end({ timeout: 2 });
	}
}
export async function verifyHandshake(probe = checkSchema) {
	if (!process.env.HANDSHAKE_ORIGIN && !process.env.HANDSHAKE_SYNC_KEY) return "disabled";
	if (!handshakeOrigin()) throw Error("Set HANDSHAKE_ORIGIN to a trusted HTTPS origin without a path.");
	if (process.env.HANDSHAKE_SYNC_KEY && !syncKey())
		throw Error("HANDSHAKE_SYNC_KEY must contain 64 hexadecimal characters.");
	if (!(await probe().catch(() => false)))
		throw Error("Check Pholio database access, migrations 021–023 and Handshake role permissions.");
	return syncKey() ? "sync" : "manual";
}
if (import.meta.main && (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview")) {
	console.info("Handshake readiness", await verifyHandshake());
}
