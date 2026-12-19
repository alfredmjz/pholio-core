import { test, expect, expectNoHorizontalScroll, SIGNED_OUT } from "@/e2e/fixtures";
import { signInNewUser } from "@/e2e/support/users";

test.use({ storageState: SIGNED_OUT });
test("reminder delivery time persists and the worker loads signed out", { tag: "@smoke" }, async ({ page }) => {
	const response = await page.request.get("/reminders-sw.js");
	expect(response.headers()["content-type"]).toContain("javascript");
	await signInNewUser(page, "reminder");
	await page.addInitScript(() => {
		let active = false;
		const endpoint = "https://fcm.googleapis.com/fcm/send/" + crypto.randomUUID();
		const sub = {
			endpoint,
			toJSON: () => ({ endpoint, keys: { auth: "a".repeat(22), p256dh: "B" + "a".repeat(86) } }),
			unsubscribe: async () => {
				active = false;
				return true;
			},
		};
		Object.defineProperty(window, "Notification", {
			value: { permission: "default", requestPermission: async () => "granted" },
		});
		Object.defineProperty(window, "PushManager", { value: class {} });
		Object.defineProperty(navigator, "serviceWorker", {
			value: {
				register: async () => {},
				ready: Promise.resolve({
					pushManager: {
						getSubscription: async () => (active ? sub : null),
						subscribe: async () => {
							active = true;
							return sub;
						},
					},
				}),
			},
		});
	});
	await page.goto("/settings#notifications");
	const time = page.getByLabel("Delivery time");
	await expect(time).toHaveValue("09:00");
	await time.fill("14:25");
	await time.blur();
	await expect(
		page
			.locator("[data-sonner-toast]")
			.filter({ hasText: /^Saved$/ })
			.first()
	).toBeVisible();
	await page.reload();
	await expect(time).toHaveValue("14:25");
	if (process.env.VAPID_PUBLIC_KEY === "browser-fixture") {
		const toggle = page.getByRole("switch", { name: "Push on this device" });
		await expect(toggle).toBeEnabled();
		await toggle.click();
		await expect(page.getByRole("button", { name: "Send a test notification" })).toBeVisible();
		await expectNoHorizontalScroll(page);
		await page.getByLabel("Delivery time").evaluate((input) => input.scrollIntoView({ block: "center" }));
		await page.screenshot({ path: test.info().outputPath("reminders.png"), scale: "css" });
		await toggle.click();
		await expect(toggle).not.toBeChecked();
	}
	await expectNoHorizontalScroll(page);
});
