import { expect, test } from "bun:test";
import { backdropScale } from "@/lib/backdrop-size";

test("backdrops shrink with the limiting dimension and stay full size on desktop", () => {
	expect(backdropScale(240, 640)).toBe(0.65);
	expect(backdropScale(375, 812)).toBeCloseTo(0.683);
	expect(backdropScale(812, 375)).toBeCloseTo(0.793);
	expect(backdropScale(768, 1024)).toBe(0.875);
	expect(backdropScale(1024, 640)).toBe(1);
	expect(backdropScale(1440, 900)).toBe(1);
});
