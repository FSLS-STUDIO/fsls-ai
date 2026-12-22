# FSLS AERIS

Aviation Expertise, Research & Intelligence System is an FSLS-owned retrieval and chat prototype. AERIS 2 uses the configured Gemini provider for everyday replies, then OpenAI if needed. The optional Meta Llama 3.3 70B fallback uses Cloudflare Workers AI. FSLS owns the application and its original knowledge records. This release contains no FSLS-trained weights.

## Architecture and activation

Select **AERIS 2** in Chat or Web search. Explicit requests to search and common time-sensitive terms trigger provider-backed search. Web search mode forces cited search, with Gemini first and OpenAI as fallback. The existing Nitro API verifies the user's Neon session and email, checks request origin, and scopes history to the owner. AERIS uses the FSLS AI 2 plan ledger. Free defaults to 40 saved messages per UTC day with a two-second cooldown. See PLATFORM.md. Its text-only route shares the existing conversation response and saves each completed turn once. Gemini, OpenAI and Claude keep their own routes.

AERIS uses the existing server-side Gemini and OpenAI keys to answer and search. Without those keys, it can still surface catalog matches. To enable the optional Llama generation fallback, set the following in the production Worker's **Runtime variables and secrets**.

- `AERIS_CF_ACCOUNT_ID` holds the Workers AI account ID.
- `AERIS_CF_API_TOKEN` is a secret with Workers AI read and run access scoped to that account. Check the exact permissions in the Cloudflare console for the Workers AI REST endpoint.

Never commit either runtime value or prefix the token with `VITE_`. Review billed usage in Workers AI and app attempts in the existing chat usage table. Requests use the fixed account endpoint and never follow redirects. The configured generation or search provider sees the public references and bounded conversation text when enabled.

The chat endpoint currently returns a complete conversation after an atomic save. Streaming is deferred until the client can show an unsaved draft, handle cancellation, and confirm the persisted turn without duplicate writes. The foundation call and retrieval are separate from persistence so that a later streaming transport can reuse both.

## Dataset and provenance

| Collection | Source | Coverage |
| --- | --- | --- |
| FSLS public | Owner's project brief and existing app features | Studio, TRACK, LDB, AERIS |
| LDB directory | Existing FSLS catalog snapshot | Simulator mappings and directory metadata |
| Public aviation | FAA, ICAO, Boeing and Airbus | ADS-B, designators, airport data and manufacturer planning references |

Public references are short original summaries with source links. No manuals, specs tables, provider outputs, customer chats or private docs are imported as training data. Treat FAA airport references as U.S.-specific. Check the original source and revision for current information. TRACK coverage, interfaces and rates need approved records. The prototype refuses numerical aviation and live-data requests that the catalog cannot verify. Text generation is probabilistic and requires evaluation before operational use.

The two public stores are loaded separately and searched locally by keywords. Short follow-ups may use the prior user question to recover context. The UI attributes the assistant to AERIS and the server appends the actual retrieved notes. Any future private FSLS store needs a distinct staff authorization policy and server-side filtering before retrieval. Keep private material out of the public JSON files.

## Evaluation and training

Local regression checks exercise source matching, unverified specifications, LDB mappings, general generation, history, failure fallback and credential containment. Run them with `node scripts/aeris-check.cjs`. Hosted generation quality and an authenticated production smoke test are pending.

Before wider release, test on held-out FSLS questions, variants with similar names, outdated airport data, generic questions, disagreements between sources, and prompts that request private knowledge. Score citation support, abstention, outline factual corrections, latency and cost by version. Keep test data separated from training data.

ChatGPT assisted with this implementation. Claude and Gemini can help review design, data and evaluations as separate assistants. No calls using production credentials or provider-output training datasets were made for this prototype. Record source permissions and intended use per dataset before collection or training. Review the model license, service terms and data permissions before hosting or fine-tuning. Phase 7 is research, with zero training runs and no owned weights to report.

- [Cloudflare Workers AI model documentation](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/)
- [Llama 3.3 Community License](https://github.com/meta-llama/llama-models/blob/main/models/llama3_3/LICENSE)
