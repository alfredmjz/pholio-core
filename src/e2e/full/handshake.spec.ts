import { prepare, verify, cancel } from "@/app/allocations/handshake/pairing";
import { asUser, disconnect, synchronize } from "@/app/allocations/handshake/sync";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { test, expect, SIGNED_OUT } from "@/e2e/fixtures";
import { adminClient, signInNewUser } from "@/e2e/support/users";

test.use({ storageState: SIGNED_OUT, hasTouch: true });
test("review and reconcile monthly Handshake shares", async ({ page }, info) => {
	test.skip(
		info.project.name !== "desktop" ||
			process.env.HANDSHAKE_LOCAL_FIXTURE !== "true" ||
			process.env.HANDSHAKE_ORIGIN !== "http://127.0.0.1:15492",
		"Requires the loopback fixture"
	);
	test.setTimeout(120000);
	const id = await signInNewUser(page, "handshake");
	const db = adminClient();
	for (const month of [10, 11]) {
		const { data } = await db.from("allocations").insert({ user_id: id, year: 2026, month }).select("id").single();
		for (const name of ["Dining Out", "Transit", "Commute"])
			expect(
				(await db.from("allocation_categories").insert({ user_id: id, allocation_id: data!.id, name })).error
			).toBeNull();
	}
	const token = "hsk_" + "a".repeat(43);
	const owner = randomUUID(),
		group = randomUUID(),
		other = randomUUID();
	const dinner = {
		id: randomUUID(),
		description: "Dinner",
		category: "food",
		amountCents: 334,
		entryDate: "2026-10-02",
	};
	const ride = { ...dinner, id: randomUUID(), description: "Train", category: "travel" };
	let expenses = [dinner, ride],
		fail = false;
	let pendingIds: string[] = [];
	const server = createServer((req, res) => {
		if (req.url === "/settings") {
			res.setHeader("content-type", "text/html");
			return res.end(`<button>Allow read access</button><script>
 const state=location.hash.split("=")[1];
 const target="http://127.0.0.1:3100";
 window.addEventListener("message",e=>{if(e.origin===target && e.data.state===state && e.data.type==="pholio-input-ready")document.title="Input ready"});
 opener.postMessage({type:"handshake-ready",state},target);
 document.querySelector("button").onclick=()=>opener.postMessage({type:"handshake-approved",state,owner:"${owner}",token:"${token}"},target);
 </script>`);
		}
		res.setHeader("content-type", "application/json");
		if (req.headers.authorization === "Bearer " + token) {
			if (!fail && req.url === "/api/v1/spending")
				return res.end(JSON.stringify({ userId: owner, groups: [{ id: group, name: "Tokyo", expenses, pendingIds }] }));
			if (req.url === "/api/v1/groups")
				return res.end(
					JSON.stringify({
						groups: [
							{ id: group, name: "Tokyo" },
							{ id: other, name: "Zurich" },
						],
					})
				);
			if (req.url === "/api/v1/me") return res.end(JSON.stringify({ userId: owner, displayName: "Tokyo visitor" }));
			if (
				!fail &&
				[group, other].some(
					(g) =>
						req.url === "/api/v1/groups/" + g + "/expenses?month=" + (expenses[0]?.entryDate.slice(0, 7) ?? "2026-10")
				)
			)
				return res.end(JSON.stringify({ expenses }));
		}
		res.writeHead(500);
		res.end("{}");
	});
	await new Promise<void>((resolve) => server.listen(15492, "127.0.0.1", resolve));
	const button = (name: string) => page.getByRole("button", { name, exact: true });
	const dialog = page.getByRole("dialog");
	const ledger = async () =>
		(
			await db
				.from("transactions")
				.select("name,amount,transaction_date,linked_account_transaction_id")
				.eq("user_id", id)
		).data;
	async function open(month = 10, g = group) {
		await page.goto("/allocations?year=2026&month=" + month);
		await button("More budget actions").click();
		await page.getByText("Import from Handshake", { exact: true }).click();
		await dialog.locator("input").fill(token);
		await button("Connect").click();
		await dialog.getByRole("combobox").selectOption(g);
		await button("Review bills").click();
		await expect(button("Confirm import")).toBeVisible();
		expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
	}
	async function confirm() {
		await button("Confirm import").click();
		await expect(dialog).toBeHidden();
	}
	try {
		await page.setViewportSize({ width: 375, height: 812 });
		await open();
		await expect(page.getByLabel("Category for Dinner")).toHaveValue("Dining Out");
		await expect(page.getByLabel("Category for Train")).toHaveValue("");
		async function create() {
			await button("New category").first().click();
			await page.getByLabel("Category name").fill("My table");
			await button("Use name").click();
		}
		await create();
		await button("Cancel").click();
		expect(await ledger()).toEqual([]);
		expect((await db.from("allocation_categories").select("id").eq("user_id", id).eq("name", "My table")).data).toEqual(
			[]
		);
		await page.setViewportSize({ width: 1440, height: 900 });
		await open();
		await create();
		await page.getByLabel("Category for Train").selectOption("Commute");
		await confirm();
		expect(await ledger()).toHaveLength(2);
		await open();
		await confirm();
		expect(await ledger()).toHaveLength(2);
		await open();
		await expect(page.getByLabel("Category for Dinner")).toHaveValue("My table");
		fail = true;
		await button("Confirm import").click();
		await expect(dialog.getByRole("alert")).toBeVisible();
		expect(await ledger()).toHaveLength(2);
		fail = false;
		expenses = [{ ...ride, id: randomUUID(), entryDate: "2026-11-03" }];
		await open(11, other);
		await expect(page.getByLabel("Category for Train")).toHaveValue("");
		await open(11);
		await expect(page.getByLabel("Category for Train")).toHaveValue("Commute");
		expenses = [{ ...ride, entryDate: "2026-11-04", amountCents: 501 }];
		await button("Confirm import").click();
		await expect(dialog.getByRole("alert")).toContainText("changed");
		await open(11);
		await confirm();
		expenses = [];
		await open();
		await expect(dialog).toContainText("Remove missing bills");
		await confirm();
		expect(await ledger()).toEqual([
			{ name: "Train", amount: -5.01, transaction_date: "2026-11-04", linked_account_transaction_id: null },
		]);
		expect((await db.from("account_transactions").select("id").eq("user_id", id)).data).toEqual([]);
		expenses = [{ ...dinner, id: randomUUID() }];
		expect(
			(
				await db
					.from("transactions")
					.insert({ user_id: id, name: "Manual", amount: -3.34, transaction_date: dinner.entryDate })
			).error
		).toBeNull();
		await open();
		await expect(dialog.getByText(/Possible duplicate/)).toBeVisible();
		await expect(dialog.getByLabel("Include this bill")).not.toBeChecked();
		await confirm();
		expect(await ledger()).toHaveLength(2);
		expenses = [
			{ ...ride, entryDate: "2026-11-04", amountCents: 501 },
			{ ...dinner, description: "Pending supper", entryDate: "2026-11-10" },
		];
		pendingIds = [dinner.id];
		await page.goto("/settings");
		const opened = page.waitForEvent("popup");
		const toggle = page.getByRole("switch", { name: "Handshake" });
		await expect(toggle).toBeEnabled();
		await expect(page.getByText(/Could not complete the import/)).toHaveCount(0);
		await expect(toggle).not.toBeChecked();
		await toggle.click();
		const popup = await opened;
		const allow = popup.getByRole("button", { name: "Allow read access" });
		await allow.waitFor();
		const state = new URL(popup.url()).hash.split("=")[1];
		const verification = String(
			createHash("sha256")
				.update("Pholio verification " + state + token)
				.digest()
				.readUInt32BE() % 1000000
		).padStart(6, "0");
		await allow.click();
		await expect(page.getByText("Tokyo visitor")).toBeVisible();
		await expect(popup).toHaveTitle("Input ready");
		const field = page.getByLabel("Enter the six-digit code shown in Handshake.");
		await field.fill(verification === "000000" ? "111111" : "000000");
		await button("Verify and enable").click();
		await expect(page.getByText(/That code does not match/)).toBeVisible();
		await expect(toggle).not.toBeChecked();
		expect(await ledger()).toHaveLength(2);
		fail = true;
		await field.fill(verification);
		await button("Verify and enable").click();
		await expect(field).toHaveCount(0);
		await expect(page.getByText(/first sync failed/i)).toBeVisible();
		expect(await ledger()).toHaveLength(2);
		fail = false;
		const reopened = page.waitForEvent("popup");
		await button("Start again").click();
		const next = await reopened;
		await next.getByRole("button", { name: "Allow read access" }).click();
		await expect(next).toHaveTitle("Input ready");
		const newState = new URL(next.url()).hash.split("=")[1];
		await field.fill(
			String(
				createHash("sha256")
					.update("Pholio verification " + newState + token)
					.digest()
					.readUInt32BE() % 1000000
			).padStart(6, "0")
		);
		await button("Verify and enable").click();
		await expect(toggle).toBeChecked();
		expect(await ledger()).toHaveLength(2);
		for (const width of [375, 1440]) {
			await page.setViewportSize({ width, height: 850 });
			await page.goto("/allocations?year=2026&month=11");
			const pending = page.getByRole("region", { name: "Transactions" }).getByRole("region", { name: "Pending" });
			await expect(pending).toContainText("Pending supper");
			await expect(pending).toContainText("$3.34");
			await expect(pending.getByRole("listitem").filter({ hasText: "Pending supper" })).not.toContainText(
				/Handshake|[·•]/
			);
			await expect(pending.getByText("Pending", { exact: true })).toHaveCount(1);
			const search = page.getByRole("searchbox", { name: "Search transactions" });
			await search.fill("Tokyo");
			await expect(pending).toContainText("Pending supper");
			await search.fill("absent record");
			await expect(pending).toHaveCount(0);
			await search.clear();
			const help = pending.getByRole("button", { name: "What does pending mean?" });
			const tooltip = page.getByRole("tooltip");
			await expect(tooltip).toBeHidden();
			await help.hover();
			await expect(tooltip).toHaveText("Unsettled bills from Handshake");
			await page.keyboard.press("Escape");
			await expect(tooltip).toBeHidden();
			await help.focus();
			await expect(tooltip).toBeVisible();
			await help.blur();
			await expect(tooltip).toBeHidden();
			await page.mouse.move(0, 0);
			await help.tap();
			await expect(help).toHaveAttribute("data-state", /^(instant|delayed)-open$/);
			await expect(tooltip).toBeVisible();
			await help.tap();
			await expect(tooltip).toBeHidden();
			expect(await pending.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
		}
		pendingIds = [];
		await synchronize(id);
		await page.reload();
		await expect(
			page.getByRole("region", { name: "Transactions" }).getByRole("region", { name: "Pending" })
		).toHaveCount(0);
		expect(await ledger()).toHaveLength(3);
		expenses[1].amountCents = 802;
		await synchronize(id);
		expect(await ledger()).toContainEqual(expect.objectContaining({ name: "Pending supper", amount: -8.02 }));
		fail = true;
		await expect(synchronize(id)).rejects.toThrow();
		expect(await ledger()).toHaveLength(3);
		await page.goto("/settings");
		await expect(toggle).toBeChecked();
		await expect(toggle).toBeEnabled();
		const retry = page.getByRole("button", { name: "Retry sync" });
		await expect(retry).toBeVisible();
		fail = false;
		await retry.click();
		await expect(retry).toHaveCount(0);

		// Simulate a background failure and recovery while Settings stays mounted.
		const resume = () =>
			page.evaluate(() => {
				document.dispatchEvent(new Event("visibilitychange"));
			});
		fail = true;
		await expect(synchronize(id)).rejects.toThrow();
		await resume();
		await expect(retry).toBeVisible();
		fail = false;
		await synchronize(id);
		await resume();
		await expect(retry).toHaveCount(0);
		expenses.pop();
		await synchronize(id);
		expect(await ledger()).toHaveLength(2);
		await page.goto("/settings");
		await toggle.click();
		await expect(toggle).not.toBeChecked();
		expect(await synchronize(id)).toBe(false);
		await expect(prepare(id, token, randomUUID(), state)).rejects.toThrow("account changed");
		const issue = async () => (await prepare(id, token, owner, state)).ticket;
		const cancelled = await issue();
		await cancel(id, cancelled);
		await expect(verify(id, cancelled, verification)).rejects.toThrow("expired");
		const expired = await issue();
		await asUser(id, async (sql) => {
			await sql`update handshake_pairings set expires_at=now()-interval '1 minute' where user_id=${id}`;
		});
		await expect(verify(id, expired, verification)).rejects.toThrow("expired");
		const locked = await issue();
		for (let i = 0; i < 5; i++)
			await expect(verify(id, locked, verification === "000000" ? "111111" : "000000")).rejects.toThrow(
				"does not match"
			);
		await expect(verify(id, locked, verification)).rejects.toThrow("expired");
		const once = await issue();
		await expect(verify(randomUUID(), once, verification)).rejects.toThrow();
		await verify(id, once, verification);
		await disconnect(id);
		await expect(verify(id, once, verification)).rejects.toThrow("expired");
	} finally {
		server.close();
	}
});
