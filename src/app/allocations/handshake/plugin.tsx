"use client";
import { useEffect, useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { Handshake, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SettingsSection } from "@/app/settings/components/settings-section";
import { cancelPairing, configure, startPairing } from "./actions";
import { useConnection } from "./connection-provider";

export function PluginsSection({ email, origin, sample }: { email: string; origin: string | null; sample: boolean }) {
	const { connection, problem, configured, refresh } = useConnection();
	const enabled = connection?.enabled;
	const failed = connection?.failed;
	const [name, setName] = useState("");
	const [code, setCode] = useState("");
	const [error, setError] = useState("");
	const [busy, start] = useTransition();
	const [state, setState] = useState("");
	const [restart, setRestart] = useState(false);
	const [ticket, setTicket] = useState("");
	const popup = useRef<Window | null>(null);
	const router = useRouter();
	function retry() {
		setError("");
		start(() => refresh(enabled === undefined ? "check" : "retry"));
	}
	useEffect(() => {
		if (!state || !origin || ticket || restart) return;
		let active = true,
			received = false;
		const receive = async (e: MessageEvent) => {
			if (!active || e.origin !== origin || !popup.current || e.source !== popup.current || e.data?.state !== state)
				return;
			if (e.data.type === "handshake-cancel") {
				reset();
				return;
			}
			if (e.data.type === "handshake-ready")
				popup.current.postMessage({ type: "pholio-ready", state, confirmsInput: true }, origin);
			if (e.data.type !== "handshake-approved" || received) return;
			received = true;
			try {
				const result = await startPairing(e.data.token, e.data.owner, state);
				if (!active) return;
				if (!result.data) return startOver(result.error ?? "Could not verify Handshake.");
				setTicket(result.data.ticket);
				setName(result.data.name);
			} catch {
				if (active) startOver("Could not verify Handshake. Start again.");
			}
		};
		window.addEventListener("message", receive);
		return () => {
			active = false;
			window.removeEventListener("message", receive);
		};
	}, [state, origin, ticket, restart]);
	useEffect(() => {
		if (ticket && state && origin) popup.current?.postMessage({ type: "pholio-input-ready", state }, origin);
	}, [ticket, state, origin]);
	function startOver(message: string) {
		reset();
		setRestart(true);
		setError(message);
	}
	function connect() {
		const nonce = crypto.randomUUID();
		popup.current = window.open(origin + "/settings#pholio=" + nonce, "_blank", "popup,width=520,height=790");
		if (!popup.current) return setError("Allow pop-ups for Pholio to open Handshake.");
		setError("");
		setRestart(false);
		setState(nonce);
	}
	function reset() {
		popup.current?.close();
		popup.current = null;
		setRestart(false);
		setState("");
		setCode("");
		setTicket("");
		setError("");
	}
	function submit() {
		start(async () => {
			try {
				const result = await configure(enabled === false ? { ticket, code } : null);
				if (result.error) {
					if (ticket && result.recovery !== "correct") return startOver(result.error);
					if (ticket) setCode("");
					return setError(result.error);
				}
				configured(enabled === false);
				reset();
				router.refresh();
			} catch {
				if (ticket) {
					reset();
					await refresh("check");
					return;
				}
				setError("Could not update Handshake. Try again.");
			}
		});
	}
	return (
		<SettingsSection id="plugins" title="Plugins">
			<div className="flex flex-col gap-4">
				<div className="flex items-center gap-3">
					<div className="rounded-xl bg-secondary p-3">
						<Handshake aria-hidden className="size-5" />
					</div>
					<div className="min-w-0 flex-1">
						<h3 className="type-h4">Handshake</h3>
						<p className="type-body-sm text-muted-foreground">Sync bills paid</p>
					</div>
					{!sample && !origin ? (
						<span className="type-body-sm text-muted-foreground">Unavailable</span>
					) : !sample && enabled === undefined ? (
						<span className="type-body-sm text-muted-foreground" role="status">
							{problem || error ? "Status unknown" : "Checking…"}
						</span>
					) : (
						<Switch
							aria-label="Handshake"
							checked={enabled === true}
							disabled={sample || busy || !!state || (!enabled && !origin)}
							onCheckedChange={(checked) => (checked ? connect() : submit())}
						/>
					)}
				</div>
				{sample ? (
					<p className="type-body-sm text-muted-foreground">Sign in outside the demo to use Handshake.</p>
				) : (
					!origin && <p className="type-body-sm text-muted-foreground">Handshake isn’t set up on this server.</p>
				)}
				{failed && !error && (
					<p role="alert" className="type-body-sm text-error">
						Last sync failed. Retry or turn off Handshake.
					</p>
				)}
				{ticket && (
					<div className="space-y-3 rounded-xl border border-border bg-background p-4">
						<div className="flex items-center gap-2 type-label">
							<ShieldCheck className="size-4" />
							Verify your accounts
						</div>
						<dl className="type-body-sm grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 break-words">
							<dt className="text-muted-foreground">Pholio</dt>
							<dd className="min-w-0">{email}</dd>
							<dt className="text-muted-foreground">Handshake</dt>
							<dd className="min-w-0">{name}</dd>
						</dl>
						<label className="type-body-sm block" htmlFor="pairing-code">
							Enter the six-digit code shown in Handshake.
						</label>
						<Input
							id="pairing-code"
							className="max-w-52 tracking-widest"
							inputMode="numeric"
							autoComplete="one-time-code"
							placeholder="000000"
							value={code}
							onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
						/>
						<p className="type-caption text-muted-foreground">
							The code expires in 10 minutes. Only continue if both accounts are yours.
						</p>
					</div>
				)}
				{(error || problem) && (
					<p role="alert" className="type-body-sm text-error">
						{error || problem}
					</p>
				)}
				{restart && (
					<div className="flex gap-2">
						<Button onClick={connect}>Start again</Button>
						<Button variant="outline" onClick={reset}>
							Cancel
						</Button>
					</div>
				)}
				{((enabled === undefined && (error || problem)) || failed) && (
					<div className="flex flex-wrap gap-2">
						<Button variant="outline" disabled={busy} onClick={retry}>
							{enabled === undefined ? "Retry" : "Retry sync"}
						</Button>
						{enabled === undefined && (
							<Button variant="outline" disabled={busy} onClick={submit}>
								Disable Handshake
							</Button>
						)}
					</div>
				)}
				{state && (
					<div className="flex flex-wrap gap-2">
						{ticket && (
							<Button disabled={busy || code.length !== 6} onClick={submit}>
								Verify and enable
							</Button>
						)}
						<Button
							variant="outline"
							disabled={busy}
							onClick={() => {
								if (ticket) void cancelPairing(ticket).catch(() => {});
								reset();
							}}
						>
							Cancel
						</Button>
					</div>
				)}
			</div>
		</SettingsSection>
	);
}
