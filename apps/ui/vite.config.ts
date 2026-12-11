import react from "@vitejs/plugin-react";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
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

// The API origin has to appear in the CSP's connect-src or the browser
// refuses the fetch before it is ever sent. CORS on the worker is not
// enough: the two controls are independent, and only a real browser
// enforces CSP, so no amount of curl or fetch checking reveals this.
//
// public/_headers is copied verbatim into the bundle, so the origin is
// substituted here rather than committed, for the same reason it is a
// repository variable and not a literal: it carries the account's
// workers.dev subdomain. Unset, the placeholder is removed and connect-src
// stays at 'self', which is what dev and a shared-hostname deployment want.
const CSP_API_PLACEHOLDER = "__API_ORIGIN__";
const apiOrigin = process.env.VITE_API_BASE ?? "";

const apiOriginCsp = (): Plugin => ({
  name: "api-origin-csp",
  // closeBundle, not writeBundle: the public directory is copied as the
  // bundle is written, so an earlier hook would be overwritten by the copy.
  closeBundle: () => {
    const headers = "dist/_headers";

    if (!existsSync(headers)) {
      return;
    }

    const contents = readFileSync(headers, "utf8");

    writeFileSync(
      headers,
      contents.replace(
        apiOrigin === "" ? ` ${CSP_API_PLACEHOLDER}` : CSP_API_PLACEHOLDER,
        apiOrigin
      ),
      "utf8"
    );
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
  plugins: [react(), cloudflareAnalytics(), apiOriginCsp()],
  resolve: { tsconfigPaths: true },
  server: { https, proxy },
  preview: { https, proxy },
});
