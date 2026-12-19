import { expect, test } from "bun:test";
import { recurringLogo } from "@/app/recurring/recurring-logo";
import { emptyRecurringForm, expenseToForm, formToPayload } from "@/app/recurring/components/recurring-form";
import { selectUpcomingBills, toBillInput } from "@/app/dashboard/heads-up";

const valid = { amount: 28.46, frequencyValue: 1 };
const form = { ...emptyRecurringForm(new Date(2026, 11, 24)), name: "Goodlife", category: "bill", amount: "28.46" };
function save(id: string, logoDomain?: string) {
	return {
		id,
		user_id: "user",
		is_active: true,
		currency: "CAD",
		created_at: null,
		updated_at: null,
		...formToPayload({ ...form, logoDomain }, valid),
	};
}
test("same-name bills retain individual logo choices through the dashboard mapping", () => {
	const rows = [save("a"), save("b", "one.ca"), save("c", "two.ca")];
	const upcoming = selectUpcomingBills(rows.map(toBillInput), "2026-12-18");
	for (const row of rows)
		expect(upcoming.find((item) => item.id === row.id)?.logoDomain).toBe(expenseToForm(row).logoDomain);
	expect(rows.map(recurringLogo)).toEqual([undefined, "one.ca", "two.ca"]);
});
test("clearing a logo survives editing and keeps unrelated metadata", () => {
	const row = save("a", "one.ca");
	const values = expenseToForm(row);
	const cleared = formToPayload({ ...values, logoDomain: undefined, is_automated: false }, valid, {
		domain: "one.ca",
		note: "keep",
	});
	expect(cleared.service_provider).toBeNull();
	expect(cleared.meta_data).toEqual({ domain: null, no_logo_lookup: true, note: "keep", is_automated: false });
	expect(toBillInput({ ...row, ...cleared }).logoDomain).toBeUndefined();
	expect(recurringLogo(formToPayload({ ...values, category: "transfer" }, valid))).toBeUndefined();
});
test("legacy provider guesses and opted-out domains stay hidden", () => {
	expect(toBillInput({ ...save("a"), service_provider: "guess", meta_data: null }).logoDomain).toBeUndefined();
	expect(recurringLogo({ meta_data: { domain: "example.ca", no_logo_lookup: true } })).toBeUndefined();
});
