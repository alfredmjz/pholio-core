"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogDescription,
	DialogFooter,
} from "@/components/ui/dialog";
import { compareAlphabetically } from "@/lib/sort-utils";
import { groups, preview, save, status } from "./actions";
import type { Choice, Review } from "./model";

const field = "type-control w-full min-w-0 rounded-lg border border-field-border bg-field px-3 py-2";
const money = (n: number | string) => "$" + (Number(n) / 100).toFixed(2);

export function HandshakeDialog({ month, close }: { month: string; close: () => void }) {
	const [linked, setLinked] = useState(false);
	useEffect(() => {
		status()
			.then(async (result) => {
				if (!result.data?.enabled) return;
				setLinked(true);
				const response = await groups("");
				if (!response.data?.length) {
					setError(response.error ?? "No Handshake groups found.");
					return;
				}
				const options = response.data.sort((a, b) => compareAlphabetically(a.name, b.name));
				setList(options);
				setGroup(options[0].id);
			})
			.catch(() => setError("Could not load Handshake."));
	}, []);
	const [token, setToken] = useState("");
	const [list, setList] = useState<{ id: string; name: string }[]>([]);
	const [group, setGroup] = useState("");
	const [review, setReview] = useState<Review>();
	const [drafts, setDrafts] = useState<string[]>([]);
	const [creating, setCreating] = useState("");
	const [name, setName] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const scope = { token: token.trim(), group, month };
	const names = [...(review?.names ?? []), ...drafts].sort(compareAlphabetically);
	function change(id: string, patch: Partial<Choice>) {
		if (!review) return;
		if (patch.skip && creating === id) setCreating("");
		const source = review.rows.find((r) => r.id === id)?.category;
		setReview({
			...review,
			rows: review.rows.map((row) => {
				const choice = { ...row.choice };
				if (row.id === id) Object.assign(choice, patch);
				else if (patch.remember && source === row.category) choice.remember = false;
				return { ...row, choice };
			}),
		});
	}
	function choose(id: string, value: string) {
		const row = review?.rows.find((r) => r.id === id);
		change(id, {
			name: value || null,
			create: drafts.includes(value) || !names.includes(value),
			remember:
				!!row?.category &&
				row.preferred === undefined &&
				!row.previous &&
				review?.rows.filter((r) => r.category === row.category).length === 1,
		});
		setCreating("");
		setName("");
	}
	async function submit() {
		setError("");
		setBusy(true);
		try {
			if (review) {
				const result = await save(
					scope,
					review.revision,
					review.rows.map((r) => r.choice)
				);
				if (result.error) return setError(result.error);
				toast.success("Handshake budget updated");
				close();
			} else if (group) {
				const result = await preview(scope);
				if (!result.data) return setError(result.error!);
				setReview(result.data);
			} else {
				const result = await groups(scope.token);
				if (!result.data) return setError(result.error!);
				if (!result.data.length) return setError("No Handshake groups found.");
				setList(result.data.sort((a, b) => compareAlphabetically(a.name, b.name)));
				setGroup(result.data[0].id);
			}
		} catch {
			setError("Connection lost. Review again to check the latest state.");
		} finally {
			setBusy(false);
		}
	}
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !busy) close();
			}}
		>
			<DialogContent className="sm:max-w-xl" showCloseButton={!busy}>
				<DialogHeader>
					<DialogTitle>
						{review ? "Review bills" : linked ? "Handshake categories" : "Import from Handshake"}
					</DialogTitle>
					<DialogDescription>
						{group && list.find((g) => g.id === group)?.name + " · "}
						{month} · Only your share counts. Settlements are excluded and account balances stay the same.
					</DialogDescription>
				</DialogHeader>
				<fieldset disabled={busy} className="type-body-sm min-w-0 space-y-3 [overflow-wrap:anywhere]">
					{!group && linked ? (
						<p>Connected via Settings</p>
					) : !group ? (
						<label className="block">
							Handshake read token
							<Input
								autoComplete="off"
								type="password"
								placeholder="hsk_…"
								value={token}
								onChange={(e) => setToken(e.target.value)}
							/>
							<span className="type-caption text-muted-foreground">
								Used once. For automatic sync, enable Handshake in Settings under Your data.
							</span>
						</label>
					) : !review ? (
						<label>
							Group
							<select className={field} value={group} onChange={(e) => setGroup(e.target.value)}>
								{list.map((g) => (
									<option value={g.id} key={g.id}>
										{g.name}
									</option>
								))}
							</select>
						</label>
					) : (
						<>
							{review.rows.length === 0 ? (
								<p>No shares found this month.</p>
							) : (
								<p className="type-label">
									{review.rows.filter((r) => !r.choice.skip).length} of {review.rows.length} included ·{" "}
									{money(review.rows.reduce((total, r) => total + (r.choice.skip ? 0 : r.amountCents), 0))}
								</p>
							)}
							{review.rows.map((row) => {
								const { choice } = row;
								return (
									<section key={row.id} className="space-y-2 border-t pt-3">
										<div className="flex justify-between gap-3">
											<strong className="min-w-0 break-words">{row.description || "Shared bill"}</strong>
											<span className="type-value">{money(row.amountCents)}</span>
										</div>
										<p className="type-caption text-muted-foreground">
											{row.entryDate} · {row.category ?? "No category"} · {row.reason}
										</p>
										{row.previous &&
											(row.previous.date !== row.entryDate ||
												row.previous.name !== row.description ||
												Number(row.previous.cents) !== row.amountCents) && (
												<p>
													Updates {row.previous.name} · {row.previous.date} · {money(row.previous.cents)}
												</p>
											)}
										{row.possible.length > 0 && <p>Possible duplicate · {row.possible.join(", ")}</p>}
										{!row.previous && (
											<label className="flex items-center gap-2">
												<input
													type="checkbox"
													checked={!choice.skip}
													onChange={(e) => change(row.id, { skip: !e.target.checked })}
												/>
												Include this bill
											</label>
										)}
										{!choice.skip && (
											<>
												<div className="flex gap-2">
													<select
														aria-label={"Category for " + row.description}
														className={field}
														value={choice.name ?? ""}
														onChange={(e) => choose(row.id, e.target.value)}
													>
														<option value="">Uncategorized</option>
														{names.map((n) => (
															<option value={n} key={n}>
																{n}
																{drafts.includes(n) ? " (new)" : ""}
															</option>
														))}
													</select>
													<Button
														variant="outline"
														onClick={() => {
															setCreating(row.id);
															setName("");
														}}
													>
														New category
													</Button>
												</div>
												{creating === row.id && (
													<div className="flex flex-wrap gap-2">
														<Input
															aria-label="Category name"
															maxLength={100}
															value={name}
															onChange={(e) => setName(e.target.value)}
															placeholder="Category name"
														/>
														<Button
															disabled={
																!name.trim() || names.some((n) => n.toLowerCase() === name.trim().toLowerCase())
															}
															onClick={() => {
																setDrafts([...drafts, name.trim()]);
																choose(row.id, name.trim());
															}}
														>
															Use name
														</Button>
														<Button variant="ghost" onClick={() => setCreating("")}>
															Discard
														</Button>
													</div>
												)}
												{row.category && (row.preferred !== choice.name || choice.remember) && (
													<label className="flex items-center gap-2">
														<input
															type="checkbox"
															checked={choice.remember}
															onChange={(e) => change(row.id, { remember: e.target.checked })}
														/>
														{row.preferred === undefined
															? "Remember for " + row.category + " in this group"
															: "Replace saved " +
																row.category +
																" choice (" +
																(row.preferred ?? "Uncategorized") +
																")"}
													</label>
												)}
											</>
										)}
									</section>
								);
							})}
							{review.removed.length > 0 && (
								<section className="border-t pt-3">
									<strong>Remove missing bills</strong>
									{review.removed.map((r) => (
										<p key={r.id}>
											{r.date} · {r.name} · {money(r.cents)}
										</p>
									))}
								</section>
							)}
						</>
					)}
				</fieldset>
				<DialogFooter className="sm:flex-wrap">
					{error && (
						<p className="type-body-sm w-full text-error" role="alert">
							{error}
						</p>
					)}
					<Button disabled={busy} variant="ghost" onClick={close}>
						Cancel
					</Button>
					{review && (
						<Button
							disabled={busy}
							variant="outline"
							onClick={() => {
								setReview(undefined);
								setDrafts([]);
								setCreating("");
								setError("");
							}}
						>
							Back
						</Button>
					)}
					<Button disabled={busy || (!token.trim() && !group) || !!creating} onClick={submit}>
						{busy
							? "Working…"
							: review
								? linked
									? "Save categories"
									: "Confirm import"
								: group
									? "Review bills"
									: "Connect"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
