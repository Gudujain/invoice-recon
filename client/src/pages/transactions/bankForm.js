import { decimalToHundredths } from '../invoices/invoiceMoney.js'

export function statementFileError({ name, size }) {
  if (size === 0) return 'Choose a CSV file with at least one transaction.'
  if (!/\.csv$/i.test(name) || size > 512 * 1024) return 'Choose a .csv file up to 512 KiB.'
  return ''
}

export function transactionFilters({ minAmount, maxAmount, from, to, ...fields }) {
  const minPaise = minAmount ? decimalToHundredths(minAmount.trim()) : undefined
  const maxPaise = maxAmount ? decimalToHundredths(maxAmount.trim()) : undefined
  if (minPaise === null || maxPaise === null || (minPaise !== undefined && maxPaise !== undefined && minPaise > maxPaise)) {
    throw new Error('Enter a valid rupee range with up to two decimal places.')
  }
  if (from && to && from > to) throw new Error('End date must be on or after the start date.')
  const presentFields = Object.fromEntries(Object.entries({ ...fields, from, to }).filter(([, value]) => value))
  return { ...presentFields, minPaise, maxPaise, page: 1 }
}
