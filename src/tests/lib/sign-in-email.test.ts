import { readFileSync } from "node:fs";
import lines from "@/lib/neon/email-template.json";
import { expect, test } from "bun:test";
import { signInEmail } from "@/lib/neon/sign-in-email";

test("branded email preserves the single-use link, both icons and the current expiry", () => {
	const url = new URL("http://127.0.0.1:3000/confirm?token_hash=fixture&type=email&next=%2Fdashboard");
	const message = signInEmail("a&b@pholio.test", url);
	expect(message.subject).toBe("Your Pholio sign-in link");
	expect(message.html).toContain('href="' + url.href.replaceAll("&", "&amp;") + '"');
	expect(message.html).toContain("a&amp;b@pholio.test");
	expect(message.html).toContain("15 minutes");
	expect(message.html).not.toContain("60 minutes");
	expect(message.html).not.toContain("{{");
	expect(message.html).toContain('src="https://pholio.ca/pholio-icon.png"');
	expect(message.html).toContain('src="https://pholio.ca/pholio-icon.gif"');
	expect(message.html).not.toContain("cid:");
	expect(message).not.toHaveProperty("attachments");
	expect(message.html).toContain('bgcolor="#f0e7d6"');
	expect(message.html).toContain('bgcolor="#fbf6e9"');
});

test("the bundled template matches the original", () => {
	expect(lines).toEqual(readFileSync("../supabase/templates/magic_link.html", "utf8").split(/\r?\n/));
});
