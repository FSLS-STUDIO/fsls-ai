import { defineConfig } from "nitro";

export default defineConfig({
  cloudflare: { wrangler: { ai: { binding: 'AI' } } },
  serverDir: "./server",
});
