"use client";

import { useRef, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { CircleHelp, Loader2 } from "lucide-react";
import { AllocationsHeader } from "./AllocationsHeader";
import { BudgetPlanCard } from "./budget-plan-card";
import { formatMoney } from "@/lib/format";
import { CategoryList } from "./category-list";
import { TransactionLedger } from "./TransactionLedger";
import { AddCategoryDialog } from "./AddCategoryDialog";
import { ImportTemplateDialog } from "./ImportTemplateDialog";
import { ExportDialog } from "./ExportDialog";
import { SurfacePage } from "@/components/layout/surface-page";
import { AllocationsContentSkeleton } from "./allocations-loading-skeleton";

import type {
	MonthYear,
	AllocationSummary,
	AllocationCategory,
	Transaction,
	IncomeVerificationResult,
} from "@/app/allocations/types";
import type { AccountWithType, RegisteredPlan } from "@/app/accounts/types";
import type { AllocationContributions } from "@/lib/types/contribution";
import type { TransactionType } from "./TransactionTypeIcon";

interface AllocationsDashboardViewProps {
	// Status
	isRefetching: boolean;
	/** A new month's data is on its way; the page below the header shows a skeleton until it lands. */
	isChangingMonth?: boolean;

	// Data
	currentMonth: MonthYear;
	/** YYYY-MM-DD in the user's timezone. */
	today: string;
	summary: AllocationSummary;
	categories: AllocationCategory[];
	pending?: import("../handshake/sync").PendingBill[];
	transactions: Transaction[];
	accounts: AccountWithType[];
	contributions: AllocationContributions;
	onContributionsChanged: () => void;

	// State
	typeFilter: TransactionType | null;

	// Handlers
	onMonthChange: (month: MonthYear) => void;
	onExport: () => void;
	onTransactionSuccess: () => void;
	onSetTypeFilter: (type: TransactionType | null) => void;

	// Dialog Handlers & State
	addCategoryDialogOpen: boolean;
	setAddCategoryDialogOpen: (open: boolean) => void;
	handleAddCategorySubmit: (
		name: string,
		budgetCap: number,
		color?: string,
		contributionPlan?: RegisteredPlan | null
	) => Promise<void>;

	templateDialogOpen: boolean;
	setTemplateDialogOpen: (open: boolean) => void;
	monthName: string;
	previousMonthData: { name: string; year: number; categoryCount: number; totalBudget: number } | null;
	incomeVerification: IncomeVerificationResult;
	onImportPrevious: (income: number) => Promise<void>;
	onUseTemplate: (id: string, income: number) => Promise<void>;
	onStartFresh: (income: number) => Promise<void>;
	templates: Array<{
		id: string;
		name: string;
		description?: string;
		categoryCount: number;
		totalBudget: number;
	}>;

	exportDialogOpen: boolean;
	setExportDialogOpen: (open: boolean) => void;

	setSaveTemplateDialogOpen: (open: boolean) => void;
}

function PendingHelp() {
	const [open, setOpen] = useState(false);
	const wasOpen = useRef(false);
	return (
		<Tooltip open={open} onOpenChange={setOpen} delayDuration={200}>
			<TooltipTrigger asChild>
				<button
					type="button"
					aria-label="What does pending mean?"
					className="inline-flex size-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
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

export function AllocationsDashboardView({
	pending = [],
	isRefetching,
	isChangingMonth = false,
	currentMonth,
	today,
	summary,
	categories,
	transactions,
	accounts,
	contributions,
	onContributionsChanged,
	typeFilter,
	onMonthChange,
	onExport,
	onTransactionSuccess,
	onSetTypeFilter,
	addCategoryDialogOpen,
	setAddCategoryDialogOpen,
	handleAddCategorySubmit,
	templateDialogOpen,
	setTemplateDialogOpen,
	monthName,
	previousMonthData,
	incomeVerification,
	onImportPrevious,
	onUseTemplate,
	onStartFresh,
	templates,
	exportDialogOpen,
	setExportDialogOpen,
	setSaveTemplateDialogOpen,
}: AllocationsDashboardViewProps) {
	const usedColors = categories.map((c) => c.color).filter(Boolean) as string[];
	const usedNames = categories.map((c) => c.name);

	return (
		<SurfacePage className="gap-8 md:gap-10">
			{isRefetching && (
				<div className="fixed bottom-24 right-4 z-40 lg:bottom-6">
					<Badge variant="secondary" className="gap-1.5 rounded-full px-3 py-1 shadow-raised">
						<Loader2 className="h-3 w-3 animate-spin" />
						Syncing
					</Badge>
				</div>
			)}

			<AllocationsHeader
				currentMonth={currentMonth}
				onMonthChange={onMonthChange}
				onExport={onExport}
				categories={categories}
				accounts={accounts}
				onTransactionSuccess={onTransactionSuccess}
				onSaveTemplate={() => setSaveTemplateDialogOpen(true)}
				onImportTemplate={() => setTemplateDialogOpen(true)}
			/>

			{isChangingMonth ? (
				<AllocationsContentSkeleton />
			) : (
				<>
					<BudgetPlanCard
						expectedIncome={summary.allocation.expected_income}
						categories={categories}
						contributions={contributions}
						incomeVerification={incomeVerification}
						allocationId={summary.allocation.id}
					/>

					<CategoryList
						categories={categories}
						onAddCategory={() => setAddCategoryDialogOpen(true)}
						usedColors={usedColors}
						usedNames={usedNames}
						contributions={contributions}
						year={currentMonth.year}
						month={currentMonth.month}
						monthName={monthName}
						today={today}
						onContributionPlanChanged={onContributionsChanged}
					/>

					{pending.length > 0 && (
						<section aria-label="Pending Handshake bills" className="rounded-2xl border border-border bg-card p-5">
							<div className="flex items-center">
								<h2 className="type-h4">Pending Handshake bills</h2>
								<PendingHelp />
							</div>
							<ul className="mt-3 divide-y divide-border">
								{pending.map((b) => (
									<li key={b.id} className="flex items-center justify-between gap-3 py-3">
										<div className="min-w-0 break-words">
											<p className="type-body">{b.description || "Shared bill"}</p>
											<p className="type-caption text-muted-foreground">
												{b.groupName} · {b.entryDate}
											</p>
										</div>
										<div className="text-right">
											<p className="type-value">{formatMoney(b.amountCents / 100, { showCents: true })}</p>
											<Badge variant="secondary">Pending</Badge>
										</div>
									</li>
								))}
							</ul>
						</section>
					)}
					<TransactionLedger
						transactions={transactions}
						categories={categories}
						accounts={accounts}
						externalTypeFilter={typeFilter}
						onClearExternalFilter={() => onSetTypeFilter(null)}
						onTransactionSuccess={onTransactionSuccess}
						currentMonth={currentMonth}
					/>
				</>
			)}

			<AddCategoryDialog
				open={addCategoryDialogOpen}
				onOpenChange={setAddCategoryDialogOpen}
				onSubmit={handleAddCategorySubmit}
				unallocatedFunds={summary.summary.unallocated_funds}
				usedColors={usedColors}
				usedNames={usedNames}
				contributionPools={contributions.pools}
				linkedPlans={Object.values(contributions.categoryPlans)}
				year={currentMonth.year}
			/>

			<ImportTemplateDialog
				open={templateDialogOpen}
				onOpenChange={setTemplateDialogOpen}
				monthName={monthName}
				year={currentMonth.year}
				previousMonth={previousMonthData || undefined}
				templates={templates}
				onImportPrevious={onImportPrevious}
				onUseTemplate={onUseTemplate}
				onStartFresh={onStartFresh}
			/>

			<ExportDialog
				open={exportDialogOpen}
				onOpenChange={setExportDialogOpen}
				currentYear={currentMonth.year}
				currentMonth={currentMonth.month}
			/>
		</SurfacePage>
	);
}
