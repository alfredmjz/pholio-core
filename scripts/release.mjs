import { appendFileSync } from "node:fs";
import semanticRelease from "semantic-release";

// A rejected release must fail the job. Only a successful no-op may skip deployment.
if (!process.env.GITHUB_OUTPUT) throw new Error("Missing GitHub Actions output file");
const result = await semanticRelease();
const output = result
	? `new_release_published=true\nnew_release_version=${result.nextRelease.version}\n`
	: "new_release_published=false\n";
appendFileSync(process.env.GITHUB_OUTPUT, output);
