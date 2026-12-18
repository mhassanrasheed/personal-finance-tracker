import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Single-user app that runs on localhost; no telemetry-style extras needed.
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    // Bank CSV exports can be a few MB; the default limit for form uploads is 1 MB.
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
