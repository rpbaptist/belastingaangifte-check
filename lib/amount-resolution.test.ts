import { describe, expect, it } from "vitest";
import { resolveStatementAmounts } from "./amount-resolution";
import type { MatchedPair } from "./reconciler";
import type { AccountAmounts, AnnualStatementData, InstitutionType } from "./types";

type Row = { field: string; amount: number; box?: "1" | "2" | "3" };

// All rows are matched to one account, as the reconciler does for a shared rekeningnummer.
function pairs(
  amounts: AccountAmounts,
  rows: Row[],
  institutionType: InstitutionType = "bank"
): MatchedPair[] {
  const account = { accountNumber: "NL00TEST0000000001", description: "Test", amounts };
  const statement: AnnualStatementData = {
    institution: "Test",
    institutionType,
    taxYear: 2023,
    accounts: [account],
    metadata: {},
  };
  return rows.map(({ field, amount, box = "3" }) => ({
    aangifte: { box, field, accountNumber: account.accountNumber, amount },
    jaaropgave: { statement, account },
  }));
}

const CASH_AND_PORTFOLIO = { bank: { balance: 500 }, broker: { balance: 8000 } };

describe("resolveStatementAmounts", () => {
  it.each(["bank", "broker", "mortgage", "other"] as const)(
    "does not depend on issuer type %s",
    (institutionType) => {
      const resolve = (amounts: AccountAmounts, row: Row) =>
        resolveStatementAmounts(pairs(amounts, [row], institutionType));

      expect(resolve({ bank: { balance: 5000 } }, { field: "Saldo", amount: 1 })).toEqual([5000]);
      expect(resolve({ broker: { balance: 12 } }, { field: "Fonds", amount: 1 })).toEqual([12]);
      expect(
        resolve(
          { mortgage: { interestPaid: 7310 } },
          { field: "Eigen woning", amount: 1, box: "1" }
        )
      ).toEqual([-7310]);
    }
  );

  it("resolves mortgage interest for a box 1 row without reading its label", () => {
    const [amount] = resolveStatementAmounts(
      pairs({ mortgage: { interestPaid: 7310, openingDebt: 215000 } }, [
        { field: "Nummer 1926.58.069", amount: -7310, box: "1" },
      ])
    );
    expect(amount).toBe(-7310);
  });

  it("does not compare a box 3 row with mortgage interest", () => {
    expect(
      resolveStatementAmounts(
        pairs({ mortgage: { interestPaid: 3120 } }, [{ field: "Schuld", amount: 95000 }])
      )
    ).toEqual([null]);
  });

  it("does not compare a box 1 row with a balance", () => {
    expect(
      resolveStatementAmounts(
        pairs({ bank: { balance: 5000 } }, [{ field: "Eigen woning", amount: -1, box: "1" }])
      )
    ).toEqual([null]);
  });

  it("returns null when the account has no amount for the row", () => {
    expect(
      resolveStatementAmounts(
        pairs({ wage: { taxableWage: 100000 } }, [{ field: "Onbekend", amount: 99999 }])
      )
    ).toEqual([null]);
  });

  it("returns nothing for no pairs", () => {
    expect(resolveStatementAmounts([])).toEqual([]);
  });
});

describe("resolveStatementAmounts — cash and portfolio on one account", () => {
  it("agrees a row with the component it declares", () => {
    const rows = [
      { field: "Themafonds", amount: 8001 },
      { field: "Themafonds", amount: 500 },
    ];
    expect(resolveStatementAmounts(pairs(CASH_AND_PORTFOLIO, rows))).toEqual([8000, 500]);
  });

  it("agrees one row with the sum of both components", () => {
    expect(
      resolveStatementAmounts(pairs(CASH_AND_PORTFOLIO, [{ field: "DEGIRO", amount: 8500 }]))
    ).toEqual([8500]);
  });

  it("compares a single disagreeing row with the sum, not the closest component", () => {
    // 600 sits next to the cash component. Picking that would report a €100 gap where the
    // filer left out almost the whole position.
    expect(
      resolveStatementAmounts(pairs(CASH_AND_PORTFOLIO, [{ field: "DEGIRO", amount: 600 }]))
    ).toEqual([8500]);
  });

  it("compares a disagreeing row with the component its sibling row left over", () => {
    const rows = [
      { field: "Themafonds", amount: 500 },
      { field: "Themafonds", amount: 700 },
    ];
    expect(resolveStatementAmounts(pairs(CASH_AND_PORTFOLIO, rows))).toEqual([500, 8000]);
  });

  it.each([
    ["Geldrekening ASN", 500],
    ["Beleggingsrekening ASN", 8000],
  ])("compares a disagreeing row labelled %s with that component", (field, expected) => {
    expect(resolveStatementAmounts(pairs(CASH_AND_PORTFOLIO, [{ field, amount: 3000 }]))).toEqual([
      expected,
    ]);
  });

  it("does not depend on the order of the rows", () => {
    const rows = [
      { field: "Themafonds", amount: 700 },
      { field: "Themafonds", amount: 500 },
    ];
    expect(resolveStatementAmounts(pairs(CASH_AND_PORTFOLIO, rows))).toEqual([8000, 500]);
  });

  it("leaves rows unresolved when nothing says which component each one declares", () => {
    const rows = [
      { field: "Themafonds", amount: 700 },
      { field: "Themafonds", amount: 900 },
    ];
    expect(resolveStatementAmounts(pairs(CASH_AND_PORTFOLIO, rows))).toEqual([null, null]);
  });

  it("does not count a dividend row as a claim on a component", () => {
    const amounts = { bank: { balance: 500 }, broker: { balance: 8000, dividend: 540 } };
    const rows = [
      { field: "DEGIRO", amount: 8500 },
      { field: "Brutodividend", amount: 540 },
    ];
    expect(resolveStatementAmounts(pairs(amounts, rows))).toEqual([8500, 540]);
  });
});
