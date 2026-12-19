import { formatDateParts, formatMoney } from "@/lib/format";
import { parseLocalDate } from "@/lib/date-utils";
import type { ReminderKind } from "@/lib/reminders";

export interface AccountNotification {
	id: string;
	kind: ReminderKind;
	refId: string;
	dueDate: string;
	name: string;
	detail: string;
	amount: number;
	createdAt: string;
	readAt: string | null;
}

export interface UnreadNotifications {
	account: boolean;
	changelog: boolean;
}

export const NO_UNREAD: UnreadNotifications = { account: false, changelog: false };

/** Where selecting a reminder takes you. */
export function notificationHref(notification: Pick<AccountNotification, "kind" | "refId">): string {
	return notification.kind === "recurring_due" ? "/recurring" : `/accounts/${notification.refId}`;
}

export function toAccountNotification(row: Record<string, unknown>): AccountNotification {
	return {
		id: String(row.id),
		kind: row.kind as ReminderKind,
		refId: String(row.ref_id),
		dueDate: String(row.due_date),
		name: String(row.name),
		detail: String(row.detail),
		amount: Number(row.amount),
		createdAt: String(row.created_at),
		readAt: typeof row.read_at === "string" ? row.read_at : null,
	};
}

const MS_PER_DAY = 86_400_000;

function dueLabel(dueDate: string, today: string): string {
	const days = Math.round((parseLocalDate(dueDate).getTime() - parseLocalDate(today).getTime()) / MS_PER_DAY);
	if (days === 0) return "due today";
	if (days === 1) return "due tomorrow";
	const date = formatDateParts(parseLocalDate(dueDate), { weekday: "short", month: "short", day: "numeric" });
	return days < 0 ? `was due on ${date}` : `due on ${date}`;
}

export function notificationSummary(
	notification: Pick<AccountNotification, "kind" | "detail" | "amount" | "dueDate">,
	today: string
) {
	const amount = formatMoney(notification.amount, { showCents: true });
	const due = dueLabel(notification.dueDate, today);
	if (notification.kind === "fee_due") return `${notification.detail}, ${amount} ${due}`;
	return `${notification.detail} of ${amount} ${due}`;
}
