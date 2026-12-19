// QStash evaluates these expressions in UTC. Stable IDs make setup safe to repeat.
export const schedules = {
	reminders: { scheduleId: "pholio-reminders", path: "/api/cron/reminders/schedule", cron: "*/5 * * * *" },
	handshake: { scheduleId: "pholio-handshake", path: "/api/cron/handshake", cron: "15 8 * * *" },
	interest: { scheduleId: "pholio-process-interest", path: "/api/cron/process-interest", cron: "0 0 1 * *" },
	charges: { scheduleId: "pholio-post-account-charges", path: "/api/cron/post-account-charges", cron: "0 9 * * *" },
} as const;
