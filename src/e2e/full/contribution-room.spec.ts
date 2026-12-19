import { settle } from "@/e2e/support/settle";
import { test, expect, expectNoHorizontalScroll, openDialog, SIGNED_OUT, uniqueName } from "@/e2e/fixtures";
import { signInNewUser } from "@/e2e/support/users";
import type { Page } from "@playwright/test";

// Room is pooled per user and plan, and deposits stay in the pool, so every attempt signs in a
// user of its own: a retry would otherwise start with the failed attempt's deposits.
test.use({ storageState: SIGNED_OUT });

// One plan per project, so each plan's wording is covered.
const PLAN_BY_PROJECT: Record<string, string> = { desktop: "TFSA", android: "FHSA", iphone: "RESP" };
// CRA's own name for each plan's room, as the warnings use it.
const ROOM_TERM: Record<string, string> = {
	TFSA: "TFSA contribution room",
	FHSA: "FHSA participation room",
	RESP: "RESP contribution room",
};

async function createRegisteredAccount(page: Page, plan: string, accountName: string, room?: string) {
	await settle(page);
	await page.goto("/accounts");
	const addDialog = page.getByRole("dialog", { name: "Add account" });
	await openDialog(page.getByRole("button", { name: /Add account/i }), addDialog);
	// Step 1: the kind of account. Picking a tile moves on to the details.
	await addDialog.getByRole("radio", { name: "Investment", exact: true }).click();
	await addDialog.getByLabel(/Account name/i).fill(accountName);
	// Current Balance is left blank on purpose: a blank balance is saved as 0.
	await addDialog.getByRole("switch", { name: "Track Contribution Room" }).click();
	await addDialog.getByRole("combobox", { name: "Plan Type" }).click();
	await page.getByRole("option", { name: plan, exact: true }).click();
	const roomInput = addDialog.getByLabel(new RegExp(`^Current ${plan} `));
	if (room) {
		await roomInput.fill(room);
	} else {
		// The plan room is shared, so a second account of the plan starts with it entered.
		await expect(roomInput).not.toHaveValue("");
	}
	await addDialog.getByRole("button", { name: /Continue/ }).click();
	// Step 3: notes are optional.
	await addDialog.getByRole("button", { name: /Create Account/ }).click();
	await expect(page.getByText("Account created successfully")).toBeVisible();
}

async function deposit(page: Page, amount: string) {
	const transactionDialog = page.getByRole("dialog", { name: "Add Transaction" });
	await openDialog(page.getByRole("button", { name: "Add Deposit" }), transactionDialog);
	await transactionDialog.getByLabel(/Amount/).fill(amount);
	return transactionDialog;
}

// Issue #121: registered-plan room belongs to the person, so every account of the plan shares
// one room derived from the ledger in PostgreSQL. Going over it only warns, never blocks.
test("accounts of one plan share contribution room and warn on an over-contribution", async ({ page }, testInfo) => {
	// A sign-up, two account creations and two deposits: past the default 30s on a loaded CI runner.
	test.slow();
	const plan = PLAN_BY_PROJECT[testInfo.project.name] ?? "TFSA";
	await signInNewUser(page, `room-${plan.toLowerCase()}`);
	const firstName = uniqueName(`E2E ${plan} One`, testInfo.project.name);
	const secondName = uniqueName(`E2E ${plan} Two`, testInfo.project.name);

	await createRegisteredAccount(page, plan, firstName, "1000");
	await page.getByRole("link", { name: new RegExp(firstName) }).click();
	await expect(page).toHaveURL(/\/accounts\/[\w-]+$/);

	const card = page.getByTestId("contribution-room-card");
	// The card names the room with CRA's term, e.g. "TFSA contribution room left".
	await expect(card.getByText(`${ROOM_TERM[plan]} left`)).toBeVisible();
	await expectNoHorizontalScroll(page);

	let dialog = await deposit(page, "600");
	await expect(dialog.getByTestId("contribution-room-warning")).toBeHidden();
	await dialog.getByLabel(/Description/).fill(`E2E first ${plan} contribution`);
	await dialog.getByRole("button", { name: "Add Transaction" }).click();
	await expect(page.getByText("Transaction added")).toBeVisible();
	// Wait for the card to refetch before leaving, so no request is cut off by the navigation.
	await expect(card.getByText("$600.00 used of $1,000.00", { exact: false })).toBeVisible();

	await createRegisteredAccount(page, plan, secondName);
	await page.getByRole("link", { name: new RegExp(secondName) }).click();
	await expect(page).toHaveURL(/\/accounts\/[\w-]+$/);
	// The first account's deposit already used room shared with this account.
	await expect(card.getByText("$600.00 used of $1,000.00", { exact: false })).toBeVisible();

	dialog = await deposit(page, "600");
	await expect(dialog.getByTestId("contribution-room-warning")).toContainText(`$200.00 over your ${ROOM_TERM[plan]}`);
	await dialog.getByLabel(/Description/).fill(`E2E second ${plan} contribution`);
	await dialog.getByRole("button", { name: "Add Transaction" }).click();

	await expect(page.getByText("Transaction added")).toBeVisible();
	await expect(card.getByText("$1,200.00 used of $1,000.00", { exact: false })).toBeVisible();
	await expect(card.getByText(`Shared by your 2 ${plan} accounts`)).toBeVisible();
});

// The user's own contributed-this-year figure replaces the ledger total up to its date, and
// clearing it goes back to the ledger total.
test("the contributed-this-year figure replaces the ledger total", async ({ page }, testInfo) => {
	test.slow();
	const plan = PLAN_BY_PROJECT[testInfo.project.name] ?? "TFSA";
	await signInNewUser(page, `contributed-${plan.toLowerCase()}`);
	const name = uniqueName(`E2E ${plan} Figure`, testInfo.project.name);

	await createRegisteredAccount(page, plan, name, "1000");
	await page.getByRole("link", { name: new RegExp(name) }).click();
	await expect(page).toHaveURL(/\/accounts\/[\w-]+$/);
	const card = page.getByTestId("contribution-room-card");

	const dialog = await deposit(page, "200");
	await dialog.getByLabel(/Description/).fill(`E2E ${plan} deposit`);
	await dialog.getByRole("button", { name: "Add Transaction" }).click();
	await expect(card.getByText("$200.00 used of $1,000.00", { exact: false })).toBeVisible();

	const editDialog = page.getByRole("dialog", { name: "Contributed this year" });
	await openDialog(card.getByRole("button", { name: "Edit contributed this year" }), editDialog);
	await editDialog.getByLabel("Amount").fill("500");
	await editDialog.getByRole("button", { name: "Save" }).click();
	await expect(page.getByText("Contributed amount saved")).toBeVisible();
	await expect(card.getByText("$500.00 used of $1,000.00", { exact: false })).toBeVisible();
	await expect(card.getByText("Includes your figure of $500.00", { exact: false })).toBeVisible();
	await expectNoHorizontalScroll(page);

	await openDialog(card.getByRole("button", { name: "Edit contributed this year" }), editDialog);
	await expect(editDialog.getByLabel("Amount")).toHaveValue("500");
	await editDialog.getByLabel("Amount").fill("");
	await editDialog.getByRole("button", { name: "Save" }).click();
	await expect(page.getByText("Contributed amount cleared")).toBeVisible();
	await expect(card.getByText("$200.00 used of $1,000.00", { exact: false })).toBeVisible();
});
