import templateLines from "@/lib/neon/email-template.json";
import type { OutgoingEmail } from "@/lib/email";

function escapeHtml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

export function signInEmail(to: string, url: URL): OutgoingEmail {
	const template = templateLines.join("\n");
	const html = template
		.replace(/href="{{ if eq \.RedirectTo [^"]+"/, () => 'href="' + escapeHtml(url.href) + '"')
		.replaceAll("{{ .SiteURL }}", "https://pholio.ca")
		.replaceAll("60 minutes", "15 minutes")
		.replaceAll("{{ .Email }}", () => escapeHtml(to));
	return {
		to,
		subject: "Your Pholio sign-in link",
		text: "Sign in to Pholio using this one-time link within 15 minutes: " + url.href,
		html,
	};
}
