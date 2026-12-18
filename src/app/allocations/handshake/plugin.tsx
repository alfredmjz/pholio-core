"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SettingRow } from "@/app/settings/components/settings-section";
import { configure, status, tick } from "./actions";

export function HandshakePlugin() {
	const [enabled, setEnabled] = useState<boolean>();
	const [token, setToken] = useState("");
	const [error, setError] = useState("");
	const [busy, start] = useTransition();
	const router = useRouter();
	useEffect(() => {
		status()
			.then((r) => {
				setEnabled(!!r.data?.enabled);
				if (r.data?.failed) setError("Last sync failed. Check your token. Your saved bills are unchanged.");
			})
			.catch(() => setError("Could not check Handshake."));
	}, []);
	function submit() {
		start(async () => {
			try {
				const result = await configure(enabled ? null : token.trim());
				if (result.error) {
					setError(result.error);
					return;
				}
				setEnabled(!enabled);
				setToken("");
				setError("");
				window.dispatchEvent(new Event("handshake-change"));
				router.refresh();
			} catch {
				setError("Could not update Handshake. Try again.");
			}
		});
	}
	return (
		<SettingRow
			stacked
			label="Handshake"
			description="Sync all groups and months. Unsettled shares appear as Pending until covered. Edits and deletions follow Handshake. Disabling sync keeps posted expenses."
		>
			<div className="flex flex-wrap items-center gap-2">
				{enabled ? (
					<p className="type-body-sm">Automatic sync is on</p>
				) : (
					<Input
						className="max-w-sm"
						type="password"
						autoComplete="off"
						aria-label="Handshake read token"
						placeholder="Handshake read token"
						value={token}
						onChange={(e) => setToken(e.target.value)}
					/>
				)}
				<Button disabled={busy || enabled === undefined || (!enabled && !token.trim())} onClick={submit}>
					{enabled ? "Disable Handshake" : "Enable Handshake"}
				</Button>
			</div>
			{error && (
				<p role="alert" className="type-body-sm text-error">
					{error}
				</p>
			)}
		</SettingRow>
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
