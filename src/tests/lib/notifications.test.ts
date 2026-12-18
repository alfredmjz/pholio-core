import { expect, test } from "bun:test";
import { notificationSummary } from "@/lib/notifications";
test("payment reminders read as a sentence", () => {
	const bill = { kind: "recurring_due" as const, detail: "Bill", amount: 28.46, dueDate: "2026-12-24" };
	expect(notificationSummary(bill, "2026-12-18")).toBe("Bill of $28.46 due on Thu, Dec 24");
	expect(notificationSummary(bill, "2026-12-23")).toBe("Bill of $28.46 due tomorrow");
	expect(notificationSummary(bill, "2026-12-24")).toBe("Bill of $28.46 due today");
	expect(notificationSummary({ ...bill, detail: "Subscription renewal" }, "2026-12-25")).toBe(
		"Subscription renewal of $28.46 was due on Thu, Dec 24"
	);
});
