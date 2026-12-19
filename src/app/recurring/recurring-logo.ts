import type { RecurringExpense } from "./recurring-types";

// Older custom entries stored a guessed provider even when nobody selected a logo.
export function recurringLogo({ meta_data: meta }: Pick<RecurringExpense, "meta_data">) {
	if (meta && typeof meta === "object" && !Array.isArray(meta)) {
		if (meta.no_logo_lookup) return undefined;
		if (typeof meta.domain === "string" && meta.domain.trim()) return meta.domain;
	}
	return undefined;
}

export function logoFields(domain?: string | null) {
	return {
		service_provider: domain?.replace(/\.(com|io|org)$/, "") || null,
		meta_data: domain ? { domain, no_logo_lookup: false } : { domain: null, no_logo_lookup: true },
	};
}
