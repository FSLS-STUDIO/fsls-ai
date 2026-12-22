# FSLS FORGE 2

FSLS FORGE 2 is the Software Engineering & Development Intelligence assistant developed by Evan Deacon and Flight Simulation Live Intelligence Studio. Choose it in Chat or Code. It can review, debug, plan or generate multi-file changes against the existing canvas and conversation. To review an external repository, paste the relevant files and errors. The application does not execute arbitrary server-side code or fetch repositories.

## Providers

Routine requests can take an efficient route or the fastest recently healthy route. Claude Sonnet 5.5 is the default for demanding coding because it supports structured responses, adaptive reasoning and a middle-tier price. The alternatives are OpenAI GPT-5.3-Codex, built for software engineering, and Gemini 3.8 Flash as a lower-latency option. The server tries at most two configured providers per attempt. Explicit refusals end the attempt. Set `FORGE_PROVIDER` to `claude`, `openai` or `gemini` and optionally set `FORGE_MODEL` to an ID on that provider that supports structured generation. A model override applies only to the preferred provider. Existing runtime provider secrets apply.

- [Claude Sonnet 5.5 capabilities and pricing](https://platform.claude.com/docs/en/models/sonnet-5-5/overview)
- [OpenAI GPT-5.3-Codex documentation](https://developers.openai.com/api/docs/models/gpt-5.3-codex)

FORGE accepts complete changes to new or changed files. It preserves untouched files and validates paths, duplicate names, file counts and sizes before merging. Its instructions cover debugging, API and database design, defensive security, accessibility, testing and regression analysis. Model responses are suggestions. Review the changes and run the project's tests before use.

## Runtime identity

The shared server identity supplies the product, owner, specialization, provider and exact requested model ID to each provider call. New replies record the successful provider and model with the conversation. Catalog-only replies have no generation metadata. Old conversation turns remain readable without it. A narrow set of identity questions uses that server-side information to produce the answer. FORGE and AERIS are FSLS applications built on separately developed model foundations.

An AERIS 2 answer identifying Gemini was consistent with the old production Gemini-first routing. Llama was an optional third generation route and had separate Workers AI settings. Without stored runtime metadata there is no way to prove which model generated an older individual message.

## Regression checks

Run `node scripts/aeris-check.cjs` and `npm test` with a running test app. Provider tests use simulated HTTP responses and do not use production credentials. Verify the release with authenticated Chat and Code requests when account quota permits.
