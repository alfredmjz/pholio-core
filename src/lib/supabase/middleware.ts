import { NextResponse, type NextRequest } from "next/server";
import { isPublicRoute } from "@/lib/routes";
import { lookup, SESSION } from "@/lib/neon/identity";

export async function updateSession(request: NextRequest) {
	if (process.env.NEXT_PUBLIC_USE_SAMPLE_DATA === "true" || isPublicRoute(request.nextUrl.pathname))
		return NextResponse.next();
	if (await lookup(request.cookies.get(SESSION)?.value)) return NextResponse.next();
	return NextResponse.redirect(new URL("/login", request.url));
}
