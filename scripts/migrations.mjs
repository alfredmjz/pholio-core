import { readFileSync, readdirSync } from "node:fs";

const directory = new URL("../supabase/migrations/", import.meta.url);
const installer = new URL("../neon/install.sql", import.meta.url);

export function checkMigrations(files = readdirSync(directory), sql = readFileSync(installer, "utf8")) {
	const names = files.filter((name) => name.endsWith(".sql") && name !== "000_destroy_and_reset.sql").sort();
	if (!names.length) throw Error("No migrations found");
	const versions = new Set();
	for (const name of names) {
		const version = /^(\d+)_/.exec(name)?.[1];
		if (!version) throw Error("Missing migration version in " + name);
		if (versions.has(Number(version))) throw Error("Duplicate migration version in " + name);
		versions.add(Number(version));
	}
	const includes = sql
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => /^\\(?:ir?|include|include_relative)\s/.test(line));
	for (let i = 0; i < Math.max(includes.length, names.length); i++) {
		const expected = names[i] && "\\ir ../supabase/migrations/" + names[i];
		if (includes[i] !== expected)
			throw Error(
				"neon/install.sql entry " +
					(i + 1) +
					" expected " +
					(expected ?? "end of list") +
					", found " +
					(includes[i] ?? "end of list")
			);
	}
	return names;
}

if (import.meta.main) console.log("Verified migration order for", checkMigrations().length, "files");
