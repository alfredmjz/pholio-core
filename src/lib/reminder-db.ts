import type { TransactionSql } from "postgres";
import { database } from "@/lib/neon/transport";

// Only trusted server jobs and authenticated, owner-filtered actions may call this.
export function reminderDb<T>(run: (sql: TransactionSql) => Promise<T>) {
	return database().begin(async (sql) => {
		await sql`set local role service_role`;
		return run(sql);
	});
}
