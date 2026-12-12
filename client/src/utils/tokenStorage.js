
const TOKEN_KEY = 'auth_token'
const sessionEvents = new EventTarget()

export function getToken() {
  const current = sessionStorage.getItem(TOKEN_KEY)
  if (current) return current
  const legacy = localStorage.getItem(TOKEN_KEY)
  if (legacy) setToken(legacy)
  return legacy
}

export function setToken(token) {
  if (typeof token !== 'string' || !token.trim()) {
    throw new Error('Invalid authentication token.')
  }

  sessionStorage.setItem(TOKEN_KEY, token)
  localStorage.removeItem(TOKEN_KEY)
}

export function removeToken() {
  sessionStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(TOKEN_KEY)
}

export function invalidateSession(token) {
  if (!token || getToken() !== token) return
  removeToken()
  sessionEvents.dispatchEvent(new Event('invalidated'))
}

export function onSessionInvalidated(listener) {
  sessionEvents.addEventListener('invalidated', listener)
  return () => sessionEvents.removeEventListener('invalidated', listener)
}
