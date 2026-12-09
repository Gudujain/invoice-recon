const calculateInvoiceTotals = require("../src/utils/invoiceTotals");
const { isOverdue } = require("../src/services/invoice.service");

const item = (quantity, unitPricePaise, taxBps) => ({ quantity, unitPricePaise, taxBps });

it("calculates subtotal, tax and total for multiple items in paise", () => {
  expect(calculateInvoiceTotals([item(2, 100000, 1800), item(1, 5000, 1000)])).toEqual({
    subtotalPaise: 205000, taxPaise: 36500, totalPaise: 241500
  });
});

it("rounds half a paise up on each line before totaling", () => {
  expect(calculateInvoiceTotals([item(1, 1, 5000), item(1, 1, 5000)])).toEqual({
    subtotalPaise: 2, taxPaise: 2, totalPaise: 4
  });
});

it("handles the exact safe boundary and rejects arithmetic overflow", () => {
  const max = Number.MAX_SAFE_INTEGER;
  expect(calculateInvoiceTotals([item(1, max, 0)]).totalPaise).toBe(max);
  expect(() => calculateInvoiceTotals([item(2, max, 0)])).toThrow(RangeError);
  expect(() => calculateInvoiceTotals([item(1, max, 10000)])).toThrow(RangeError);
});

it.each([
  [0, 100, 0], [1.5, 100, 0], [1, -1, 0], [1, 1.5, 0], [1, Number.MAX_SAFE_INTEGER + 1, 0],
  [1, 100, 10001], [1, 100, 0.25], [1, 0, 0]
])("rejects an invalid invoice item or zero total (%s, %s, %s)", (...values) => {
  expect(() => calculateInvoiceTotals([item(...values)])).toThrow(RangeError);
});

it("derives overdue after the UTC due day only for eligible balances", () => {
  const dueDate = new Date("2026-12-08");
  const now = new Date("2026-12-09T00:00:00Z");
  expect(isOverdue({ status: "unpaid", dueDate }, new Date("2026-12-08T23:59:59Z"))).toBe(false);
  expect(isOverdue({ status: "unpaid", dueDate }, now)).toBe(true);
  expect(isOverdue({ status: "partially_paid", dueDate }, now)).toBe(true);
  for (const status of ["draft", "paid", "cancelled"]) {
    expect(isOverdue({ status, dueDate }, now)).toBe(false);
  }
});
