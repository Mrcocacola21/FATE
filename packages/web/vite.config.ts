import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      // The browser ships Ukrainian and English and fetches the other languages when chosen;
      // tests and Node tools read every locale at once from localeData.ts.
      {
        find: /^\.\/localeData$/,
        replacement: fileURLToPath(new URL("./src/i18n/localeData.browser.ts", import.meta.url)),
      },
    ],
  },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.VITE_PORT ?? 5173),
    strictPort: false,
  },
});
