import { test, expect, openDialog, uniqueName } from "@/e2e/fixtures";

test(
	"frequency can be cleared while typing and is validated on submit",
	{ tag: "@smoke" },
	async ({ page }, testInfo) => {
		const name = uniqueName("E2E Rent", testInfo.project.name);

		await page.goto("/recurring");
		const dialog = page.getByRole("dialog", { name: "Add Recurring Expense" });
		await openDialog(page.getByRole("button", { name: /Add recurring/i }), dialog);

		await dialog.getByText("Rent", { exact: true }).click();
		await dialog.getByPlaceholder("Netflix, Rent, etc.").fill(name);
		await page.route("**/api/logos/search?*", (route) =>
			route.fulfill({
				json: {
					results: [
						{ name: "Example", domain: "example.ca" },
						{ name: "Example", domain: "example.org" },
					],
				},
			})
		);
		await dialog.getByRole("button", { name: "Choose logo" }).click();
		await dialog.getByPlaceholder("Search companies").fill("Example");
		await dialog.getByText("example.ca").click();
		await expect(dialog.getByText("example.org")).toHaveCount(0);
		await expect(dialog.getByPlaceholder("Netflix, Rent, etc.")).toHaveValue(name);
		await dialog.getByRole("button", { name: "Remove logo" }).click();
		await dialog.getByPlaceholder("0.00").fill("1200");

		// Deleting the only digit used to snap back to "1".
		const frequency = dialog.getByLabel("Frequency");
		await frequency.click();
		await frequency.press("End");
		await frequency.press("Backspace");
		await expect(frequency).toHaveValue("");

		await dialog.getByRole("button", { name: /Add Expense/ }).click();
		await expect(page.getByText("Invalid frequency")).toBeVisible();
		await expect(dialog).toBeVisible();

		await frequency.pressSequentially("3");
		await expect(frequency).toHaveValue("3");
		await dialog.getByRole("button", { name: /Add Expense/ }).click();

		await expect(page.getByText("Recurring expense added")).toBeVisible();

		// Rent is a bill, listed in the Bills section.
		const bills = page.getByRole("list", { name: "Bills" });
		await expect(bills.getByText(name).first()).toBeVisible();
	}
);
