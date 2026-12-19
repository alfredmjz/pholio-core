"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { devicePush, enablePush } from "../push-actions";
import { SettingRow } from "./settings-section";

const blocked = "Notifications are blocked. Allow them in your browser settings and reload.";
export function PushSetting({
	pushKey,
	enabled,
	onChange,
}: {
	pushKey?: string;
	enabled: boolean;
	onChange: (enabled: boolean) => void;
}) {
	const [busy, setBusy] = useState(false);
	const [manager, setManager] = useState<PushManager>();
	const [note, setNote] = useState("Checking this browser…");
	useEffect(() => {
		let active = true;
		async function check() {
			if (!pushKey) return;
			if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
				setNote("Use a supported browser. On iPhone or iPad, add Pholio to your Home Screen and open it there.");
				return;
			}
			if (Notification.permission === "denied") {
				setNote(blocked);
				return;
			}
			await navigator.serviceWorker.register("/reminders-sw.js");
			const { pushManager } = await navigator.serviceWorker.ready;
			const subscription = await pushManager.getSubscription();
			const result = subscription && (await devicePush("status", subscription.endpoint));
			if (result && !result.ok) throw Error();
			if (!active) return;
			onChange(!!result?.data);
			setManager(pushManager);
			setNote("Get alerts even when Pholio is closed. Amounts and account names stay hidden.");
		}
		check().catch(() => {
			if (active) setNote("Couldn't check notifications. Reload to try again.");
		});
		return () => {
			active = false;
		};
	}, [pushKey, onChange]);

	async function change(action: "enable" | "disable" | "test") {
		if (!manager || !pushKey) return;
		setBusy(true);
		try {
			if (action === "enable") {
				if ((await Notification.requestPermission()) !== "granted") {
					if (Notification.permission === "denied") {
						setNote(blocked);
						setManager(undefined);
					}
					throw Error("Allow notifications to turn on push.");
				}
				const old = await manager.getSubscription();
				if (old) await old.unsubscribe();
				const sub = await manager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKey });
				const { keys } = sub.toJSON();
				const result = await enablePush({
					endpoint: sub.endpoint,
					keys: { auth: keys?.auth ?? "", p256dh: keys?.p256dh ?? "" },
				});
				if (!result.ok) {
					await sub.unsubscribe();
					throw Error(result.error.message);
				}
				onChange(true);
				toast.success("Push notifications turned on");
			} else {
				const sub = await manager.getSubscription();
				if (!sub) {
					onChange(false);
					throw Error("Turn on push again for this browser.");
				}
				const result = await devicePush(action, sub.endpoint);
				if (!result.ok) throw Error(result.error.message);
				onChange(result.data);
				if (!result.data) await sub.unsubscribe();
				if (action === "test" && !result.data) throw Error("Subscription expired. Turn on push again.");
				toast.success(action === "test" ? "Test notification sent" : "Push notifications turned off");
			}
		} catch (error) {
			toast.error("Couldn't update push notifications", {
				description: error instanceof Error ? error.message : "Try again.",
			});
		} finally {
			setBusy(false);
		}
	}
	if (!pushKey) return <SettingRow label="Push notifications" description="Push is unavailable in this environment." />;
	return (
		<>
			<SettingRow label="Push on this device" htmlFor="notifyPush" description={note}>
				<Switch
					id="notifyPush"
					checked={enabled}
					disabled={!manager || busy}
					onCheckedChange={(next) => void change(next ? "enable" : "disable")}
				/>
			</SettingRow>
			{enabled && (
				<SettingRow label="Test push" description="Sends a notification to this browser.">
					<Button variant="outline" disabled={busy} onClick={() => void change("test")}>
						Send a test notification
					</Button>
				</SettingRow>
			)}
		</>
	);
}
