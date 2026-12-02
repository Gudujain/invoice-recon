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
