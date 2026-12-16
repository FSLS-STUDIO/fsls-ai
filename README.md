# FSLS AI

A standalone customer chat for FSLS and general aviation questions. Customers sign in with a verified email to start chats and reopen their private history from another device.

## Server configuration

Set these in `.env.local` for development and in the hosting environment for production. **Do not use the `VITE_` prefix, paste secrets into chat, or commit the file.**

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Server-only Neon connection string, provided by the integration. |
| `NEON_AUTH_BASE_URL` | Hosted Neon Auth endpoint, provided by the integration. |
| `OPENAI_API_KEY` | Required project API key from OpenAI. Enable billing for the project. |
| `OPENAI_MODEL` | Optional Responses API model override. Defaults to `gpt-4.1-mini`. |
| `FSLS_BUSINESS_FACTS` | Optional owner-approved company information, such as the official website, services, public contact details, and hours. Use plain text. Leave out confidential information. Until supplied, the assistant is instructed to say it lacks verified company information. |

After changing local environment variables, restart the development preview so it loads them. Configure the production origin in Neon Auth’s trusted origins if required, and use HTTPS for the deployed site. The hosting environment needs the Nitro server as well as the React frontend. Apply the development schema changes to the production Neon branch through the integration before releasing the app.

## Data and usage

The current conversation context is sent to OpenAI for replies with response storage disabled (`store: false`). Completed exchanges are saved to Neon under the customer’s account. Auth is verified on the server, and every history query is scoped to the account. Requests are capped per verified account (40 per UTC day); set project-level OpenAI billing alerts and monitor usage before making sign-up public.

Aircraft answers are educational and not a substitute for official manuals or qualified personnel.
