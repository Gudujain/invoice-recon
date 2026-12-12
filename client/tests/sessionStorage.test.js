import test from 'node:test'
import assert from 'node:assert/strict'
import { getToken, invalidateSession, onSessionInvalidated, removeToken, setToken } from '../src/utils/tokenStorage.js'

function storage() {
  const entries = new Map()
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  }
}

test('migrates the previous token once and keeps each tab’s workspace token separate', () => {
  const firstTab = storage()
  const secondTab = storage()
  globalThis.localStorage = storage()
  globalThis.sessionStorage = firstTab
  localStorage.setItem('auth_token', 'workspace-one')
  assert.equal(getToken(), 'workspace-one')
  assert.equal(localStorage.getItem('auth_token'), null)
  globalThis.sessionStorage = secondTab
  assert.equal(getToken(), null)
  setToken('workspace-two')
  globalThis.sessionStorage = firstTab
  assert.equal(getToken(), 'workspace-one')
  removeToken()
  globalThis.sessionStorage = secondTab
  assert.equal(getToken(), 'workspace-two')
})

test('invalidates only the session used by the failed request and notifies its UI once', () => {
  globalThis.sessionStorage = storage()
  globalThis.localStorage = storage()
  let invalidations = 0
  const unsubscribe = onSessionInvalidated(() => invalidations++)
  try {
    setToken('previous')
    setToken('current')
    invalidateSession('previous')
    assert.equal(getToken(), 'current')
    invalidateSession('current')
    invalidateSession('current')
    assert.equal(getToken(), null)
    assert.equal(invalidations, 1)
  } finally {
    unsubscribe()
  }
})
