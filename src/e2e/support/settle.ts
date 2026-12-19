import { expect, type Page, type Request } from "@playwright/test";

// Hard WebKit navigations can abort a Next action or streamed refresh.
const pending = new WeakMap<Page, Set<Request>>();
export function trackServerRequests(page: Page) {
	const requests = new Set<Request>();
	pending.set(page, requests);
	page.on("request", (r) => {
		if (["fetch", "xhr", "document"].includes(r.resourceType())) requests.add(r);
	});
	page.on("requestfinished", (r) => requests.delete(r));
	page.on("requestfailed", (r) => requests.delete(r));
}
export async function settle(page: Page) {
	if (page.url() === "about:blank" || page.context().browser()?.browserType().name() !== "webkit") return;
	await page.waitForLoadState("networkidle");
	await expect.poll(() => pending.get(page)?.size ?? 0, { timeout: 15000 }).toBe(0);
}
