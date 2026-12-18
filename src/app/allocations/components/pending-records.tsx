"use client";
import { useRef, useState } from "react";
import { CircleHelp } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatShortDate, parseLocalDate } from "@/lib/date-utils";
import { formatMoney } from "@/lib/format";
import type { PendingBill } from "../handshake/sync";
import type { LedgerQuery } from "./ledger-query";

function PendingHelp() {
	const [open, setOpen] = useState(false);
	const wasOpen = useRef(false);
	return (
		<Tooltip open={open} onOpenChange={setOpen} delayDuration={200}>
			<TooltipTrigger asChild>
				<button
					type="button"
					aria-label="What does pending mean?"
					className="inline-flex size-11 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
					// Radix can dismiss on pointer down or open on focus before click.
					onPointerDown={() => {
						wasOpen.current = open;
					}}
					onClick={(event) => {
						event.preventDefault();
						setOpen(event.detail === 0 ? !open : !wasOpen.current);
					}}
				>
					<CircleHelp aria-hidden className="size-4" />
				</button>
			</TooltipTrigger>
			<TooltipContent className="max-w-64" collisionPadding={12}>
				A pending record counts toward spending only after settlement. Pholio then uses the original bill date.
			</TooltipContent>
		</Tooltip>
	);
}

export function filterPending(records: PendingBill[], query: LedgerQuery) {
	if (query.categoryFilter !== "all" || (query.typeFilter && query.typeFilter !== "one_time")) return [];
	const needle = query.searchQuery.toLowerCase();
	return records
		.filter((b) => {
			const amount = b.amountCents / 100;
			return (
				`Handshake ${b.groupName} ${b.description || "Shared bill"}`.toLowerCase().includes(needle) &&
				!(amount < parseFloat(query.minAmount) || amount > parseFloat(query.maxAmount))
			);
		})
		.sort((a, b) => {
			for (const { field, direction } of query.sorts) {
				const delta =
					field === "date"
						? a.entryDate.localeCompare(b.entryDate)
						: field === "name"
							? a.description.localeCompare(b.description)
							: field === "amount"
								? a.amountCents - b.amountCents
								: 0;
				if (delta) return direction === "asc" ? delta : -delta;
			}
			return b.entryDate.localeCompare(a.entryDate);
		});
}

export function PendingRecords({ records }: { records: PendingBill[] }) {
	return (
		<section aria-labelledby="pending-records" className="mt-4 border-b border-border">
			<div className="flex items-center">
				<h3 id="pending-records" className="type-label">
					Pending
				</h3>
				<PendingHelp />
			</div>
			<ul className="divide-y divide-border/50">
				{records.map((b) => {
					const date = formatShortDate(parseLocalDate(b.entryDate));
					return (
						<li key={b.id} className="flex items-center gap-3 px-1 pb-3 pt-2 md:gap-0 md:px-0">
							<time
								dateTime={b.entryDate}
								className="type-body-sm hidden w-[92px] shrink-0 px-3 text-muted-foreground md:block"
							>
								{date}
							</time>
							<span aria-hidden className="size-2.5 shrink-0 rounded-full border border-muted-foreground md:hidden" />
							<div className="min-w-0 flex-1 break-words md:px-3">
								<p className="type-body-sm font-medium text-primary">{b.description || "Shared bill"}</p>
								<p className="type-body-xs text-muted-foreground">
									<span className="md:hidden">{date} · </span>Handshake · {b.groupName}
								</p>
							</div>
							<span className="type-value shrink-0 tabular-nums text-muted-foreground md:px-3">
								{formatMoney(b.amountCents / 100, { showCents: true })}
							</span>
						</li>
					);
				})}
			</ul>
		</section>
	);
}
