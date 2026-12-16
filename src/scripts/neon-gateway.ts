import { rootCertificates } from "node:tls";
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const { PGRST_DB_URI, PGRST_JWT_SECRET } = process.env;
if (!PGRST_DB_URI || !PGRST_JWT_SECRET || PGRST_JWT_SECRET.length < 32)
	throw Error("Set gateway credentials in src/.env.local");
const db = new URL(PGRST_DB_URI);
if (
	db.username !== "pholio_gateway" ||
	(db.hostname.endsWith(".neon.tech") && db.searchParams.get("sslmode") !== "verify-full")
)
	throw Error("Expected restricted gateway role and verified TLS");
const dir = mkdtempSync(join(tmpdir(), "pholio-ca-"));
const ca = join(dir, "roots.pem");
writeFileSync(ca, rootCertificates.join("\n"));
const gateway = spawn(process.env.POSTGREST_BIN || "postgrest", ["../neon/postgrest.conf"], {
	env: {
		NODE_ENV: process.env.NODE_ENV,
		PATH: process.env.PATH,
		SystemRoot: process.env.SystemRoot,
		PGRST_DB_URI,
		PGRST_JWT_SECRET,
		PGSSLROOTCERT: ca,
	},
	stdio: ["ignore", "ignore", "ignore"],
});
for (const signal of ["SIGTERM", "SIGINT"] as const) process.once(signal, () => gateway.kill());
gateway.once("error", () => {
	console.error("Cannot start PostgREST. Check POSTGREST_BIN.");
	process.exitCode = 1;
});
gateway.once("close", (code) => {
	unlinkSync(ca);
	rmdirSync(dir);
	if (code) process.exitCode = code;
});
