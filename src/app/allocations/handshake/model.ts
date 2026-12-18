import { z } from "zod";

const keys = ["food", "drinks", "stay", "travel", "groceries", "fun"] as const;
export const uuid = z
	.string()
	.regex(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i)
	.toLowerCase();
export const scopeSchema = z.object({
	token: z.union([z.literal(""), z.string().regex(/^hsk_[\w-]{43}$/)]),
	group: uuid,
	month: z.string().regex(/^(20[2-9]\d|2100)-(0[1-9]|1[0-2])$/),
});
export type Scope = z.infer<typeof scopeSchema>;
export const snapshot = z
	.object({
		expenses: z.array(
			z.object({
				id: uuid,
				description: z.string(),
				entryDate: z.iso.date(),
				amountCents: z.number().int().positive().max(999999999999999),
				category: z.enum(keys).nullable(),
			})
		),
	})
	.refine(({ expenses }) => new Set(expenses.map((e) => e.id)).size === expenses.length);
export type Bill = z.infer<typeof snapshot>["expenses"][number];
export type Preferences = Partial<Record<(typeof keys)[number], string | null>>;
export const selection = z.object({
	id: uuid,
	name: z.string().min(1).max(100).nullable(),
	remember: z.boolean(),
	skip: z.boolean(),
	create: z.boolean(),
});
export type Choice = z.infer<typeof selection>;
export type Previous = { id: string; name: string; date: string; cents: string; target: string | null };
export type Review = {
	revision: string;
	names: string[];
	removed: Previous[];
	rows: (Bill & {
		previous?: Previous;
		possible: string[];
		reason: string;
		preferred?: string | null;
		choice: Choice;
	})[];
};

const synonyms = {
	food: ["dining", "dining out", "restaurants", "eating out", "meals", "takeout"],
	drinks: ["bars", "coffee", "alcohol", "beverages", "cafes"],
	stay: ["hotels", "hotel", "lodging", "accommodation", "accommodations", "airbnb"],
	travel: ["transit", "commute", "transport", "transportation", "flights", "public transit", "trains", "taxis"],
	groceries: ["grocery", "supermarket", "supermarkets", "food shopping"],
	fun: ["entertainment", "leisure", "activities", "recreation", "outings"],
};
const clean = (s: string) =>
	s
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();
export function suggest(bill: Bill, names: string[], prefs: Preferences, previous?: Previous) {
	const key = bill.category;
	const blank = { name: null, reason: "Uncategorized" };
	if (previous || (key && prefs[key] !== undefined)) {
		const saved = previous ? previous.target : key ? prefs[key] : null;
		if (previous && saved && names.includes(saved)) return { name: saved, reason: "Previously imported" };
		const matches = names.filter((n) => n.toLowerCase() === saved?.toLowerCase());
		if (saved && matches.length !== 1) return { ...blank, reason: "Check saved category" };
		return { name: matches[0] ?? null, reason: previous ? "Previously imported" : "Remembered" };
	}
	if (!key) return blank;
	const exact = names.filter((n) => clean(n) === key);
	const candidates = exact.length
		? exact
		: names.filter((n) => [key, ...synonyms[key]].some((word) => (" " + clean(n) + " ").includes(" " + word + " ")));
	if (candidates.length === 1) return { name: candidates[0], reason: "Suggested" };
	if (candidates.length > 1) {
		const words = clean(bill.description).split(" ");
		const context = candidates.filter((n) =>
			clean(n)
				.split(" ")
				.some((w) => w.length > 3 && w !== key && words.includes(w))
		);
		if (!exact.length && context.length === 1) return { name: context[0], reason: "Suggested" };
		return { ...blank, reason: "Several matches" };
	}
	return blank;
}

export function preferences(review: Review, choices: Choice[], prefs: Preferences) {
	if (choices.length !== review.rows.length) throw Error();
	const next = { ...prefs };
	for (const row of review.rows) {
		const choice = choices.find((c) => c.id === row.id);
		if (!choice || (choice.skip && row.previous)) throw Error();
		if (choice.skip) continue;
		if (choice.name && !review.names.includes(choice.name) && (!choice.create || !choice.name.trim())) throw Error();
		if (choice.remember) {
			if (
				!row.category ||
				review.rows.some(
					(other) =>
						other.id !== row.id &&
						other.category === row.category &&
						choices.some((c) => c.id === other.id && c.remember && !c.skip)
				)
			)
				throw Error();
			next[row.category] = choice.name;
		}
	}
	return next;
}
