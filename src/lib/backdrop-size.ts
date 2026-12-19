/** Keep desktop proportions above 1024 × 640 and limit shrinking on very small screens. */
export function backdropScale(width: number, height: number) {
	return Math.max(0.65, 0.5 + 0.5 * Math.min(1, width / 1024, height / 640));
}

/** Draw a larger logical scene into the same bitmap, so the artwork shrinks without stretching. */
export function resizeBackdrop(canvas: HTMLCanvasElement) {
	const rect = canvas.getBoundingClientRect();
	const width = Math.max(1, rect.width);
	const height = Math.max(1, rect.height);
	const scale = backdropScale(width, height);
	const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
	canvas.width = Math.round(width * dpr);
	canvas.height = Math.round(height * dpr);
	return { width: width / scale, height: height / scale, scale, pixelRatio: dpr * scale };
}
