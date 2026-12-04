# ASH Decision Intelligence

A working executive dashboard for ASH Staging, built around contract intake, staging delivery, finance and inventory. Vanilla JavaScript client, Node.js Vercel Functions, read-only Asana API integration and a grounded AI analyst through Vercel AI Gateway.

## Run

Use Node.js 24. There are no application dependencies.

```sh
npm test
npm run build
npm run dev
```

Create an ignored `.env.local` from `.env.example`. Set a random `APP_SESSION_SECRET` of at least 32 characters. Use the SAME value on Vercel; it decrypts the packaged historical snapshot and encrypts browser sessions. Never commit or share that value. The configured snapshot cannot be decrypted with a new key; re-encrypt it before rotating the key.

## Data sources

- **Illustrative demo:** invented public examples; no client source records are embedded in client assets.
- **Live Asana:** current reads from an allowlist of five ASH demo projects in the Timesheets workspace. Refresh every 60 seconds while visible, with a per-credential server cache. This is the curated demo subset, not the full source export.
- **Supplied export snapshot:** full historical invoice/asset exports. Encrypted AES-256-GCM at rest in `server-data/export-snapshot.enc`; authenticated API only. The plaintext export and credentials are not in this public repository.

To connect, open **Connect Asana** on the deployed site and enter a personal access token directly into its secure form. It must belong to an account with access to the ASH Finance and Inventory projects. Private Intake/Executive/Delivery projects the account cannot read are reported as access warnings. The token is validated with Asana, encrypted in an HttpOnly, SameSite=Strict cookie (Secure on Vercel), and expires after eight hours. It is not stored in localStorage, logged or returned by the API. Disconnect clears the session and its cache. The app does not write to Asana.

The hosted app cannot reuse the ChatGPT connector credential. Site setup therefore requires this separate connection step.

## Business process

Contract intake tracks a request through qualification, scope, commercial review, signature and handoff. One intake task remains as the contract/job record. Signed documents remain in Box and deal data in HubSpot. A signed, validated handoff creates/links a separate staging delivery project and establishes its Job Code. Finance creates distinct invoice/bill records for billing events; Inventory owns asset records. Dispatch waits for finance readiness approval and verified stock. Installation and handover lead to payment reconciliation, extension or return.

The dashboard reads the workflow already configured in Asana. It does not automatically provision delivery projects, book inventory, send client messages, sign contracts or execute payments.

## Calculations and provenance

- Financial totals use invoice/bill records and their financial status, not delivery task completion.
- Review/approval exposure is a separate reference field and never added to invoice totals.
- Contract value is distinct from invoice amount, recognized revenue and cash received.
- Source invoice face values do not establish a remaining balance after partial payments.
- Assets are deduplicated by asset ID. Historical job links are not current placement; costs across jobs are not additive.
- Cash, escrow, monthly revenue/expenses and depreciation are clearly labelled sample planning assumptions.
- Aging uses the selected source date; live mode uses the Edmonton calendar date. Refresh errors retain and visibly mark the last successful dataset, without silently falling back to sample values.

## AI

`/api/ask` sends calculated metrics, provenance warnings and a bounded selection of relevant records to Vercel AI Gateway. The response is plain text plus citations selected only from the supplied evidence IDs. Client rendering escapes model/user text. The analyst is read-only and cannot take financial or workflow actions.

Default model: `openai/gpt-5-mini`, verified against the live Gateway catalog during setup. Override with `AI_GATEWAY_MODEL`. Vercel invocation OIDC authenticates Gateway requests; no provider key is committed. Local AI optionally uses `AI_GATEWAY_API_KEY`. The team needs available Gateway credits/account verification. Provider or budget errors are shown honestly; no prepared answer is presented as a model result.

The AI route requires a connected Asana session and has a best-effort, per-instance hourly limit. Production multi-user rollout should use durable rate limits, managed OAuth and an approved data-retention policy. Conversation history is held in the page only.

## Deploy

Connect this repository to Vercel, choose Other/no framework, Node.js 24, build command `npm run build`, output `public`. Set `APP_SESSION_SECRET` and `AI_GATEWAY_MODEL`; enable Vercel project OIDC. `vercel.json` bundles the encrypted snapshot only into server functions. Public pages expose the shell and invented demo mode; workspace/export routes require the valid Asana session. No secret belongs in a `PUBLIC_` or `VITE_` environment variable.

After deployment, connect Asana, verify refreshed values and one AI question, then demonstrate a field change in Asana appearing after refresh. UI, fixture and API tests do not substitute for that credential-dependent check.

## Cash movements, collection status and project margins

Cash & collections includes six distinct invoice status count cards (Paid, Past due, Awaiting due, Draft, Review/requested and Void), scoped by AR/AP. Cards include missing-amount invoices, exclude non-invoice review exposure, and filter the register.

The six-month cash chart accepts explicit `cashMovements` records (`id`, `invoiceId`, `job`, `date`, positive `amount`, `direction` AR/AP). It deduplicates movement IDs and supports multiple payments against one invoice. Without a ledger it uses paid invoice amounts and paid dates, explicitly labelled **Paid invoice proxy**; this does not establish bank cash or partial-payment amounts. Live Asana can read **Payment amount (USD)** and **Payment date** task fields, falling back to the supplied paid-date note. Invalid, missing or future dates are excluded and counted. Month drilldowns show the supporting records.

Project margins is a dedicated view, keyed by Job Code. One delivery baseline task per job supplies number fields **Project revenue (USD)**, **Project direct cost (USD)** and **Margin target (%)**. Gross profit = revenue minus direct cost; gross margin = gross profit / revenue. Missing or conflicting baselines stay unknown; zero revenue has no margin percentage. Complete recorded margins and labelled sample estimates have separate weighted summaries. The Westbrook demo uses a labelled sample baseline until recorded fields are populated. Direct costs should include the agreed labor, freight, installation, rental allocation and supplies; contract values, AP balances and asset acquisition costs are not substituted. Click each project for its input breakdown and target gap.
