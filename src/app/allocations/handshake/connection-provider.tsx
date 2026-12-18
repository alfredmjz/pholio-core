"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { retrySync, status, tick } from "./actions";

type Connection = { enabled: boolean; failed: boolean; due?: boolean };
type Mode = "check" | "poll" | "retry";
type Value = {
	connection?: Connection;
	problem: string;
	refresh: (mode: Mode) => Promise<void>;
	configured: (enabled: boolean) => void;
};
const Context = createContext<Value | null>(null);
export function useConnection() {
	const value = useContext(Context);
	if (!value) throw Error("Missing Handshake provider");
	return value;
}

export function ConnectionProvider({
	initial,
	children,
}: {
	initial: Awaited<ReturnType<typeof status>> | null;
	children: ReactNode;
}) {
	const router = useRouter();
	const [connection, setConnection] = useState<Connection | undefined>(initial?.data);
	const [problem, setProblem] = useState(initial?.error ?? "");
	// A late poll must never override a disconnect, a manual retry or a new account.
	const revision = useRef(0);
	const running = useRef(false);
	function configured(enabled: boolean) {
		revision.current++;
		running.current = false;
		setProblem("");
		setConnection({ enabled, failed: false });
	}
	const refresh = useCallback(
		async (mode: Mode) => {
			if (mode === "poll" && (running.current || document.hidden)) return;
			const request = ++revision.current;
			running.current = true;
			try {
				const result = await (mode === "check" ? status() : mode === "retry" ? retrySync() : tick());
				if (request !== revision.current) return;
				if (!result.data) throw Error();
				const next = result.data;
				setProblem("");
				setConnection(next);
				if ("changed" in next && next.changed) router.refresh();
			} catch {
				if (request !== revision.current) return;
				if (mode === "check") setProblem("Could not check the Handshake connection.");
				else setConnection((current) => (current?.enabled ? { enabled: true, failed: true } : current));
			} finally {
				if (request === revision.current) running.current = false;
			}
		},
		[router]
	);

	useEffect(
		() => () => {
			revision.current++;
		},
		[]
	);
	useEffect(() => {
		if (!connection?.enabled) return;
		const poll = () => void refresh("poll");
		const timer = setInterval(poll, 60000);
		document.addEventListener("visibilitychange", poll);
		// Defer the initial poll so a Strict Mode remount can cancel it.
		const first = connection.due ? setTimeout(poll, 0) : undefined;
		return () => {
			clearTimeout(first);
			clearInterval(timer);
			document.removeEventListener("visibilitychange", poll);
		};
	}, [connection?.enabled, connection?.due, refresh]);
	return <Context.Provider value={{ connection, problem, configured, refresh }}>{children}</Context.Provider>;
}
