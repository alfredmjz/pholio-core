import { type NextRequest, NextResponse } from "next/server";
import { logoCache } from "@/lib/logo-cache";
import { Logger } from "@/lib/logger";

export async function GET(request: NextRequest) {
	const query = request.nextUrl.searchParams.get("q")?.trim();
	if (!query || query.length < 2)
		return NextResponse.json({ results: [], error: "Query must be at least 2 characters" }, { status: 400 });
	const secret = process.env.LOGO_DEV_SECRET_KEY;
	if (!secret) return NextResponse.json({ results: [], error: "Search API not configured" }, { status: 503 });
	try {
		const { value: results, hit } = await logoCache.search(query, async () => {
			const response = await fetch("https://api.logo.dev/search?q=" + encodeURIComponent(query), {
				headers: { Authorization: "Bearer " + secret },
			});
			if (!response.ok) throw Error("Search failed: " + response.status);
			const data: { name: string; domain: string }[] = await response.json();
			return data.slice(0, 10);
		});
		return NextResponse.json({ results }, { headers: { "X-Cache": hit ? "HIT" : "MISS" } });
	} catch (error) {
		Logger.error("Logo search failed", { error, statusCode: 500 });
		return NextResponse.json({ results: [], error: "Search failed" }, { status: 500 });
	}
}
