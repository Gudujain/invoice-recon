const maxPaise = BigInt(Number.MAX_SAFE_INTEGER);

function calculateInvoiceTotals(items) {
  if (!items.length) throw new RangeError("Add at least one invoice item.");
  let subtotal = 0n;
  let tax = 0n;

  for (const { quantity, unitPricePaise, taxBps } of items) {
    if (!Number.isSafeInteger(quantity) || quantity < 1 ||
        !Number.isSafeInteger(unitPricePaise) || unitPricePaise < 0 ||
        !Number.isSafeInteger(taxBps) || taxBps < 0 || taxBps > 10000) {
      throw new RangeError("Items need positive whole quantities, safe paise amounts and tax from 0 to 100%.");
    }
    const lineSubtotal = BigInt(quantity) * BigInt(unitPricePaise);
    subtotal += lineSubtotal;
    tax += (lineSubtotal * BigInt(taxBps) + 5000n) / 10000n;
  }

  const total = subtotal + tax;
  if (total < 1n || total > maxPaise) throw new RangeError("Invoice total must be positive and within the safe paise range.");
  return { subtotalPaise: Number(subtotal), taxPaise: Number(tax), totalPaise: Number(total) };
}

module.exports = calculateInvoiceTotals;
