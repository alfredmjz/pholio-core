import { useState } from "react";
import { ServiceAutocomplete } from "@/components/service-autocomplete";
import { ServiceLogo } from "@/components/service-logo";
import { Button } from "@/components/ui/button";

export function RecurringLogoPicker({
	domain,
	onChange,
}: {
	domain?: string | null;
	onChange: (domain?: string) => void;
}) {
	const [search, setSearch] = useState<string | null>(null);
	if (domain)
		return (
			<div className="flex items-center gap-2">
				<ServiceLogo name={domain} domain={domain} />
				<span className="type-body-sm min-w-0 truncate">{domain}</span>
				<Button type="button" variant="ghost" size="sm" onClick={() => onChange()}>
					Remove logo
				</Button>
			</div>
		);
	if (search === null)
		return (
			<Button type="button" variant="outline" size="sm" onClick={() => setSearch("")}>
				Choose logo
			</Button>
		);
	return (
		<div className="flex items-center gap-2">
			<div className="min-w-0 flex-1">
				<ServiceAutocomplete
					value={search}
					placeholder="Search companies"
					onChange={(text, selected) => {
						if (selected) {
							onChange(selected);
							setSearch(null);
						} else setSearch(text);
					}}
				/>
			</div>
			<Button type="button" variant="ghost" size="sm" onClick={() => setSearch(null)}>
				Cancel
			</Button>
		</div>
	);
}
