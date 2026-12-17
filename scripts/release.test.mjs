import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Intercept the publisher before loading the job so tests never tag or push.
test("the release job reports published versions, distinguishes no-op and propagates failures", async () => {
	const dir = mkdtempSync(join(tmpdir(), "pholio-release-"));
	const original = process.env.GITHUB_OUTPUT;
	let implementation;
	const hooks = registerHooks({
		resolve(specifier, context, next) {
			if (specifier !== "semantic-release") return next(specifier, context);
			return { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(implementation) };
		},
	});
	try {
		process.env.GITHUB_OUTPUT = join(dir, "result");
		implementation = "export default async () => ({nextRelease: {version: '1.2.3'}})";
		await import("./release.mjs?published");
		implementation = "export default async () => false";
		await import("./release.mjs?noop");
		implementation = "export default async () => { throw Error('publish failed') }";
		await assert.rejects(import("./release.mjs?failure"), /publish failed/);
		assert.equal(
			readFileSync(process.env.GITHUB_OUTPUT, "utf8"),
			"new_release_published=true\nnew_release_version=1.2.3\nnew_release_published=false\n"
		);
	} finally {
		hooks.deregister();
		if (original === undefined) delete process.env.GITHUB_OUTPUT;
		else process.env.GITHUB_OUTPUT = original;
		rmSync(dir, { recursive: true });
	}
});
