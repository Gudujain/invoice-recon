export function decimalToHundredths(value) {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null
}

export function hundredthsToDecimal(value) {
  const units = BigInt(value)
  return `${units / 100n}.${String(units % 100n).padStart(2, '0')}`
}

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

export function money(paise) {
  const amount = BigInt(paise)
  return rupees.formatToParts(amount / 100n)
    .map((part) => part.type === 'fraction' ? String(amount % 100n).padStart(2, '0') : part.value)
    .join('')
}

export function previewItems(rows) {
  let subtotal = 0n
  let tax = 0n
  const items = []

  for (const row of rows) {
    const quantity = Number(row.quantity)
    const unitPricePaise = decimalToHundredths(row.unitPrice)
    const taxBps = decimalToHundredths(row.tax)
    if (!/^\d+$/.test(row.quantity) || !Number.isSafeInteger(quantity) || quantity < 1 ||
        unitPricePaise === null || taxBps === null || taxBps > 10000) return null

    const line = BigInt(quantity) * BigInt(unitPricePaise)
    subtotal += line
    tax += (line * BigInt(taxBps) + 5000n) / 10000n
    items.push({ description: row.description.trim(), quantity, unitPricePaise, taxBps })
  }

  const total = subtotal + tax
  if (total > BigInt(Number.MAX_SAFE_INTEGER)) return null
  return { items, subtotalPaise: Number(subtotal), taxPaise: Number(tax), totalPaise: Number(total) }
}
