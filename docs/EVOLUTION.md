# Intelligence Evolution 1.0

The five assistants use hosted inference. This release changes server orchestration, context selection, validation and inference budgets. It adds no trained weights, database migrations, automatic repository operations or new credentials.

## Serving policy

The chat request now accepts 16,000 characters, up from 4,000. Within one owner-scoped thread, the server ranks whole exchanges using the latest turn, opening brief, recent turns, term overlap and constraints. It retains up to 48,000 characters for routine work and 80,000 for complex work. These are application limits, separate from provider token windows. Very large exchanges may be omitted. Canvas files are passed separately. Web mode uses a smaller context of recent user questions. Existing complete-response persistence and usage limits remain in place.

| Assistant | Normal provider order | New behavior |
|---|---|---|
| AERIS 1 | Gemini, OpenAI, optional Llama | Multi-step synthesis, pooled rates and dynamic pressure checks, source comparison |
| FORGE 1 | Claude, OpenAI, Gemini, at most two configured attempts | Inspect dependencies, review patches, keep user edits and test project invariants |
| RADAR 1 | Gemini, OpenAI, optional Llama | Historical UTC altitude deltas and track caveats. No live feed |
| VECTOR 1 | Gemini, OpenAI, optional Llama | CPU/GPU frame estimates, controlled experiments and numerical convergence checks |
| ATLAS 1 | OpenAI, Gemini, optional Llama | At least medium analysis, dynamic pressure checks and scale reasoning |

Research defaults remain gemini-3.8-flash and gpt-6-luna, gpt-6.2-sol or gpt-6.3-astra by tier. The research output caps rise from 850/1550/4000 to 1024/2400/6000 tokens. Complex requests allow 55 seconds per primary attempt versus 30 for routine work. GPT-6 high-tier effort moves from low to medium. Gemini Flash uses the selected reasoning tier with a medium floor for VECTOR. The optional Llama fallback uses 1000/2400 tokens. Search also recognizes source requests and respects common offline instructions in Chat. Explicit Web mode forces search. Existing citation checks still apply. Computed evidence goes into generation instructions and does not guarantee the final answer agrees.

FORGE retains claude-sonnet-5-5, gpt-5.3-codex and gemini-3.8-flash with the existing environment overrides. Deep caps increase from 16k to 20k for Claude and 24k to 28k for the others. Codex uses medium/high effort for routine/deep work instead of low/medium. Provider sampling defaults remain unchanged. Higher caps and effort may increase cost and latency. No exact billing comparison was available.

The saved conversation supplies the latest canvas, up to 24 files and 180,000 characters. FORGE maps common JS/TS imports, external module names and tests, then compares unresolved paths and strict JSON warnings before and after merging. These are heuristic checks. Aliases, generated modules, comments and alternate resolvers can produce false positives. Explicit read-only instructions such as “review only” suppress generated edits. Manual changes included with a successful review can still be saved. No server-side compilation or execution takes place.

## Evaluation

Run node scripts/aeris-check.cjs and the Playwright suite against the local Nitro build. For paid synthetic inference set FSLS_LIVE_EVAL=yes and run node --env-file=.env.local scripts/evolution-eval.cjs with an optional checkout directory. FSLS_CASE filters task names. The script uses configured keys and logs synthetic responses, never executes generated code. Keep outputs local.

Compared with 73d74e6, live content checks passed 10/12 before, 11/12 on the first revision and 12/12 on the final run. AERIS improved from 2/3 to 3/3 on the retained identifier. RADAR improved from 1/2 to 2/2 on historical samples. FORGE held 3/3, VECTOR and ATLAS held 2/2 each on the final run. VECTOR missed a convergence check on the intermediate version and was revised before rerunning. Median per-case time rose from 7.96 to 10.63 seconds, including a near-instant baseline refusal. Runs used batches of up to three. Two baseline FORGE cases were repeated because the temporary results file was incomplete. The synthesis matcher accepts both 60 and 60.0 percent. Read-only reviews allow an identical saved snapshot.

These are small, stochastic, pattern-based checks with spot review, not an independent benchmark. Gemini and OpenAI were exercised live, including Codex for FORGE. Claude, hosted Llama and search fallback were tested through mocks. Production quotas, billing, live web quality and real generated project builds were not measured.
