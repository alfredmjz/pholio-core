"use client";
import { useEffect, useState, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { Handshake, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SettingsSection } from "@/app/settings/components/settings-section";
import { cancelPairing, configure, startPairing, status, tick } from "./actions";

export function PluginsSection({ email, origin, sample }: { email: string; origin: string | null; sample: boolean }) {
	const [enabled, setEnabled] = useState<boolean>();
	const [name, setName] = useState("");
	const [code, setCode] = useState("");
	const [error, setError] = useState("");
	const [busy, start] = useTransition();
	const [state, setState] = useState("");
	const [ticket, setTicket] = useState("");
	const popup = useRef<Window | null>(null);
	const router = useRouter();
	useEffect(() => {
		if (sample) return;
		status()
			.then((r) => {
				if (r.error) return setError(r.error);
				setEnabled(!!r.data?.enabled);
				setName(r.data?.name ?? "");
				if (r.data?.failed) setError("Last sync failed. If access was revoked, disable and reconnect.");
			})
			.catch(() => setError("Could not check Handshake."));
	}, [sample]);
	useEffect(() => {
		if (!state || !origin || ticket) return;
		let active = true,
			received = false;
		const receive = async (e: MessageEvent) => {
			if (e.origin !== origin || !popup.current || e.source !== popup.current || e.data?.state !== state) return;
			if (e.data.type === "handshake-cancel") {
				reset();
				return;
			}
			if (e.data.type === "handshake-ready") popup.current.postMessage({ type: "pholio-ready", state }, origin);
			if (e.data.type !== "handshake-approved" || received) return;
			received = true;
			try {
				const result = await startPairing(e.data.token, e.data.owner, state);
				if (!active) return;
				if (!result.data) return setError(result.error ?? "Could not verify Handshake.");
				setTicket(result.data.ticket);
				setName(result.data.name);
			} catch {
				if (active) setError("Could not verify Handshake. Cancel and try again.");
			}
		};
		window.addEventListener("message", receive);
		return () => {
			active = false;
			window.removeEventListener("message", receive);
		};
	}, [state, origin, ticket]);
	function connect() {
		const nonce = crypto.randomUUID();
		popup.current = window.open(origin + "/settings#pholio=" + nonce, "_blank", "popup,width=520,height=790");
		if (!popup.current) return setError("Allow pop-ups for Pholio to open Handshake.");
		setError("");
		setState(nonce);
	}
	function reset() {
		popup.current?.close();
		popup.current = null;
		setState("");
		setCode("");
		setTicket("");
		setError("");
	}
	function submit() {
		start(async () => {
			try {
				const result = await configure(enabled ? null : { ticket, code });
				if (result.error) return setError(result.error);
				setEnabled(!enabled);
				reset();
				router.refresh();
			} catch {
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
					<Switch
						aria-label="Handshake"
						checked={enabled === true}
						disabled={sample || busy || !!state || enabled === undefined || (!enabled && !origin)}
						onCheckedChange={(checked) => (checked ? connect() : submit())}
					/>
				</div>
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
				{error && (
					<p role="alert" className="type-body-sm text-error">
						{error}
					</p>
				)}
				{state && (
					<div className="flex flex-wrap gap-2">
						{ticket && (
							<Button disabled={busy || code.length !== 6} onClick={submit}>
								Verify and enable
							</Button>
						)}
						{state && (
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => {
									if (ticket) void cancelPairing(ticket);
									reset();
								}}
							>
								Cancel
							</Button>
						)}
					</div>
				)}
			</div>
		</SettingsSection>
	);
}

export function HandshakeRefresh() {
	const router = useRouter();
	useEffect(() => {
		let busy = false,
			active = true,
			enabled = true;
		const refresh = async () => {
			if (!enabled || busy || document.hidden) return;
			busy = true;
			try {
				const result = await tick();
				if (result.data) {
					enabled = result.data.enabled;
					if (active && result.data.changed) router.refresh();
				}
			} catch {
				/* Retry when the app is visible again. */
			} finally {
				busy = false;
			}
		};
		const reset = () => {
			enabled = true;
			void refresh();
		};
		void refresh();
		const timer = setInterval(refresh, 60000);
		document.addEventListener("visibilitychange", reset);
		window.addEventListener("handshake-change", reset);
		return () => {
			active = false;
			clearInterval(timer);
			document.removeEventListener("visibilitychange", reset);
			window.removeEventListener("handshake-change", reset);
		};
	}, [router]);
	return null;
}
