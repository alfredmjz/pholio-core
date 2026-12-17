"use client";

import { useState, useEffect } from "react";
import { loadLogo, logoUrl } from "@/lib/service-logo";
import { cn } from "@/lib/utils";
import { GoogleSheetsIcon } from "@/components/icons/allocation-icons";
import { LucideProps } from "lucide-react";

interface ServiceLogoProps extends LucideProps {
	name: string;
	serviceProvider?: string | null;
	/**
	 * If provided, allows overriding the domain guessing logic.
	 * e.g. "adobe.com" for "Adobe Creative Cloud"
	 */
	domain?: string;
	/**
	 * If true, forces the component to show the fallback initials and skips specific logo lookup.
	 */
	disableLookup?: boolean;
}

/**
 * Fallback initials component - shows first two letters of the name
 */
function InitialsFallback({
	name,
	className,
	width = 24,
	height = 24,
}: {
	name: string;
	className?: string;
	width?: number;
	height?: number;
}) {
	return (
		<div
			className={cn("rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0", className)}
			style={{ width, height }}
		>
			<span className="font-bold text-primary text-[10px] sm:text-xs">{name.substring(0, 2).toUpperCase()}</span>
		</div>
	);
}

type LogoType = "gsheets" | "external" | "fallback";

export function ServiceLogo({ name, serviceProvider, domain, className, ...props }: ServiceLogoProps) {
	// 1. Normalize keys for matching - this determines the logo type
	const normalizedName = name.toLowerCase().trim();
	const provider = serviceProvider?.toLowerCase().trim();
	// Determine which type of logo to render
	const getLogoType = (): LogoType => {
		if (props.disableLookup) return "fallback";
		if (normalizedName.includes("google sheet") || normalizedName.includes("gsheet")) return "gsheets";
		return "external";
	};

	const logoType = getLogoType();

	// Build logo URL for external logos
	const brand = (provider || normalizedName).replace(/\s+/g, "");
	const guessDomain = domain || (brand.includes(".") ? brand : `${brand}.com`);
	const url = logoType === "external" ? logoUrl(guessDomain, process.env.NEXT_PUBLIC_LOGO_DEV_TOKEN) : null;
	const [image, setImage] = useState<{ url: string; src: string } | null>(null);
	useEffect(() => {
		setImage(null);
		if (!url) return;
		let active = true;
		let src: string | undefined;
		void loadLogo(url).then((blob) => {
			if (!active || !blob) return;
			src = URL.createObjectURL(blob);
			setImage({ url, src });
		});
		return () => {
			active = false;
			if (src) URL.revokeObjectURL(src);
		};
	}, [url]);

	const size = { width: props.width || 24, height: props.height || 24 };
	if (logoType === "gsheets") return <GoogleSheetsIcon className={className} {...props} />;
	if (!image || image.url !== url) {
		return (
			<InitialsFallback name={name} className={className} width={size.width as number} height={size.height as number} />
		);
	}
	return (
		<div className={cn("overflow-hidden rounded-full flex items-center justify-center", className)} style={size}>
			<img src={image.src} alt={name} className="w-full h-full object-contain" onError={() => setImage(null)} />
		</div>
	);
}
