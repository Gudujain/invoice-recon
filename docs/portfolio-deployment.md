# Free portfolio demo

The portfolio deployment uses Vercel Hobby, Render Free (native Node.js), and an Atlas M0 replica set. Use synthetic data only. Configure the frontend and API in the same mode. The default Docker deployment continues to use the background worker and Redis.

## Local rehearsal

With Node.js 24 and an isolated transaction-capable MongoDB replica set, configure the API as shown below. Start the API with `npm --prefix server start`. Set `VITE_DEMO_MODE=true` and `VITE_API_URL=http://localhost:5000/api` in the frontend environment, then run `npm --prefix client run dev`. Use `CLIENT_URL=http://localhost:5173` and `NODE_ENV=development` for local testing. Do not start Redis or the worker.

Run backend tests with the existing isolated MongoDB and Redis fixtures for the normal regression, and the focused `npm --prefix server test -- tests/portfolio.test.js` for the Redis-free API.

## Hosted deployment

1. In Atlas, create an M0 free replica set in an available region, with a separate `invoice_recon_demo` database. Create a database-scoped read/write user and restrict its network access list to the outbound ranges shown in the Render service settings. Use the SRV driver connection string. Keep TLS verification enabled. Never connect this demo to a production database.
2. In Render, create a **Free** native Node.js web service. Choose the repository and approved branch, root directory `server`, build command `npm ci --omit=dev`, start command `npm start`, and health check `/api/health`. Render supplies `PORT`. Use Node.js 24 and set the following private runtime values. Generate a random JWT secret with at least 32 bytes. Leave `TRUST_PROXY` empty unless an explicit trusted proxy address is verified. Rate limiting uses the socket address by default.

   | Variable | Value |
   | --- | --- |
   | `NODE_ENV` | `production` |
   | `NODE_VERSION` | `24.13.1` |
   | `DEMO_MODE` | `true` |
   | `MONGO_URI` | Atlas SRV URI for the demo database |
   | `JWT_SECRET` | Private random signing key |
   | `JWT_EXPIRES_IN` | `1d` |
   | `CLIENT_URL` | Exact HTTPS production Vercel origin |
   | `ALLOW_SEED` | `false` |

3. In Vercel, choose Hobby, Vite, root directory `client`, install command `npm ci`, build command `npm run build`, output directory `dist`. Set `VITE_DEMO_MODE=true` and `VITE_API_URL=https://<render-host>/api`. Use the free Vercel hostname and set the exact origin in Render before testing registration. The rewrite allows direct navigation to React routes.
4. Use the free plans only. If account creation requires a card or a paid upgrade, stop there. Avoid auto-upgrades and external keep-alive traffic. Use the stable production URL for CORS. Vercel preview URLs require separately configured origins.
5. Verify `/api/health`, registration, authentication, tenant isolation, and the financial workflow below before sharing the link. Check memory and errors in Render. Free services may sleep and take about a minute to wake; the login page explains this and the frontend waits longer. Retry manually after a timeout and review current balances first. The application does not automatically replay writes.

## Recruiter dataset

Register a fresh account using a synthetic email and business name. Create customer **Northstar Studio**. Create and issue an invoice dated 2026-12-01, due 2026-12-31, quantity 1, unit price ₹10,000, tax 0. In Bank Import, download the sample portfolio CSV, preview and confirm. It contains two credits for ₹6,000 and ₹4,000. In Reconciliation, run the recent batch and choose the corresponding invoice. Confirm ₹6,000, then ₹4,000. Reverse the second allocation and compare the final ₹6,000 paid, ₹4,000 outstanding and ₹4,000 available to the audit and reports. Use a separate account or workspace for each reviewer. No shared passwords or real data.

## Mode differences

Portfolio mode runs the existing synchronous import and matching routes, with 64 KiB/100-row CSV limits, a five-credit matching limit and one in-flight expensive operation per API process. The backend enforces these limits after workspace authorization and the slot is released when processing ends, including failures. Duplicate CSV rows are protected by workspace references and fingerprints. Payment allocation idempotency and transactional balances retain their existing implementation. CSV confirmation writes rows incrementally, so a timeout may leave committed rows. Preview the unchanged CSV and retry to import remaining rows safely without duplicate financial effects.

The background job routes and queue probe are unavailable. Job history, worker progress, and automatic background retries are unavailable in portfolio mode. Atlas storage and connection limits, Render cold starts, and free service availability constrain this demo. The original Docker production configuration remains the default. Previously documented Windows startup and teammate Redis findings still apply to their respective environments.
