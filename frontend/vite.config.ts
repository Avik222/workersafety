import basicSsl from "@vitejs/plugin-basic-ssl";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const env =
  (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env ?? {};
const proxyTarget = env.VITE_PROXY_TARGET || "http://127.0.0.1:8000";

export default defineConfig(({ mode }) => {
  const useHttps = env.VITE_HTTPS === "1" || mode === "phone";
  return {
    plugins: [react(), ...(useHttps ? [basicSsl()] : [])],
    server: {
      proxy: {
        "/api": {
          target: proxyTarget,
          changeOrigin: true,
          ws: true,
        },
      },
    },
    build: {
      rollupOptions: {
        input: {
          main: "index.html",
          worker: "worker.html",
        },
      },
    },
    test: {
      environment: "jsdom",
    },
  };
});
