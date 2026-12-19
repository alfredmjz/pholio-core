import { type NextRequest, NextResponse } from "next/server";
import { LOGO_MAX_AGE, logoCache } from "@/lib/logo-cache";
import { logoUrl } from "@/lib/service-logo";
import { Logger } from "@/lib/logger";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ domain: string }> }) {
	const domain = (await params).domain
		?.trim()
		.toLowerCase()
		.replace(/^https?:\/\//, "")
		.replace(/\/$/, "");
	if (!domain || domain.includes("/")) return NextResponse.json({ error: "Domain is required" }, { status: 400 });
	try {
		const { value, hit } = await logoCache.image(domain, async () => {
			const token = process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN;
			if (!token) throw NextResponse.json({ error: "Logo service not configured" }, { status: 503 });
			const url = logoUrl(domain, token);
			if (!url) throw NextResponse.json({ error: "Invalid logo configuration or domain" }, { status: 400 });
			const response = await fetch(url, { headers: { Accept: "image/*" } });
			if (!response.ok) throw NextResponse.json({ error: "Logo not found" }, { status: response.status });
			const contentType = response.headers.get("content-type") || "image/png";
			if (!contentType.startsWith("image/")) throw NextResponse.json({ error: "Invalid logo" }, { status: 502 });
			return { contentType, data: Buffer.from(await response.arrayBuffer()).toString("base64") };
		});
		return new NextResponse(Buffer.from(value.data, "base64"), {
			headers: {
				"Content-Type": value.contentType,
				"Cache-Control": "public, max-age=" + LOGO_MAX_AGE + ", immutable",
				"X-Cache": hit ? "HIT" : "MISS",
			},
		});
	} catch (error) {
		if (error instanceof NextResponse) return error;
		Logger.error("Error fetching logo", { statusCode: 500 });
		return NextResponse.json({ error: "Failed to fetch logo" }, { status: 500 });
	}
}
