import { resolveAmountOverride } from "./field-mapping";
import type { MatchedPair } from "./reconciler";
import type { AccountAmounts, AccountData, TaxReturnEntry } from "./types";

// Decides which jaaropgave amount a matched aangifte row is compared with. It reads the
// account's own amount kinds and never the issuer type: a bank statement carries hypotheken,
// so a type assigned to the whole document does not describe an account.

/** Aangifte and jaaropgave agree when they differ by afronding only (docs/decisions.md §4). */
export function amountsAgree(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1;
}

type Component = "cash" | "portfolio";
type Components = Record<Component, number>;

function components(amounts: AccountAmounts): Components | null {
  const cash = amounts.bank?.balance;
  const portfolio = amounts.broker?.balance;
  return cash != null && portfolio != null ? { cash, portfolio } : null;
}

// The amount of a row that needs no knowledge of its sibling rows. A label naming a specific
// amount (dividend, tax, wage) wins. Otherwise the box decides: box 1 takes the mortgage
// interest as a deduction, and every other box takes a balance.
function resolveSingleAmount(entry: TaxReturnEntry, amounts: AccountAmounts): number | null {
  const labelled = resolveAmountOverride(entry.field.toLowerCase(), amounts);
  if (labelled !== null) return labelled;

  if (entry.box === "1") {
    const interest = amounts.mortgage?.interestPaid;
    return interest != null ? -interest : null;
  }
  return amounts.bank?.balance ?? amounts.broker?.balance ?? null;
}

function isComponentRow(entry: TaxReturnEntry, amounts: AccountAmounts): boolean {
  return entry.box !== "1" && resolveAmountOverride(entry.field.toLowerCase(), amounts) === null;
}

function labelledComponent(field: string): Component | null {
  const lower = field.toLowerCase();
  if (lower.includes("geldrekening")) return "cash";
  if (lower.includes("belegg")) return "portfolio";
  return null;
}

// An account with cash and a portfolio may be declared as one row per component or as one row
// for both. A row that agrees with a component, or with their sum, is compared with it. A row
// that agrees with nothing is compared with what the label or the sibling rows leave for it,
// and a lone row with the sum. The closest component is never chosen for being closest: that
// would report every discrepancy as smaller than it is.
function resolveComponentRows(entries: TaxReturnEntry[], parts: Components): (number | null)[] {
  const sum = parts.cash + parts.portfolio;
  const names: Component[] = ["cash", "portfolio"];

  const agreed = entries.map(({ amount }) => names.find((n) => amountsAgree(amount, parts[n])));
  const unclaimed = names.filter((name) => !agreed.includes(name));

  return entries.map((entry, i) => {
    const component = agreed[i];
    if (component) return parts[component];
    if (amountsAgree(entry.amount, sum)) return sum;

    const labelled = labelledComponent(entry.field);
    if (labelled) return parts[labelled];
    if (entries.length === 1) return sum;
    return unclaimed.length === 1 ? parts[unclaimed[0]] : null;
  });
}

/**
 * The jaaropgave amount for each matched pair, in the order given. Null means the bewijsstuk
 * carries no amount this row can be compared with. Rows on the same account are resolved
 * together, because an account with cash and a portfolio can be declared in two rows.
 */
export function resolveStatementAmounts(pairs: MatchedPair[]): (number | null)[] {
  const resolved = pairs.map(({ aangifte, jaaropgave }) =>
    resolveSingleAmount(aangifte, jaaropgave.account.amounts)
  );

  const componentRows = new Map<AccountData, number[]>();
  pairs.forEach(({ aangifte, jaaropgave: { account } }, i) => {
    if (!components(account.amounts) || !isComponentRow(aangifte, account.amounts)) return;
    componentRows.set(account, [...(componentRows.get(account) ?? []), i]);
  });

  for (const [account, indexes] of componentRows) {
    const parts = components(account.amounts)!;
    const amounts = resolveComponentRows(
      indexes.map((i) => pairs[i].aangifte),
      parts
    );
    indexes.forEach((pairIndex, i) => (resolved[pairIndex] = amounts[i]));
  }
  return resolved;
}
