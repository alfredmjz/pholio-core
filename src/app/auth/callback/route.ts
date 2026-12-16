import { redirect } from "next/navigation";
export function GET() {
	redirect("/error?reason=link");
}
