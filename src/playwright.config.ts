import { defineConfig, devices } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import { assertTestEnvironment } from "./e2e/support/test-environment";
loadEnvConfig(process.cwd());

const PORT = 3100;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const AUTH_FILE = "e2e/.auth/user.json";
const isCI = !!process.env.CI;

assertTestEnvironment(process.env);
export default defineConfig({
	testDir: "./e2e",
	timeout: 60000,
	fullyParallel: true,
	forbidOnly: isCI,
	retries: isCI ? 2 : 0,
	workers: isCI ? 2 : undefined,
	reporter: isCI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
	expect: { timeout: 10_000 },
	use: {
		baseURL: BASE_URL,
		trace: "off",
		screenshot: "only-on-failure",
	},
	projects: [
		{ name: "setup", testMatch: /auth\.setup\.ts/ },
		{
			name: "desktop",
			use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, storageState: AUTH_FILE },
			dependencies: ["setup"],
		},
		{
			name: "android",
			use: { ...devices["Pixel 7"], storageState: AUTH_FILE },
			dependencies: ["setup"],
		},
		{
			name: "iphone",
			use: { ...devices["iPhone 13 Mini"], storageState: AUTH_FILE },
			dependencies: ["setup"],
		},
	],
	webServer: {
		command: `bun run build && bun run start --port ${PORT}`,
		url: `${BASE_URL}/login`,
		reuseExistingServer: !!process.env.E2E_REUSE_SERVER,
		timeout: 300_000,
		stdout: "ignore",
		stderr: "ignore",
		env: {
			NEXT_DIST_DIR: ".next-e2e",
			NEXT_PUBLIC_USE_SAMPLE_DATA: "false",
			NEXT_PUBLIC_SITE_URL: BASE_URL,
		},
	},
});
