export interface ChangelogEntry {
	/** Stable key; never reuse one. */
	id: string;
	/** Release day, YYYY-MM-DD. */
	date: string;
	version?: string;
	title: string;
	/** What changed for the user, in plain words. */
	items: string[];
}

/** What's new in Pholio, newest first. Every user-facing release adds an entry at the top. */
export const CHANGELOG: ChangelogEntry[] = [
	{
		id: "2026-12-web-reminders",
		date: "2026-12-19",
		title: "Payment reminders on your device",
		items: [
			"Choose when Pholio checks for upcoming payments and turn on push notifications to get reminders when the app is closed.",
		],
	},
	{
		id: "2026-12-bill-reminders",
		date: "2026-12-19",
		title: "Bill reminders and Handshake",
		items: [
			"Payment reminders are easier to read.",
			"Dashboard and Recurring show initials until you choose a service logo.",
			"You can restart Handshake setup or retry a failed sync from Settings.",
		],
	},
	{
		id: "2026-12-responsive-backgrounds",
		date: "2026-12-18",
		title: "Backgrounds on smaller screens",
		items: ["Adaptive weather and Wind lines now shrink to fit phones and smaller windows."],
	},
	{
		id: "2026-12-handshake",
		date: "2026-12-17",
		title: "Sync shared bills from Handshake",
		items: [
			"Verify your Handshake account in Settings under Plugins to sync paid and settled bills, including later edits and deletions, without changing account balances.",
		],
	},
	{
		id: "2026-12-service-logos",
		date: "2026-12-16",
		title: "Service logos",
		items: [
			"Recurring bills now show service logos more reliably and fall back to initials when a logo is unavailable.",
		],
	},
	{
		id: "2026-12-sign-in-links",
		date: "2026-12-16",
		title: "Updated sign-in emails",
		items: ["Your sign-in link works once and expires after 15 minutes."],
	},
	{
		id: "2026-11-bills-pay-down-debt",
		date: "2026-11-16",
		title: "Bills that pay down a mortgage or loan",
		items: [
			"A recurring bill can now pay down a mortgage, loan, line of credit or card. Each payment leaves the account you pay from, lowers what you owe, and still counts in your budget.",
			"Mortgages and loans no longer show up as an account to pay bills from.",
			"Income on a card, loan or line of credit is now only a refund. To pay one down, record a transfer into it.",
		],
	},
	{
		id: "2026-11-excel-export-only",
		date: "2026-11-15",
		title: "A simpler transaction export",
		items: [
			"Exporting transactions from Allocations now downloads an Excel file only. The Open in Sheets option is gone, and you can still open the file in Google Sheets yourself.",
			"Exported dates now match the dates you entered, and recurring payments are marked as recurring.",
		],
	},
	{
		id: "2026-11-debt-payments",
		date: "2026-11-15",
		title: "Payments on cards, loans and lines of credit",
		items: [
			"Record Payment now moves money from the account you pay with into the debt, and both accounts show it as a payment. It no longer shows up as income.",
			"A payment never counts as spending, since the charges were already counted when you made them.",
			"You can set up a recurring payment into a card, loan or line of credit, even from another card, and it shows on both accounts.",
		],
	},
	{
		id: "2026-11-contributed-this-year",
		date: "2026-11-15",
		title: "Set what you've contributed this year",
		items: [
			"On a TFSA, RRSP, FHSA or RESP account, you can now enter how much you've contributed this year, including money put in at other banks. Pholio uses your number instead of its own total, and adds anything you record after that date.",
		],
	},
	{
		id: "2026-11-chequing-interest",
		date: "2026-11-15",
		title: "Interest on chequing accounts",
		items: [
			"Chequing accounts can now have an interest rate, and earn monthly interest like savings accounts.",
			"Yearly recurring items now show the year next to their date, and so does any date that isn't in this year.",
			"The button on the Dashboard's month card now says Open Allocations, matching the page it opens.",
		],
	},
	{
		id: "2026-11-reliable-saves-and-interest",
		date: "2026-11-15",
		title: "More reliable saves and interest",
		items: [
			"A new transaction or transfer is now saved all at once, so a hiccup can no longer leave one side recorded without the other.",
			"Monthly interest and overdraft interest are rounded to the cent and dated by your own day.",
			"Recurring items set to repeat daily now show days when you edit them.",
		],
	},
	{
		id: "2026-11-day-by-day-budget-bars",
		date: "2026-11-13",
		title: "Budget bars that count the days",
		items: [
			"Each category on Allocations now has one segment for every day of the month, with a mark for today, so you can see your spending next to the days left.",
			"Under each bar you'll see what's left and how long you have, like \"$30 left to spend in 15 days\", plus how much that is a day.",
			"Categories spending faster than the month is going now say how far ahead they are.",
		],
	},
	{
		id: "2026-11-clearer-save-errors",
		date: "2026-11-13",
		title: "Clearer messages when a change can't be saved",
		items: [
			"When something can't be saved, the message now says why, like an amount that's more than the account has.",
			"Editing a transaction on an account page now checks it against the account's balance or remaining debt, the same as adding one.",
			"Editing an incoming transfer or a refund on an account page no longer turns it into money going out.",
			"In the demo, budget changes on Allocations now stay while you look around.",
		],
	},
	{
		id: "2026-11-centred-app-icon",
		date: "2026-11-13",
		title: "A centred app icon",
		items: [
			"The Pholio logo now sits in the middle of its home-screen icon. Remove and re-add the shortcut to see the new icon.",
		],
	},
	{
		id: "2026-11-reminders-delivered",
		date: "2026-11-12",
		title: "Reminders now arrive",
		items: [
			"Payment reminders now show up in the bell, and by email if you've turned email on in Settings.",
			"Account fees and monthly interest are now added to your accounts on schedule.",
		],
	},
	{
		id: "2026-11-recurring-transfers",
		date: "2026-11-02",
		title: "Recurring transfers between your accounts",
		items: [
			"Set up a transfer that repeats, like moving money from chequing to your TFSA every month. Choose Transfer when you add a recurring item.",
			"Each transfer is recorded on both accounts on its date, or when you press Transfer if you turn off automatic transfers.",
			"Transfers have their own section on the Recurring page and aren't counted as spending in your budget.",
		],
	},
	{
		id: "2026-11-card-statement-balance-entry",
		date: "2026-11-02",
		title: "Enter your card's statement balance",
		items: [
			"When you add or edit a credit card partway through a statement, you can now enter the statement balance as well as the current balance.",
			"A card's page shows the current balance and the statement balance side by side, with when the statement closed and when it's due.",
		],
	},
	{
		id: "2026-10-investments-amount-deposited",
		date: "2026-10-31",
		title: "Investments show the amount you deposited",
		items: [
			"Pholio doesn't connect to your brokerage, so an investment account now shows what you've put in, less withdrawals, instead of a market value that would go out of date.",
			"Deposits, contributions and transfers in add to it, and withdrawals and transfers out take away from it. Interest is no longer added to investment accounts.",
			"If an investment account shows a market value from before, edit the account and enter the amount you've deposited.",
		],
	},
	{
		id: "2026-10-card-statement-balance",
		date: "2026-10-31",
		title: "Credit cards show a statement balance",
		items: [
			"Credit cards now show the statement balance next to the current balance, with what's still due and when.",
			"Pay the statement in full by its due date and no interest is added that month.",
			"Set the day your statement closes when you add or edit a card. If you leave it empty, it closes 21 days before the due date.",
			"Card payment reminders ask for what's left on the statement, not the whole balance.",
		],
	},
	{
		id: "2026-10-overdraft-fees",
		date: "2026-10-31",
		title: "Overdraft and over-limit fees",
		items: [
			"Bank accounts can now record their overdraft protection, overdraft fee, NSF fee and overdraft interest, and credit cards their over-limit fee.",
			"When a payment takes an account below zero or past its limit, Pholio adds the fee to the account for you. Delete the payment and its fee goes too.",
			"The Recurring page, the account page and your reminders warn you before a bill would cause a fee.",
			"Add the other fees an account charges, like a monthly account fee, a card's annual fee or its cash advance fee, and Pholio adds them when they are due.",
			"A monthly fee can be waived when the balance stays above a minimum, as many banks do.",
			'The Fees figure on an account now counts only fees Pholio has added, not any payment with "fee" in its name.',
		],
	},
	{
		id: "2026-10-rrsp-balance-counts",
		date: "2026-10-31",
		title: "Balance updates now count toward contribution room",
		items: [
			"Setting or raising the balance of an account with room tracking on now counts the increase as a deposit, so your room and annual contribution move.",
		],
	},
	{
		id: "2026-10-cra-sign-in-link",
		date: "2026-10-31",
		title: "CRA link goes to the sign-in page",
		items: ['The CRA link on contribution room now opens the CRA sign-in services page and is labelled just "CRA".'],
	},
	{
		id: "2026-10-clearer-pickers",
		date: "2026-10-30",
		title: "Clearer pickers and a tidier subscription list",
		items: [
			"Pickers like the net worth range and the theme switch now show the chosen option as a solid pill, and highlight the one you point at.",
			"Subscriptions no longer show an estimated monthly cost on each row. The Subscriptions total still shows what they cost a month.",
		],
	},
	{
		id: "2026-10-clearer-amount-limits",
		date: "2026-10-28",
		title: "Clearer messages when an amount is too high",
		items: [
			"When an amount is more than an account's balance, the message now says so and shows amounts in your currency format.",
		],
	},
	{
		id: "2026-10-weather-behind-text",
		date: "2026-10-28",
		title: "The weather runs behind your numbers",
		items: [
			"The background weather now flows behind headings, totals, budget bars and charts, instead of stopping around them. It fades softly under words so they stay easy to read.",
		],
	},
	{
		id: "2026-10-account-links",
		date: "2026-10-27",
		title: "Accounts, bills and transactions now connect",
		items: [
			"Choose the account each bill or subscription is paid from. Its payments are recorded on that account for you.",
			"Each account lists the bills it pays, and its transfers name the other account.",
			"Jump from an account's activity to the same transaction in Allocations, and back.",
			"Pay bills early: pick how many upcoming bills to cover and they're recorded today.",
			"Moving between months in Allocations shows a placeholder until the new month loads, and the month picker has a new look.",
			"Fixed: editing a payment no longer says it's more than your balance.",
		],
	},
	{
		id: "2026-10-ascii-logo",
		date: "2026-10-24",
		title: "A new Pholio logo",
		items: [
			"Pholio's logo is now a 3D p drawn in text characters. It sways on the sign-in page and in sign-in and payment-reminder emails.",
		],
	},
	{
		id: "2026-10-onboarding",
		date: "2026-10-24",
		title: "A friendlier first sign-in",
		items: ["New accounts start by telling Pholio what to call you, and your time zone is set for you."],
	},
	{
		id: "2026-10-settings",
		date: "2026-10-24",
		title: "A new Settings page and notifications",
		items: [
			"Every setting is on one page and saves as you change it.",
			"Get payment reminders for credit cards, bills and subscriptions in Pholio, by email, or both.",
			"The bell shows your reminders and what's new in Pholio.",
			"Choose a default currency and how numbers and dates are written.",
			"Download all your data in one CSV file, start over with Reset data, or delete your account.",
		],
	},
	{
		id: "2026-10-weather",
		date: "2026-10-23",
		version: "1.20.0",
		title: "Your finances set the weather",
		items: [
			"The background turns sunny, cloudy, windy or rainy with how your month is going.",
			"Prefer it calm? Pick None or Wind under Settings, Appearance.",
		],
	},
	{
		id: "2026-10-sign-in-links",
		date: "2026-10-23",
		version: "1.19.0",
		title: "Easier sign-in links",
		items: [
			"Didn't get the email? Send another link once the short wait is over.",
			"Typed the wrong address? Go back without losing it.",
		],
	},
	{
		id: "2026-10-paper",
		date: "2026-10-22",
		version: "1.18.0",
		title: "A fresh, calmer look",
		items: [
			"Dashboard, Allocations, Accounts and Recurring have a new paper design.",
			"The Dashboard leads with your net worth and what needs attention.",
		],
	},
	{
		id: "2026-10-contribution-room",
		date: "2026-10-21",
		version: "1.17.0",
		title: "Track your TFSA, RRSP, FHSA and RESP room",
		items: [
			"See how much room is left in each plan, shared across all of its accounts.",
			"Get a warning before a deposit goes over your limit.",
		],
	},
];

/** When the user last looked, or when they signed up if they never have. */
function seenSince(seenAt: string | null, signedUpAt: string): string {
	return (seenAt ?? signedUpAt).slice(0, 10);
}

export function isEntryUnread(entry: ChangelogEntry, seenAt: string | null, signedUpAt: string): boolean {
	return entry.date > seenSince(seenAt, signedUpAt);
}

export function hasUnreadChangelog(seenAt: string | null, signedUpAt: string, entries = CHANGELOG): boolean {
	return entries.some((entry) => isEntryUnread(entry, seenAt, signedUpAt));
}
