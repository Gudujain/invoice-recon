# API contracts

## Health check

- Method: `GET`
- URL: `/api/health` (locally, `http://localhost:5000/api/health`)
- Request body: none
- Response content type: `application/json`

The response contains a boolean `success`, a human-readable `message`, an API health `status`, and a `database` connection status. The database status reflects Mongoose's current connection state.

### HTTP 200 — Database connected

```json
{
  "success": true,
  "message": "Invoice Reconciliation API is running!",
  "status": "healthy",
  "database": "connected"
}
```

### HTTP 503 — Database unavailable

Any Mongoose state other than connected returns this response while the HTTP server is running.

```json
{
  "success": false,
  "message": "Database is unavailable.",
  "status": "unhealthy",
  "database": "unavailable"
}
```

## Module 2 identity session

The public user shape is `{ id, name, email, defaultTenantId }`. IDs are
strings and `defaultTenantId` can be null. This field is an account preference.

### POST /api/auth/login

Public. Send JSON `{ email, password }`. Email is trimmed, lowercased,
and validated. Password is preserved, required, and limited to 72 UTF-8
bytes. Responses use the existing envelope.

```text
200 { success: true, message: "Login successful.",
      data: { token, user, tenants: [{ tenantId, name, role }] } }
400 { success: false, message: "Invalid login details.",
      errors: [{ field, message }] }
401 { success: false, message: "Invalid email or password." }
```

The list contains active memberships in active tenants and can be empty.
Unknown emails, wrong passwords, and disabled users share the 401 body.
The signed token contains only `userId`, `iat`, and `exp` at login.

### GET /api/auth/me

Send `Authorization: Bearer <token>`. No request body.

```text
200 { success: true, message: "Current user retrieved.",
      data: { user, tenant: null, role: null } }
```

### POST /api/auth/logout

Send `Authorization: Bearer <token>`. No request body.

```text
200 { success: true, message: "Logout successful." }
```

Logout is stateless. Clear client-side session state and storage. The server
does not revoke tokens on this call.

Both protected endpoints return `401 { success: false, message: "Unauthorized" }`
for invalid authentication or unavailable user identity. Unexpected internal
errors use `500 { success: false, message: "Internal Server Error" }`.

### Client integration

`useAuth()` supplies `{ user, tenant, role, tenants, loading,
isAuthenticated, login, logout }`. `login(email, password)` resolves on
success and rejects with a readable error on failure. The Login page will
navigate to `/dashboard` once this promise resolves. The shared interceptor
adds the Bearer header and should preserve login-specific 401 feedback.
Module 3 will add `selectTenant(tenantId)`. Future workspace tokens may
include `tenantId` and `role`; those claims do not grant authorization.
