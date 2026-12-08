import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import process from "node:process";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

// Cloudflare Web Analytics. The token upstream hard-coded here reported
// into THEIR analytics account, so it is now read from the environment and
// the beacon is omitted entirely when unset.
const beaconToken = process.env.REHOBOAM_CF_BEACON_TOKEN ?? "";
const hasBeacon = beaconToken !== "";

const cloudflareAnalytics = (): Plugin => ({
  name: "cloudflare-analytics",
  transformIndexHtml: {
    order: "post",
    handler: (_, ctx) =>
      ctx.bundle && hasBeacon
        ? [
            {
              tag: "script",
              attrs: {
                defer: true,
                src: "https://static.cloudflareinsights.com/beacon.min.js",
                "data-cf-beacon": `{"token": "${beaconToken}"}`,
              },
              injectTo: "body",
            },
          ]
        : [],
  },
});

// Optional local TLS for LAN access. Point REHOBOAM_CERT_DIR at a directory
// OUTSIDE this repository containing rehoboam-key.pem and rehoboam-cert.pem.
// Left unset, dev and preview stay on plain HTTP, so CI and the Cloudflare
// build are unaffected and no certificate is needed to run normally.
const certDir = process.env.REHOBOAM_CERT_DIR ?? "";
const hasCert = certDir !== "";
const https = hasCert
  ? {
      key: readFileSync(`${certDir}/rehoboam-key.pem`),
      cert: readFileSync(`${certDir}/rehoboam-cert.pem`),
    }
  : undefined;

// Shared by dev and preview: preview.proxy is a separate option, so a built
// bundle served by `vite preview` would otherwise 404 on every /api call.
const proxy = {
  "/api": {
    target: "http://localhost:3001",
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [react(), cloudflareAnalytics()],
  resolve: { tsconfigPaths: true },
  server: { https, proxy },
  preview: { https, proxy },
});
