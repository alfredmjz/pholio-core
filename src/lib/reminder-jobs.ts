import type { PostgrestClient as SupabaseClient } from "@supabase/postgrest-js";
import { enteredStatement, statementLedgerSince, type StatementLedgerRow } from "@/lib/credit-card-statement";
import { getTodayDateString } from "@/lib/date-utils";
import { toFormatSettings, type FormatSettings } from "@/lib/format";
import {
	findDueReminders,
	type DueReminder,
	type ReminderCard,
	type ReminderFeeAccount,
	type ReminderRecurring,
} from "@/lib/reminders";

// Pholio is built around Canadian accounts, so a user who never picked a time zone gets Toronto's.
export const REMINDER_FALLBACK_TIMEZONE = "America/Toronto";
const PAGE_SIZE = 1000;

export interface ReminderUser {
	id: string;
	email: string;
	timezone: string | null;
	locale: string | null;
	default_currency: string | null;
	notify_lead_days: number;
	notify_in_app?: boolean;
	notify_email?: boolean;
}

export interface ReminderItems {
	cards: ReminderCard[];
	recurring: ReminderRecurring[];
	feeAccounts?: ReminderFeeAccount[];
}

/** "Institution - Name", or just the name when the institution is blank or the same. */
function accountLabel(row: { name: string; institution?: unknown }): string {
	const institution = typeof row.institution === "string" ? row.institution.trim() : "";
	return institution && institution.toLowerCase() !== row.name.toLowerCase()
		? `${institution} - ${row.name}`
		: row.name;
}

/**
 * Active credit cards with a due day, active recurring items, and accounts with fee terms with the
 * items paid from them, grouped by user.
 */
export async function loadReminderItems(
	supabase: SupabaseClient,
	userIds: string[]
): Promise<Map<string, ReminderItems>> {
	const byUser = new Map<string, ReminderItems>(
		userIds.map((id) => [id, { cards: [], recurring: [], feeAccounts: [] }])
	);
	if (userIds.length === 0) return byUser;

	const [cardsResult, recurringResult, feeAccountsResult] = await Promise.all([
		supabase
			.from("accounts")
			.select(
				"id, user_id, name, institution, current_balance, payment_due_date, statement_day, statement_balance, statement_balance_date, account_types!inner(code)"
			)
			.in("user_id", userIds)
			.eq("is_active", true)
			.eq("account_types.code", "credit_card")
			.not("payment_due_date", "is", null),
		supabase
			.from("recurring_expenses")
			.select("id, user_id, name, amount, next_due_date, category, billing_period, account_id")
			.in("user_id", userIds)
			.eq("is_active", true),
		supabase
			.from("accounts")
			.select(
				"id, user_id, name, institution, current_balance, credit_limit, overdraft_protection, overdraft_limit, overdraft_fee, nsf_fee, over_limit_fee, account_types!inner(class)"
			)
			.in("user_id", userIds)
			.eq("is_active", true)
			.or("overdraft_fee.gt.0,nsf_fee.gt.0,over_limit_fee.gt.0"),
	]);

	if (cardsResult.error) throw cardsResult.error;
	if (recurringResult.error) throw recurringResult.error;
	if (feeAccountsResult.error) throw feeAccountsResult.error;

	const cards = cardsResult.data ?? [];
	const ledgers = await loadStatementLedgers(
		supabase,
		cards.map((row) => row.id)
	);
	for (const row of cards) {
		byUser.get(row.user_id)?.cards.push({
			id: row.id,
			name: accountLabel(row),
			balance: Number(row.current_balance),
			dueDay: Number(row.payment_due_date),
			statementDay: row.statement_day,
			enteredStatement: enteredStatement(row.statement_balance, row.statement_balance_date),
			ledger: ledgers.get(row.id),
		});
	}
	for (const row of recurringResult.data ?? []) {
		byUser.get(row.user_id)?.recurring.push({
			id: row.id,
			name: row.name,
			amount: Number(row.amount),
			nextDueDate: row.next_due_date,
			category: row.category,
		});
	}
	for (const row of feeAccountsResult.data ?? []) {
		const items = (recurringResult.data ?? [])
			.filter((item) => item.account_id === row.id)
			.map((item) => ({
				id: item.id,
				name: item.name,
				amount: Number(item.amount),
				next_due_date: item.next_due_date,
				billing_period: item.billing_period,
			}));
		if (items.length === 0) continue;
		const type = Array.isArray(row.account_types) ? row.account_types[0] : row.account_types;
		byUser.get(row.user_id)?.feeAccounts?.push({
			id: row.id,
			name: accountLabel(row),
			terms: {
				current_balance: Number(row.current_balance),
				credit_limit: row.credit_limit == null ? null : Number(row.credit_limit),
				overdraft_protection: row.overdraft_protection,
				overdraft_limit: row.overdraft_limit,
				overdraft_fee: row.overdraft_fee,
				nsf_fee: row.nsf_fee,
				over_limit_fee: row.over_limit_fee,
				account_type: type ?? null,
			},
			items,
		});
	}

	return byUser;
}

/** Each card's recent ledger rows, enough to work out its latest statement. */
async function loadStatementLedgers(
	supabase: SupabaseClient,
	cardIds: string[]
): Promise<Map<string, StatementLedgerRow[]>> {
	const byCard = new Map<string, StatementLedgerRow[]>(cardIds.map((id) => [id, []]));
	if (cardIds.length === 0) return byCard;

	const since = statementLedgerSince(new Date().toISOString().slice(0, 10));
	for (let from = 0; ; from += PAGE_SIZE) {
		const { data, error } = await supabase
			.from("account_transactions")
			.select("id, account_id, amount, transaction_date")
			.in("account_id", cardIds)
			.gte("transaction_date", since)
			.order("id")
			.range(from, from + PAGE_SIZE - 1);
		if (error) throw error;
		for (const row of data ?? []) {
			byCard.get(row.account_id)?.push({ amount: Number(row.amount), transaction_date: row.transaction_date });
		}
		if (!data || data.length < PAGE_SIZE) break;
	}
	return byCard;
}

export function remindersFor(user: ReminderUser, items: ReminderItems): { today: string; reminders: DueReminder[] } {
	let today: string;
	try {
		today = getTodayDateString(user.timezone || REMINDER_FALLBACK_TIMEZONE);
	} catch {
		today = getTodayDateString(REMINDER_FALLBACK_TIMEZONE);
	}
	return { today, reminders: findDueReminders({ today, leadDays: user.notify_lead_days, ...items }) };
}

export function formatSettingsFor(user: Pick<ReminderUser, "locale" | "default_currency">): FormatSettings {
	return toFormatSettings(user.locale, user.default_currency);
}

export function reminderLinks(appUrl: string) {
	return {
		app: `${appUrl}/dashboard`,
		settings: `${appUrl}/settings#notifications`,
		logo: `${appUrl}/pholio-icon.gif`,
		logoStill: `${appUrl}/pholio-icon.png`,
	};
}
