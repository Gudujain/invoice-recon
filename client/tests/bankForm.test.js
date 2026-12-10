import assert from 'node:assert/strict'
import { test } from 'node:test'
import { statementFileError, transactionFilters } from '../src/pages/transactions/bankForm.js'

test('checks filename, non-empty content and file-size boundary before API upload', () => {
  assert.equal(statementFileError({ name: 'Example.CSV', size: 512 * 1024 }), '')
  assert.match(statementFileError({ name: 'Example.csv', size: 0 }), /at least one/)
  assert.match(statementFileError({ name: 'Example.csv', size: 512 * 1024 + 1 }), /512 KiB/)
  assert.match(statementFileError({ name: 'Example.xlsx', size: 100 }), /CSV|csv/)
})

test('formats transaction filter requests using exact paise and resets the page', () => {
  assert.deepEqual(transactionFilters({ minAmount: '0', maxAmount: '100.05', search: 'Tools', status: '', sort: 'date_desc' }),
    { minPaise: 0, maxPaise: 10005, search: 'Tools', sort: 'date_desc', page: 1 })
})

test('rejects reversed date and amount ranges and unsupported decimal syntax', () => {
  assert.throws(() => transactionFilters({ from: '2026-12-02', to: '2026-12-01' }), /End date/)
  assert.throws(() => transactionFilters({ minAmount: '12', maxAmount: '11' }), /rupee range/)
  assert.throws(() => transactionFilters({ minAmount: '0.001' }), /rupee range/)
})
