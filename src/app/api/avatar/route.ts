import { identity } from "@/lib/neon/identity";
import { getAuthUser } from "@/lib/supabase/server";
export async function GET() {
	const member = await getAuthUser();
	if (!member) return new Response(null, { status: 401 });
	const [row] = await identity()`select image,mime from auth.avatars where user_id=${member.id}`;
	if (!row || !["image/png", "image/jpeg", "image/webp"].includes(row.mime)) return new Response(null, { status: 404 });
	return new Response(new Uint8Array(row.image), {
		headers: { "Content-Type": row.mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
	});
}
