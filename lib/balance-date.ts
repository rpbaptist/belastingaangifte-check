import { normalize } from "./account-normalizer";
import type { AccountAmounts, AccountData, AnnualStatementData } from "./types";

// Balance-date policy. The Belastingdienst values box 3 at the peildatum, 1 January of the
// tax year. A jaaropgave often prints balances at two dates; extraction transcribes each
// with the date printed next to it (`AccountData.balanceDate`), and this module decides
// which one belongs in this year's aangifte. Tax policy, so it lives here, not in the prompt.

export type PrintedDate = { year: number; month: number; day: number };

const MONTHS: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mrt: 3,
  mar: 3,
  maart: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  aug: 8,
  augustus: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oct: 10,
  oktober: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function validDate(year: number, month: number, day: number): PrintedDate | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day > daysInMonth) return null;
  return { year, month, day };
}

function monthNumber(name: string): number | null {
  return MONTHS[name.toLowerCase().replace(/\.$/, "")] ?? null;
}

/**
 * Reads a date as printed on a Dutch or English financial document: ISO (2023-01-01),
 * numeric day-month-year with `-`, `/` or `.` (01-01-2023), or a written month in either
 * language (1 januari 2023, 31 dec. 2022, January 1, 2023). Numeric dates are read
 * day-first, as Dutch documents print them. Returns null when no date can be read.
 */
export function parsePrintedDate(text: string): PrintedDate | null {
  const iso = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return validDate(+iso[1], +iso[2], +iso[3]);

  const numeric = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/);
  if (numeric) return validDate(+numeric[3], +numeric[2], +numeric[1]);

  const dayFirst = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+\.?)\s+(\d{4})\b/i);
  if (dayFirst) {
    const month = monthNumber(dayFirst[2]);
    if (month) return validDate(+dayFirst[3], month, +dayFirst[1]);
  }

  const monthFirst = text.match(/\b([a-z]+\.?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i);
  if (monthFirst) {
    const month = monthNumber(monthFirst[1]);
    if (month) return validDate(+monthFirst[3], month, +monthFirst[2]);
  }

  return null;
}

/**
 * True when `date` is the box 3 peildatum for `taxYear`. 1 January of the tax year and
 * 31 December of the preceding year are one moment: a jaaropgave may print either.
 */
export function isStartOfYear(date: PrintedDate, taxYear: number): boolean {
  if (date.year === taxYear && date.month === 1 && date.day === 1) return true;
  return date.year === taxYear - 1 && date.month === 12 && date.day === 31;
}

// Only `balance` is a dated position. Debt figures (openingDebt, remainingDebt) name their
// own date in the key, and flows (interest, dividend, wage) cover the whole year.
function withoutBalances(amounts: AccountAmounts): AccountAmounts {
  const result: AccountAmounts = {};
  for (const [category, fields] of Object.entries(amounts)) {
    if (!fields) continue;
    const kept = Object.fromEntries(Object.entries(fields).filter(([key]) => key !== "balance"));
    if (Object.keys(kept).length > 0) result[category] = kept;
  }
  return result;
}

// Adds the dateless amounts of `extra` to `base`. An amount already on `base` is kept.
function mergeAmounts(base: AccountAmounts, extra: AccountAmounts): AccountAmounts {
  const result: AccountAmounts = { ...base };
  for (const [category, fields] of Object.entries(extra)) {
    result[category] = { ...fields, ...result[category] };
  }
  return result;
}

function isOtherMoment(account: AccountData, taxYear: number): boolean {
  if (account.balanceDate === undefined) return false;
  const date = parsePrintedDate(account.balanceDate);
  return date !== null && !isStartOfYear(date, taxYear);
}

/**
 * Named policy transform (ADR 0008: the caller applies it, visibly). Keeps each account
 * entry dated at the start of the tax year, and strips the balances from an entry dated at
 * any other moment — that balance belongs to another year's aangifte. What else such an
 * entry carries (interest, dividend) moves to the kept entry with the same rekeningnummer
 * and description, so that one account stays one entry and matching cannot pick the half
 * without a balance. Without such an entry it stays on its own, and an entry left with no
 * amounts is dropped.
 *
 * An undated entry, or one whose date cannot be read, is left unchanged: there is nothing
 * to choose between, and dropping it could lose a real position.
 */
export function selectStartOfYearBalances(statement: AnnualStatementData): AnnualStatementData {
  const sameAccount = (a: AccountData, b: AccountData) =>
    normalize(a.accountNumber) === normalize(b.accountNumber) && a.description === b.description;

  const accounts = statement.accounts.filter((a) => !isOtherMoment(a, statement.taxYear));
  for (const account of statement.accounts) {
    if (!isOtherMoment(account, statement.taxYear)) continue;
    const amounts = withoutBalances(account.amounts);
    if (Object.keys(amounts).length === 0) continue;

    const i = accounts.findIndex((kept) => sameAccount(kept, account));
    if (i === -1) accounts.push({ ...account, amounts });
    else accounts[i] = { ...accounts[i], amounts: mergeAmounts(accounts[i].amounts, amounts) };
  }
  return { ...statement, accounts };
}
