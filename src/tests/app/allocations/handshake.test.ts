import { expect, test } from "bun:test";
import { snapshot, suggest, preferences, type Bill, type Review } from "@/app/allocations/handshake/model";

const bill: Bill = {
	id: crypto.randomUUID(),
	entryDate: "2026-11-02",
	amountCents: 334,
	description: "Dinner",
	category: "food",
};
test("only accepts complete, unique positive shares with real dates", () => {
	for (const expenses of [
		[bill, bill],
		[{ ...bill, entryDate: "2026-02-29" }],
		[{ ...bill, category: undefined }],
		...[0, -1, 1.5].map((amountCents) => [{ ...bill, amountCents }]),
	]) {
		expect(snapshot.safeParse({ expenses }).success).toBe(false);
	}
	expect(snapshot.safeParse({ payments: [] }).success).toBe(false);
	expect(snapshot.parse({ expenses: [], future: "field" })).toEqual({ expenses: [] });
});
test("exact, contextual, ambiguous and missing suggestions", () => {
	expect(suggest(bill, ["Dining Out", "🍔 FOOD"], {}).name).toBe("🍔 FOOD");
	expect(suggest({ ...bill, category: "stay" }, ["Lodging"], {}).name).toBe("Lodging");
	expect(suggest({ ...bill, category: null }, ["Dining Out"], {}).name).toBeNull();
	expect(suggest({ ...bill, category: "travel" }, ["Commute", "Transit"], {}).reason).toBe("Several matches");
	expect(
		suggest({ ...bill, category: "travel", description: "Tokyo metro" }, ["Tokyo Transit", "Flights"], {}).name
	).toBe("Tokyo Transit");
	expect(suggest(bill, ["Food"], { food: "Elsewhere" }).name).toBeNull();
	expect(suggest(bill, ["Food", "FOOD"], { food: "food" }).name).toBeNull();
	expect(suggest(bill, ["Food", "夜"], { food: "夜" }).name).toBe("夜");
	expect(suggest(bill, ["Food"], { food: null }).name).toBeNull();
});
test("one-off changes leave saved choices alone and creation must be explicit", () => {
	const prefs = { food: "A" };
	const choice = { id: bill.id, name: "B", skip: false, create: false, remember: false };
	const review: Review = {
		names: ["A"],
		revision: "",
		removed: [],
		rows: [{ ...bill, choice, reason: "", possible: [] }],
	};
	expect(() => preferences(review, [choice], prefs)).toThrow();
	expect(preferences(review, [{ ...choice, create: true }], prefs)).toEqual(prefs);
	expect(preferences(review, [{ ...choice, create: true, remember: true }], prefs)).toEqual({ food: "B" });
	expect(prefs.food).toBe("A");
	expect(() => preferences(review, [], prefs)).toThrow();
});
