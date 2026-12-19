// Generate a review bundle only. The Neon installer also provisions roles and grants.
import { checkMigrations } from "./migrations.mjs";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Main migration function
async function runMigrations() {
	console.log("════════════════════════════════════════════════════════════");
	console.log("  📋 Pholio Database Migration Tool");
	console.log("════════════════════════════════════════════════════════════\n");

	const migrations = checkMigrations().map((name) => ({
		name,
		content: fs.readFileSync(path.join(__dirname, "../supabase/migrations", name), "utf8"),
	}));

	console.log(`📝 Found ${migrations.length} migration file(s):\n`);
	migrations.forEach((m, i) => {
		console.log(`   ${i + 1}. ${m.name}`);
	});
	console.log("");

	// Combine all migrations into a single SQL file
	const outputDir = path.join(__dirname, "..", "supabase", "generated");
	if (!fs.existsSync(outputDir)) {
		fs.mkdirSync(outputDir, { recursive: true });
	}

	const outputPath = path.join(outputDir, "combined-migrations.sql");

	let combinedSQL = "-- ════════════════════════════════════════════════════════════\n";
	combinedSQL += "-- Combined Database Migrations for Pholio\n";
	combinedSQL += `-- Generated: ${new Date().toISOString()}\n`;
	combinedSQL += `-- Total migrations: ${migrations.length}\n`;
	combinedSQL += "-- ════════════════════════════════════════════════════════════\n";
	combinedSQL += "--\n";
	combinedSQL += "-- For review only. Use neon/install.sql for schema installation including roles and grants.\n\n";

	migrations.forEach((migration, index) => {
		combinedSQL += "\n";
		combinedSQL += "-- ╔═════════════════════════════════════════════════════════════╗\n";
		combinedSQL += `-- ║  Migration ${(index + 1).toString().padStart(2)}: ${migration.name.padEnd(44)} ║\n`;
		combinedSQL += "-- ╚═════════════════════════════════════════════════════════════╝\n\n";
		combinedSQL += migration.content;
		combinedSQL += "\n\n";
	});

	combinedSQL += "-- ════════════════════════════════════════════════════════════\n";
	combinedSQL += "-- ✅ End of Migrations\n";
	combinedSQL += "-- ════════════════════════════════════════════════════════════\n";

	// Write combined migrations file
	fs.writeFileSync(outputPath, combinedSQL, "utf8");

	// The old second output held the same SQL; remove it so a stale copy is never pasted.
	fs.rmSync(path.join(outputDir, "production-safe-update.sql"), { force: true });

	console.log("✅ Migration file created successfully!\n");
	console.log("📄 File location:");
	console.log(`   ${outputPath}\n`);

	console.log("Review bundle only. No database changes were applied.");
}

// Run the migrations
runMigrations().catch((error) => {
	console.error("❌ Migration failed:", error.message);
	process.exit(1);
});
