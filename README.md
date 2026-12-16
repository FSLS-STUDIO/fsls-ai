# FSLS AI

A standalone customer chat for FSLS and general aviation questions. Customers sign in with a verified email to start chats and reopen their private history from another device.

## Server configuration

Set these in `.env.local` for development and in the hosting environment for production. **Do not use the `VITE_` prefix, paste secrets into chat, or commit the file.**

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Server-only Neon connection string, provided by the integration. |
| `NEON_AUTH_BASE_URL` | Hosted Neon Auth endpoint, provided by the integration. |
| `OPENAI_API_KEY` | Required project API key from OpenAI. Enable billing for the project. |
| `OPENAI_MODEL_LOW` | Optional image-capable Responses API model for Low. Defaults to `gpt-4.1-nano`. |
| `OPENAI_MODEL_MEDIUM` | Optional model for Medium. Uses `OPENAI_MODEL` if set, otherwise defaults to `gpt-4.1-mini`. |
| `OPENAI_MODEL_HIGH` | Optional model for High. Defaults to `gpt-4.1`. |
| `FSLS_BUSINESS_FACTS` | Optional owner-approved company information, such as the official website, services, public contact details, and hours. Use plain text. Leave out confidential information. |

After changing local environment variables, restart the development preview so it loads them. Configure the production origin in Neon Auth’s trusted origins if required, and use HTTPS for the deployed site. The hosting environment needs the Nitro server as well as the React frontend. Apply the development schema changes, including `fsls_chat_images`, to the production Neon branch through the integration before releasing the app.

## Data and usage

Auto chooses Low for short questions, generally Medium for images or comparisons, and High for longer or explicitly detailed analysis. Low and Medium send less conversation context and allow shorter replies to reduce processing and OpenAI usage.

Customers can attach one JPG, PNG, or WebP per message, up to 12 MB before browser compression. Compressed images and completed exchanges are saved in Neon under the customer’s account. Deleting a conversation also deletes its images. The selected conversation context and relevant attachments are sent to OpenAI for the reply with response storage disabled (`store: false`). Requests are capped per verified account (40 per UTC day); set project-level OpenAI billing alerts and monitor usage before making sign-up public.

Aircraft answers are educational and not a substitute for official manuals or qualified personnel.
