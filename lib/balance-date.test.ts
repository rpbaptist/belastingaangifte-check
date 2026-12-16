import { describe, expect, it } from "vitest";
import { isStartOfYear, parsePrintedDate, selectStartOfYearBalances } from "./balance-date";
import type { AccountData, AnnualStatementData } from "./types";

function makeStatement(accounts: AccountData[], taxYear = 2023): AnnualStatementData {
  return { institution: "ABN AMRO", institutionType: "bank", taxYear, accounts, metadata: {} };
}

function makeAccount(
  balanceDate: string | undefined,
  amounts: AccountData["amounts"],
  accountNumber = "NL89ABNA0123456789"
): AccountData {
  return {
    accountNumber,
    description: "ABN AMRO Spaarrekening",
    amounts,
    ...(balanceDate !== undefined ? { balanceDate } : {}),
  };
}

describe("parsePrintedDate", () => {
  it.each([
    ["01-01-2023", { year: 2023, month: 1, day: 1 }],
    ["1-1-2023", { year: 2023, month: 1, day: 1 }],
    ["31/12/2022", { year: 2022, month: 12, day: 31 }],
    ["31.12.2022", { year: 2022, month: 12, day: 31 }],
    ["2023-01-01", { year: 2023, month: 1, day: 1 }],
    ["1 januari 2023", { year: 2023, month: 1, day: 1 }],
    ["31 december 2022", { year: 2022, month: 12, day: 31 }],
    ["31 dec. 2022", { year: 2022, month: 12, day: 31 }],
    ["1 January 2023", { year: 2023, month: 1, day: 1 }],
    ["January 1, 2023", { year: 2023, month: 1, day: 1 }],
    ["December 31st 2022", { year: 2022, month: 12, day: 31 }],
    ["Saldo per 01-01-2023", { year: 2023, month: 1, day: 1 }],
  ])("reads %s", (text, expected) => {
    expect(parsePrintedDate(text)).toEqual(expected);
  });

  it.each(["", "begin van het jaar", "2023", "32-01-2023", "01-13-2023"])(
    "returns null for %j",
    (text) => {
      expect(parsePrintedDate(text)).toBeNull();
    }
  );
});

describe("isStartOfYear", () => {
  it("treats 1 January of the tax year as the start of the year", () => {
    expect(isStartOfYear({ year: 2023, month: 1, day: 1 }, 2023)).toBe(true);
  });

  it("treats 31 December of the preceding year as the same moment", () => {
    expect(isStartOfYear({ year: 2022, month: 12, day: 31 }, 2023)).toBe(true);
  });

  it("rejects 31 December of the tax year", () => {
    expect(isStartOfYear({ year: 2023, month: 12, day: 31 }, 2023)).toBe(false);
  });

  it("rejects 1 January of the following year", () => {
    expect(isStartOfYear({ year: 2024, month: 1, day: 1 }, 2023)).toBe(false);
  });
});

describe("selectStartOfYearBalances", () => {
  it("keeps the start-of-year balance when both columns are printed", () => {
    const statement = makeStatement([
      makeAccount("01-01-2023", { bank: { balance: 31400 } }),
      makeAccount("31-12-2023", { bank: { balance: 33150 } }),
    ]);

    const result = selectStartOfYearBalances(statement);

    expect(result.accounts).toHaveLength(1);
    expect(result.accounts[0].amounts).toEqual({ bank: { balance: 31400 } });
  });

  it("accepts the start of the year printed as 31 December of the preceding year", () => {
    const statement = makeStatement([
      makeAccount("31 december 2022", { bank: { balance: 31400 } }),
      makeAccount("31 december 2023", { bank: { balance: 33150 } }),
    ]);

    const result = selectStartOfYearBalances(statement);

    expect(result.accounts.map((a) => a.amounts.bank?.balance)).toEqual([31400]);
  });

  it("drops a balance dated only at the end of the tax year", () => {
    // It belongs to the following year's aangifte.
    const statement = makeStatement([
      makeAccount("December 31, 2023", { bank: { balance: 33150 } }),
    ]);

    expect(selectStartOfYearBalances(statement).accounts).toHaveLength(0);
  });

  it.each([
    ["first", [0, 1]],
    ["last", [1, 0]],
  ])("moves interest to the start-of-year entry when that is printed %s", (_, order) => {
    const entries = [
      makeAccount("01-01-2023", { bank: { balance: 31400 } }),
      makeAccount("31-12-2023", { bank: { balance: 33150, interest: 210 } }),
    ];

    const result = selectStartOfYearBalances(makeStatement(order.map((i) => entries[i])));

    expect(result.accounts.map((a) => a.amounts)).toEqual([
      { bank: { balance: 31400, interest: 210 } },
    ]);
  });

  it("keeps the interest of an account that prints no start-of-year balance", () => {
    const statement = makeStatement([
      makeAccount("31-12-2023", { bank: { balance: 33150, interest: 210 } }),
    ]);

    const result = selectStartOfYearBalances(statement);

    expect(result.accounts.map((a) => a.amounts)).toEqual([{ bank: { interest: 210 } }]);
  });

  it("does not move amounts between different accounts", () => {
    const statement = makeStatement([
      makeAccount("01-01-2023", { bank: { balance: 100 } }, "NL01"),
      makeAccount("31-12-2023", { bank: { balance: 200, interest: 5 } }, "NL02"),
    ]);

    const result = selectStartOfYearBalances(statement);

    expect(result.accounts.map((a) => a.amounts)).toEqual([
      { bank: { balance: 100 } },
      { bank: { interest: 5 } },
    ]);
  });

  it("strips the balance of every component, cash and portfolio alike", () => {
    const statement = makeStatement([
      makeAccount("31-12-2023", { bank: { balance: -450 }, broker: { balance: 14780 } }),
    ]);

    expect(selectStartOfYearBalances(statement).accounts).toHaveLength(0);
  });

  it("leaves an undated entry unchanged", () => {
    const account = makeAccount(undefined, { bank: { balance: 5140 } });

    expect(selectStartOfYearBalances(makeStatement([account])).accounts).toEqual([account]);
  });

  it("leaves an entry with an unreadable date unchanged", () => {
    // No selection can be made without a date, and dropping it could lose a real position.
    const account = makeAccount("begin van het jaar", { bank: { balance: 5140 } });

    expect(selectStartOfYearBalances(makeStatement([account])).accounts).toEqual([account]);
  });

  it("does not touch dated debt figures, which name their own date", () => {
    const account = makeAccount("31-12-2023", {
      mortgage: { interestPaid: 7310, openingDebt: 215000, remainingDebt: 207690 },
    });

    expect(selectStartOfYearBalances(makeStatement([account])).accounts).toEqual([account]);
  });

  it("does not mutate its input", () => {
    const statement = makeStatement([makeAccount("31-12-2023", { bank: { balance: 33150 } })]);
    const before = structuredClone(statement);

    selectStartOfYearBalances(statement);

    expect(statement).toEqual(before);
  });

  it("is idempotent", () => {
    const statement = makeStatement([
      makeAccount("01-01-2023", { bank: { balance: 31400 } }),
      makeAccount("31-12-2023", { bank: { balance: 33150, interest: 210 } }),
    ]);
    const once = selectStartOfYearBalances(statement);

    expect(selectStartOfYearBalances(once)).toEqual(once);
  });
});
