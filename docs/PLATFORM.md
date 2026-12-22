# FSLS AI 2 — Advanced Intelligence & Platform Control

Developed by Flight Simulation Live Intelligence Studio. This release updates the orchestration and interface around hosted foundation models. It adds no model weights and creates no payment flow.

## Install

Keep DATABASE_URL, NEON_AUTH_BASE_URL and the existing server provider credentials. Set FSLS_FOUNDER_ID to exactly one verified Neon Auth user UUID in the production Worker runtime. An empty value disables the Control Center. No email, name, request field or Neon role grants privileges. Do not publish credentials in Git or client variables.

Use the production branch that contains both Neon Auth and the existing public chat tables. Run node --env-file=.env.local scripts/platform.cjs install once with the private database owner connection, or execute scripts/platform.sql inside one transaction and add the two account and usage backfill inserts from the installer before committing. Never run installation twice. It adds only the private fsls2 schema with accounts, events, settings and audit, owner-only access and invoker functions. Existing conversations and images stay in place. The current day's old usage transfers into the ledger. Account entries are also created at first authenticated use. Only deploy the new application after the migration. A code rollback can restore the previous Worker, but usage in the new ledger will not be mirrored to the older counter.

## Operation

Open Account → Usage to request Pro, or Account → Control Center as the founder to approve, reject, extend, revoke, reset, suspend or change allowances. The founder is the only Administrator in this release. Expiration is evaluated against database time. The plan decision and expiry date are logged on assignment. No recurring charges or automatic subscription activation. New accounts receive Free. The verified founder retains finite limits and the same global safeguards.

Under Configuration, edit validated JSON, confirm publication, and restore an earlier version if needed. Defaults are operational starting points, adjustable without source edits. The base is 40 saved messages, two seconds between requests and one active request. Pro and Administrator default to 100 messages and five deep requests. Reset defaults to UTC hour 0. Set zone to an IANA zone and hour to an integer from 0 to 23. Plan and account overrides replace individual global fields. Per-assistant limits apply in addition. A hard ceiling of 30 attempts per minute remains. Zero disables a metered capability. The long allowance applies to conversations over 48,000 characters. Deep research consumes two searches and one deep allowance. Assistant keys are auto, aeris, forge, radar, vector and atlas. For example:

```json
{"forge":{"enabled":true,"premium":false,"fallback":true,"provider":"auto","maxLevel":"high","limits":{"coding":20}}}
```

Use gemini or openai for research, and optionally claude for FORGE. Existing environment model overrides remain server-only. Routine requests may prefer the fastest successful provider after three samples in 15 minutes. Advanced AERIS can prefer OpenAI for premium plans. Research uses cited web results and rejects invalid or insecure citation links. A second research pass is optional. The catalog and LDB remain available. RADAR cannot observe live positions. FORGE inspects provided canvas files, language extensions and manifest conflicts. It cannot access arbitrary repositories, execute server code or deploy.

Maintenance and assistant switches block new work while history remains readable. Announcement text is public to signed-in users. The settings page manages a local-to-FSLS profile, avatar initials, response preferences, appearance and sidebar privacy. Session management beyond sign-out, password changes, MFA, security notifications, profile photo upload, account deletion, cross-chat memory and general document processing remain unavailable. Attachments are currently images. Export and deletion are per conversation.

## Accounting and limits

A server reservation serializes admission against current settings, counts in-flight work and deduplicates each user/request UUID. A successful atomic chat save settles the hold. Errors release customer usage. Abandoned holds stop counting after ten minutes. Provider-reported token counts replace conservative planning estimates when received. Token budgets are admission controls. Model retries, tool use or provider-specific tokenization can exceed a reservation. No hard provider invoice limit is implied.

Costs are unpriced by default. Set each active assistant's reserveMicros to a conservative whole number of millionths of USD per turn including retries. Set alertMicros for a dashboard alert and dailyMicros for a platform reservation cap. Zero stops new work. An active cap blocks unpriced traffic until configured and the next reset if unpriced events already exist. Failed attempts retain spending reservations. Invoice reconciliation, exact per-attempt billing and provider incident feeds remain external. Use provider-side billing safeguards too. Telemetry groups by serving provider, plan, assistant and outcome. The dashboard counts enrolled profiles and accounts with saved usage. Audit shows the latest 100 actions. Stored profiles, history and usage have no automatic purge job.

## Verification

Run TypeScript for tsconfig.app.json and tsconfig.node.json, npm run lint, npm run build, node scripts/aeris-check.cjs and Playwright with playwright-dyad.config.ts against the built app. The database checks use node --env-file=.env.local scripts/platform.cjs test and node --env-file=.env.local scripts/platform-http.cjs. Both create isolated random schemas. The latter uses synthetic authentication, no live provider credentials, and a temporary copy of the built server. The release run passed both type checks, 35 Playwright tests, the catalog checks and both database suites. Lint completed with nine warnings. These checks do not measure live inference quality or billing accuracy.

The 12 synthetic live content checks in scripts/evolution-eval.cjs passed on both generations using Gemini and OpenAI. Generation 2 median time was 11.11 seconds versus 10.63 seconds in the prior release sample. This runner calls the assistant engines directly and does not benchmark the new HTTP dispatcher. Claude and two-pass search used simulated responses in automated tests.
