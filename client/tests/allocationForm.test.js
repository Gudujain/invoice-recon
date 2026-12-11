import assert from 'node:assert/strict'
import { test } from 'node:test'
import { allocationRequestKey, maximumAllocation, parseAllocationAmount } from '../src/pages/allocations/allocationForm.js'

test('limits a payment to the smaller balance and preserves partial paise amounts', () => {
  assert.equal(maximumAllocation(600000, 1000000), 600000)
  assert.equal(maximumAllocation(600000, 400000), 400000)
  assert.equal(parseAllocationAmount(' 5999.99 ', 600000), 599999)
  assert.equal(parseAllocationAmount('4000', 400000), 400000)
  assert.equal(parseAllocationAmount('0.01', 1), 1)
})

test('rejects zero, negative, fractional paise, unsafe and excessive amounts', () => {
  for (const input of ['0', '-1', '1.001', '10.01', '9e2', '', '90071992547409.92']) {
    assert.equal(parseAllocationAmount(input, 1000), null)
  }
})

test('keeps one retry key per workspace, user, transaction, invoice and amount until confirmed', () => {
  const entries = new Map()
  const storage = { getItem: (name) => entries.get(name), setItem: (name, value) => entries.set(name, value),
    removeItem: (name) => entries.delete(name) }
  let sequence = 0
  const generate = () => String(++sequence)
  const fingerprint = ['workspace', 'user', 'transaction', 'invoice', 100]
  const first = allocationRequestKey(storage, fingerprint, generate)
  assert.equal(allocationRequestKey(storage, fingerprint, generate).key, first.key)
  assert.notEqual(allocationRequestKey(storage, ['other', ...fingerprint.slice(1)], generate).key, first.key)
  assert.notEqual(allocationRequestKey(storage, [...fingerprint.slice(0, -1), 200], generate).key, first.key)
  first.clear()
  assert.notEqual(allocationRequestKey(storage, fingerprint, generate).key, first.key)
})
