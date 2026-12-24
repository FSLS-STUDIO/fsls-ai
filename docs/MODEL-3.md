# FSLS AI Model 3 development release

Branch: fsls-model-3. Production approval is required before deployment.

## Architecture and audit

The baseline is the Workers AI recovery on GitHub main. Nitro serves the React app and verifies Neon Auth sessions on protected routes. Neon holds account preferences, owner-scoped conversations, memory, usage reservations and founder audit records. The Worker uses its native AI binding for supported text and coding requests. Web, image and other external integrations retain their existing provider routes. Their operational status depends on the configured provider accounts.

The memory recovery requires opt-in, uses deterministic extraction for supported phrases and returns success from the write result. It retains one value per named category and up to 100 memories per account. Keyword-based retrieval can miss paraphrases. This branch keeps the existing isolation and explicit write confirmation. No migrations or credentials change.

FORGE currently validates proposed canvas files, relative paths and sizes. Persisted chat messages carry project snapshots. The browser preview and file export have narrower capabilities than an isolated server execution environment. There is no secure server execution workspace or durable coding job queue. Responses currently complete as whole turns before saving.

## Changes

- The Model 3 entrance checks authentication, account readiness, access to the chat and memory tables, and the presence of the Workers AI binding. It avoids paid inference probes and never returns credentials, private records or raw service errors. The progress display follows completed checks. Related stage labels share checks. Signed-in users can retry failures or enter when a check fails or takes too long. Guests can enter or sign in.
- The original chat interface remains the application behind the entrance. The entrance appears once per tab session and direct conversation links bypass it.
- RADAR interprets bounded public ADSB.lol lookups in the authenticated, metered chat path. It supports callsigns, tagged ICAO24 and registrations, selected airports, coordinates and WestJet filtering. It reports a bounded snapshot, source time and reported observation times. Unknown and stale positions are excluded. Positions are never estimated from track and speed.
- AERIS emphasizes general conversation, ATLAS evidence-based research, RADAR aviation data, VECTOR strategy and scenario planning, and FORGE software engineering. Existing selector labels and stored IDs remain compatible.

## Security notes

Startup uses existing authentication and checks only for the presence of owner-scoped data. RADAR builds paths from validated identifiers or numeric bounds, uses a fixed HTTPS host, rejects redirects and caps lookups at 50 NM and output at ten records. The existing admission gate controls request rate. Public ADS-B coverage can be irregular and is unsuitable for operational flight decisions. A public feed can impose its own availability, licensing and quota conditions.

## Verification and remaining work

All 41 Playwright tests passed. Both TypeScript checks, the production build, the AERIS checks, and the isolated Neon HTTP integration suite passed. Lint completed with eight warnings and zero errors. The live adapter query near YYC returned ten displayed, timestamped positions in a local smoke test. Browser and synthetic tests cover readiness states, safe display names, entry, memory phrase recognition and RADAR freshness. Profile and memory health probes establish database readability. Binding presence establishes routing configuration. Hosted inference availability still needs staging smoke checks.

Remaining Model 3 work includes a verified FSLS TRACK integration and historical feeds, an isolated FORGE execution workspace with durable jobs and progress, streamed responses, staging provider checks, and performance measurements under production-like load. The startup currently ships silent because the generated sound could not be materialized into the workspace.

## Deployment and rollback

1. Keep this branch off the production deployment branch until explicitly approved.
2. Build with the Cloudflare preset in staging. Verify the AI binding, Neon Auth origin, existing Neon schema, provider status and the target account's limits.
3. Check authenticated and guest boot, degraded mode and direct chat links. Run an opted-in save and recall across two testing chats. Run a multi-file FORGE task and verify RADAR time and fields against ADSB.lol.
4. After approval, release the tested commit through the normal deployment workflow. Monitor chat errors, startup readiness failures, latency and daily usage.
5. If recovery is required, restore the stable Worker version 28039fc7 or redeploy the baseline commit. No database rollback is necessary for these changes.
