import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decimalToHundredths, hundredthsToDecimal, money, previewItems } from '../src/pages/invoices/invoiceMoney.js'

test('parses decimal text into exact paise and rejects unsafe or fractional paise input', () => {
  assert.equal(decimalToHundredths('1000.05'), 100005)
  assert.equal(decimalToHundredths('90071992547409.91'), Number.MAX_SAFE_INTEGER)
  for (const value of ['1.001', '9e3', '-1', '90071992547409.92']) {
    assert.equal(decimalToHundredths(value), null)
  }
})

test('shows rupees and paise without losing the final paise at the safe boundary', () => {
  assert.equal(hundredthsToDecimal(Number.MAX_SAFE_INTEGER), '90071992547409.91')
  assert.match(money(Number.MAX_SAFE_INTEGER), /\.91$/)
})

test('previews multiple items with the same per-line tax rounding as the API', () => {
  const result = previewItems([
    { description: 'Service', quantity: '2', unitPrice: '1000.00', tax: '18' },
    { description: 'Setup', quantity: '1', unitPrice: '0.01', tax: '50' },
  ])
  assert.equal(result.subtotalPaise, 200001)
  assert.equal(result.taxPaise, 36001)
  assert.equal(result.totalPaise, 236002)
})

test('rejects invalid quantities, invalid tax and aggregate overflow', () => {
  const base = { description: 'Service', quantity: '1', unitPrice: '10', tax: '0' }
  for (const fields of [{ quantity: '0' }, { tax: '101' }, { quantity: '2', unitPrice: '90071992547409.91' }]) {
    assert.equal(previewItems([{ ...base, ...fields }]), null)
  }
})
test('formats negative reconciliation totals exactly, including a net below one rupee', () => {
  assert.equal(money('-5'), '-₹0.05')
  assert.equal(money('-10005'), '-₹100.05')
})
