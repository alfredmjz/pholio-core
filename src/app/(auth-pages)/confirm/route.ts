import { type NextRequest } from "next/server";
import { cookies } from "next/headers";

import { createClient } from "@/lib/supabase/server";
import { DEMO_COOKIE } from "@/lib/demo-mode";
import { DEMO_SESSION_COOKIE } from "@/lib/demo-session";
import { redirect } from "next/navigation";
import { Logger } from "@/lib/logger";
import { clearMagicLinkSends } from "@/lib/magic-link-limit.server";
import { needsOnboarding, onboardingPath, safeNextPath } from "@/lib/onboarding";

export async function GET(request: NextRequest) {
	const { searchParams } = new URL(request.url);
	const token_hash = searchParams.get("token_hash");
	const type = searchParams.get("type");
	const next = safeNextPath(searchParams.get("next"));

	const login = await createClient();
	const verified = token_hash && type === "email" && !(await login.auth.verifyOtp({ token_hash })).error;
	const supabase = await createClient();
	if (verified) {
		// Signing in always ends the demo session.
		const cookieStore = await cookies();
		cookieStore.delete(DEMO_SESSION_COOKIE);
		cookieStore.delete(DEMO_COOKIE);

		// Someone without a name (a new account) sets it up before going on.
		let finalNext = next;
		try {
			const {
				data: { user },
			} = await supabase.auth.getUser();

			if (user) {
				const { data: profile } = await supabase.from("users").select("full_name").eq("id", user.id).single();
				if (needsOnboarding(profile)) finalNext = onboardingPath(next);

				// Links already sent stop counting, so signing out and back in starts a fresh limit.
				if (user.email) {
					await clearMagicLinkSends(user.email).catch((clearError) =>
						Logger.warn("Clearing magic link sends failed during confirm", { error: clearError })
					);
				}
			}
		} catch (onboardingError) {
			Logger.warn("Onboarding check failed during confirm", { error: onboardingError });
		}

		redirect(finalNext);
	}

	// A link opened twice fails the second time, but the first open already signed
	// this browser in, so carry on into the app.
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (user) redirect(next);

	redirect("/error?reason=link");
}
