import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Single-user app that runs on localhost; no telemetry-style extras needed.
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
