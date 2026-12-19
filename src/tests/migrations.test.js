import { expect, test } from "bun:test";
import { checkMigrations } from "../../scripts/migrations.mjs";

const files = ["001_core.sql", "003_bills.sql"];
const include = (name) => "\\ir ../supabase/migrations/" + name;
const sql = files.map(include).join("\r\n");

test("the checked-in Neon installer includes all migrations in order", () => {
	expect(checkMigrations().length).toBeGreaterThan(0);
});
test("numeric gaps are allowed and reset scripts are excluded", () => {
	expect(checkMigrations([...files, "000_destroy_and_reset.sql"], sql)).toEqual(files);
});
test("missing, duplicate, reordered and unexpected entries fail before setup", () => {
	for (const text of [
		include(files[0]),
		sql + "\n" + include(files[1]),
		files.map(include).reverse().join("\n"),
		sql + "\n\\i extra.sql",
	])
		expect(() => checkMigrations(files, text)).toThrow("neon/install.sql");
	expect(() => checkMigrations([...files, "003_duplicate.sql"], sql)).toThrow("Duplicate");
	expect(() => checkMigrations([], "")).toThrow();
});
