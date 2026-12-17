# FSLS AI attribution and release review

Flight Simulation Live Intelligence Studio is an independent, student-led studio founded and led by Evan Deacon. FSLS develops the FSLS AI application, assistant instructions, integrations, and original branding. The foundation models are provided by third parties under their applicable terms. The project has no independently trained foundation weights.

| Assistant | Focus | Default generation and fallback |
| --- | --- | --- |
| AERIS 1 Lite | Aviation and cited research | Gemini Flash, then OpenAI, with optional hosted Llama |
| FORGE 1 | Software engineering and multi-file code | Claude Sonnet, then an available configured fallback |
| RADAR 1 Lite | Flight data interpretation | Gemini Flash, then OpenAI. No live flight feed |
| VECTOR 1 Lite | Simulation and virtual aircraft | Gemini Flash with medium reasoning for routine tasks, then OpenAI |
| ATLAS 1 Lite | Aerospace and technical research | OpenAI, then Gemini Flash |

Actual provider and server-selected model are recorded per generation. Source-backed web search is available in Chat and Web search for the four research assistants. The test suite validates routing and behavior using simulated provider responses. It is not a comparative benchmark of live answer quality.

## Licenses and review items

No root application license or NOTICE was found during this review. A public repository alone does not grant a general right to reuse the project. Confirm the scope of original FSLS materials and any contributor agreements before deciding whether to publish a source license.

- Hosted API access uses the operator's specific account, region, and terms. Confirm applicable commercial rights, prohibited uses, billing and required disclosures before commercial release. [OpenAI Services Agreement](https://openai.com/policies/services-agreement/) · [Anthropic Commercial Terms](https://www.anthropic.com/legal/commercial-terms) · [Gemini API Additional Terms](https://ai.google.dev/gemini-api/terms)
- Google Search grounding has additional display and use conditions. Confirm the required search suggestions, display and storage rules for the account and deployment. Source links shown by FSLS AI alone do not establish compliance with all grounding requirements.
- Optional hosted Llama use is subject to the applicable Cloudflare service terms and Meta license. Review attribution, use restrictions, large-scale commercial terms, and any distribution obligations before enabling or distributing model materials. [Llama 3.3 Community License](https://github.com/meta-llama/llama-models/blob/main/models/llama3_3/LICENSE)
- Direct installed package manifests list 67 MIT, five Apache-2.0, and one ISC dependency, including development dependencies. Review the full transitive lockfile and preserve applicable license and NOTICE texts for distributed bundles. This count is a manifest inventory.
- Commons image replies carry per-image credit and licenses. LDB models and liveries can come from external repositories. Review each asset, its repository, alterations and download rights independently before offering it as a commercial or redistributable asset. [FlightGear licensing](https://www.flightgear.org/about/license/)
- FAA, ICAO, IATA and NASA reference cards use short descriptions and source links. Public access alone does not establish redistribution or training rights. No new external datasets, provider outputs or foundation weights are included for training.

Roll back through Cloudflare Deployments to the preceding version if production checks fail. This release uses existing owner-scoped conversations and atomic usage limits. It adds no database tables.
