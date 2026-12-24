import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const productVersion = readFileSync(new URL("../../VERSION", import.meta.url), "utf8").trim();

// WARNING: port forwarders only see servers bound to every interface, so cloud sessions set TMTERMINAL_DEV_HOST=0.0.0.0.
const devServerHost = process.env.TMTERMINAL_DEV_HOST?.trim() || "127.0.0.1";

// WARNING: a forwarded request carries the forwarder's own Host, which Vite blocks by default.
const loopbackDevHosts = new Set(["127.0.0.1", "::1", "localhost"]);
const forwardedDevServer = !loopbackDevHosts.has(devServerHost);

export default defineConfig(({ command }) => {
  const apiPort = process.env.TMTERMINAL_API_PORT?.trim();
  if (command === "serve" && !apiPort) {
    throw new Error("TMTERMINAL_API_PORT is required; set it with dev-port 1");
  }

  return {
    define: {
      __TMTERMINAL_VERSION__: JSON.stringify(productVersion),
    },
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    server: apiPort
      ? {
          ...(forwardedDevServer ? { allowedHosts: true as const } : {}),
          host: devServerHost,
          proxy: {
            "/api": `http://127.0.0.1:${apiPort}`,
            "/docs": "http://127.0.0.1:5174",
          },
        }
      : undefined,
  };
});
