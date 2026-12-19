self.addEventListener("push", (event) => {
	const { id, test } = event.data?.json() ?? {};
	event.waitUntil(
		self.registration.showNotification("Pholio", {
			body: test ? "Push notifications are working." : "You have payment reminders. Open Pholio to review them.",
			icon: "/pholio-icon.png",
			tag: id,
			data: { test },
		})
	);
});
self.addEventListener("notificationclick", (event) => {
	event.notification.close();
	event.waitUntil(self.clients.openWindow(event.notification.data?.test ? "/settings#notifications" : "/dashboard"));
});
