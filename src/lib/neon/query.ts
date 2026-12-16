// Compile only the PostgREST operations emitted by Pholio's server-side stores.
// No route accepts arbitrary requests. Identifiers are validated and values are bound.
const tables = new Set(
	"account_charges account_history account_promotions account_transactions account_types accounts allocation_categories allocation_templates allocations contribution_rooms contribution_limits deleted_accounts notification_sends notifications recurring_expenses recurring_recorded_occurrences template_categories transaction_presets transactions users".split(
		" "
	)
);
const functions = new Set(
	"post_due_account_charges claim_magic_link_send release_magic_link_send clear_magic_link_sends post_ledger_entries reset_my_data get_allocation_summary apply_template_to_allocation get_contribution_summaries update_unified_transaction delete_unified_transaction recalculate_account_promotions".split(
		" "
	)
);
const setFunctions = new Set(["claim_magic_link_send", "get_contribution_summaries"]);
function identifier(name: string) {
	if (!/^[a-z_][a-z_0-9]*$/.test(name)) throw Error("Invalid field");
	return '"' + name + '"';
}
function split(input: string) {
	const fields: string[] = [];
	let start = 0,
		depth = 0;
	for (let i = 0; i < input.length; i++) {
		if (input[i] === "(") depth++;
		if (input[i] === ")") depth--;
		if (depth < 0) throw Error("Unbalanced filter");
		if (!depth && input[i] === ",") {
			fields.push(input.slice(start, i));
			start = i + 1;
		}
	}
	if (depth) throw Error("Unbalanced filter");
	return fields.concat(input.slice(start));
}
const relations = new Map([
	["account_types", "account_type_id"],
	["accounts", "account_id"],
	["allocation_categories", "category_id"],
	["recurring_expenses", "recurring_expense_id"],
	["account_transactions", "linked_account_transaction_id"],
	["template_categories", "template_id"],
]);
function projection(input: string) {
	return split(input)
		.map((field) => {
			if (field === "*") return "p.*";
			const match = field.match(/^(?:(\w+):)?(\w+)(?:!(?:inner|fk_linked_account_tx))?\(([^()]+)\)$/);
			if (!match) return "p." + identifier(field);
			const [, alias, table, cols] = match;
			const key = relations.get(table);
			if (!key) throw Error("Unsupported relationship");
			const many = table === "template_categories";
			const names =
				cols === "*"
					? "r.*"
					: cols
							.split(",")
							.map((c) => "r." + identifier(c))
							.join(",");
			const join = many ? "r.template_id=p.id" : "r.id=p." + identifier(key);
			const aggregate = many ? "coalesce(json_agg(j),'[]'::json)" : "row_to_json(j)";
			return (
				"(select " +
				aggregate +
				" from (select " +
				names +
				" from public." +
				identifier(table) +
				" r where " +
				join +
				") j) as " +
				identifier(alias || table)
			);
		})
		.join(",");
}
const operators = new Map([
	["eq", "="],
	["neq", "<>"],
	["gte", ">="],
	["gt", ">"],
	["lte", "<="],
	["lt", "<"],
]);
export function compile(url: URL, method: string, prefer: string, body: unknown) {
	const params = url.searchParams;
	const args: (string | null)[] = [];
	const bind = (value: string | null) => "$" + args.push(value);
	const [name, rpc, extra] = url.pathname.slice(1).split("/");
	if (name === "rpc") {
		if (extra || !functions.has(rpc)) throw Error("Unsupported function");
		const inputs = Object.entries(body ?? {}).map(([k, v]) => {
			const json = ["p_input", "p_budget_row", "p_legs"].includes(k);
			const val = v == null ? null : json ? JSON.stringify(v) : String(v);
			return identifier(k) + "=>" + bind(val) + (json ? "::text::jsonb" : "");
		});
		const call = "public." + identifier(rpc) + "(" + inputs.join(",") + ")";
		return {
			sql: setFunctions.has(rpc) ? "select * from " + call : "select " + call + " as value",
			args,
			scalar: !setFunctions.has(rpc),
		};
	}
	if (rpc || !tables.has(name)) throw Error("Unsupported table");
	const table = "public." + identifier(name);
	const conditions: string[] = [];
	function condition(key: string, expr: string): string {
		if (key === "or" || key === "and") {
			if (!expr.startsWith("(") || !expr.endsWith(")")) throw Error("Invalid group");
			return (
				"(" +
				split(expr.slice(1, -1))
					.map((part) => {
						const nested = part.match(/^(and|or)(\(.*\))$/);
						if (nested) return condition(nested[1], nested[2]);
						const i = part.indexOf(".");
						if (i < 1) throw Error("Invalid filter");
						return condition(part.slice(0, i), part.slice(i + 1));
					})
					.join(" " + key + " ") +
				")"
			);
		}
		const col =
			key === "account_types.code"
				? "(select code from public.account_types t where t.id=p.account_type_id)"
				: "p." + identifier(key);
		if (expr === "is.null") return col + " is null";
		if (expr === "not.is.null") return col + " is not null";
		if (expr.startsWith("in.(") && expr.endsWith(")")) {
			const values = expr.slice(4, -1);
			return values
				? col +
						" in (" +
						values
							.split(",")
							.map((v) => bind(v))
							.join(",") +
						")"
				: "false";
		}
		const op = operators.get(expr.slice(0, expr.indexOf(".")));
		if (!op) throw Error("Unsupported operator");
		return col + op + bind(expr.slice(expr.indexOf(".") + 1));
	}
	for (const [key, expr] of params) {
		if (!["order", "limit", "offset", "select", "columns", "on_conflict"].includes(key))
			conditions.push(condition(key, expr));
	}
	const where = conditions.length ? " where " + conditions.join(" and ") : "";
	const select = projection(params.get("select") || "*");
	let sql: string;
	if (method === "GET" || method === "HEAD") {
		const order = params
			.get("order")
			?.split(",")
			.map((item) => {
				const m = item.match(/^(\w+)\.(asc|desc)(?:\.nulls(first|last))?$/);
				if (!m) throw Error("Unsupported order");
				return "p." + identifier(m[1]) + " " + m[2] + (m[3] ? " nulls " + m[3] : "");
			});
		sql = "select " + (method === "HEAD" ? "count(*) as total" : select) + " from " + table + " p" + where;
		if (order && method === "GET") sql += " order by " + order.join(",");
		for (const clause of ["limit", "offset"])
			if (params.has(clause)) sql += " " + clause + " " + bind(params.get(clause)) + "::integer";
	} else {
		const rows = method === "DELETE" ? [] : Array.isArray(body) ? body : [body];
		const keys = Array.from(new Set(rows.flatMap((row) => Object.keys(row)))).map(identifier);
		if (!keys.length && method !== "DELETE") throw Error("Empty mutation");
		const cols = keys.join(",");
		if (method === "POST") {
			sql =
				"insert into " +
				table +
				" as p (" +
				cols +
				") select " +
				cols +
				" from jsonb_populate_recordset(null::" +
				table +
				"," +
				bind(JSON.stringify(rows)) +
				"::text::jsonb)";
			if (prefer.includes("resolution=")) {
				const targets = (params.get("on_conflict") || "id").split(",").map((k) => identifier(k.trim()));
				sql +=
					" on conflict (" +
					targets.join(",") +
					") do " +
					(prefer.includes("ignore-duplicates")
						? "nothing"
						: "update set " + keys.map((k) => k + "=excluded." + k).join(","));
			}
		} else {
			if (!where) throw Error("Unfiltered mutation");
			if (method === "DELETE") sql = "delete from " + table + " p" + where;
			else if (method === "PATCH")
				sql =
					"update " +
					table +
					" p set (" +
					cols +
					")=(select " +
					cols +
					" from jsonb_populate_record(null::" +
					table +
					"," +
					bind(JSON.stringify(body)) +
					"::text::jsonb))" +
					where;
			else throw Error("Unsupported method");
		}
		if (prefer.includes("return=representation")) sql += " returning " + select;
	}
	return { sql, args, scalar: false };
}
