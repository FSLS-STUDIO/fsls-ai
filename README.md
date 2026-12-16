# FSLS AI

A standalone customer chat for FSLS and general aviation questions. Customers sign in with a verified email to start chats and reopen their private history from another device.

## Server configuration

Set these in `.env.local` for development and in the hosting environment for production. **Do not use the `VITE_` prefix, paste secrets into chat, or commit the file.**

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Server-only Neon connection string, provided by the integration. |
| `NEON_AUTH_BASE_URL` | Hosted Neon Auth endpoint, provided by the integration. |
| `OPENAI_API_KEY` | Primary OpenAI project key. Enable billing for the project. |
| `GEMINI_API_KEY` | Optional Google AI Studio key for automatic Gemini fallback. At least one provider key is required. |
| `GEMINI_MODEL` | Optional Gemini model override. Defaults to `gemini-3.8-flash`. Use a model that supports image input and structured JSON output. |
| `OPENAI_MODEL_LOW` | Optional image-capable Responses API model for Low. Defaults to `gpt-6-luna`. |
| `OPENAI_MODEL_MEDIUM` | Optional model for Medium. Uses `OPENAI_MODEL` if set, otherwise defaults to `gpt-6.2-sol`. |
| `OPENAI_MODEL_HIGH` | Optional model for High. Defaults to `gpt-6.3-astra`. |
| `WIKIMEDIA_CONTACT` | Recommended public operator contact (website or email) for the Commons API User-Agent. |
| `FSLS_BUSINESS_FACTS` | Optional owner-approved company information, such as the official website, services, public contact details, and hours. Use plain text. Leave out confidential information. |

After changing local environment variables, restart the development preview so it loads them. Configure the production origin in Neon Auth’s trusted origins if required, and use HTTPS for the deployed site. The hosting environment needs the Nitro server as well as the React frontend. Apply the development schema changes, including `fsls_chat_images`, to the production Neon branch through the integration before releasing the app.

## Data and usage

Auto chooses Low for short questions, generally Medium for photo searches, images, or comparisons, and High for longer or explicitly detailed analysis. Model overrides must support image input and Responses API Structured Outputs. Low and Medium send less conversation context and allow shorter replies to reduce processing and OpenAI usage.

Customers can attach one JPG, PNG, or WebP per message, up to 12 MB before browser compression. Compressed images and completed exchanges are saved in Neon under the customer’s account. Deleting a conversation also deletes its images. The selected conversation context and relevant attachments are sent to OpenAI first, with response storage disabled (`store: false`). If OpenAI is unconfigured or unavailable (for example, rate-limited, out of quota, or timing out), and `GEMINI_API_KEY` is configured, that same context and attachments are sent to Google Gemini. Fallback does not retry safety refusals on another provider. Review Google’s Gemini API data terms for your billing plan before enabling fallback for customer conversations. Requests are capped per verified account (40 per UTC day); set project-level OpenAI billing alerts and monitor usage before making sign-up public.

For explicit aircraft photo requests, FSLS AI can look up a public aircraft subject on Wikimedia Commons. Images are shown with creator, license, and source-file links; the chat saves the embed metadata, not a copy of the Commons image. Highlight, comparison, and reference cards are also saved with the reply.

Aircraft answers are educational and not a substitute for official manuals or qualified personnel.
