import { decimalToHundredths } from '../invoices/invoiceMoney.js'

export function maximumAllocation(availablePaise, outstandingPaise) {
  return Math.min(availablePaise, outstandingPaise)
}

export function parseAllocationAmount(value, maximum) {
  const amount = decimalToHundredths(value.trim())
  return amount !== null && amount > 0 && amount <= maximum ? amount : null
}

export function allocationRequestKey(storage, fingerprint, generate = () => crypto.randomUUID()) {
  const name = 'payment-allocation:' + JSON.stringify(fingerprint)
  const existing = storage.getItem(name)
  const key = existing ?? generate()
  if (!existing) storage.setItem(name, key)
  return { key, clear: () => storage.removeItem(name) }
}
