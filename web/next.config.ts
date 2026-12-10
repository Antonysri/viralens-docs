import type { NextConfig } from "next";

const config: NextConfig = {
  experimental: {
    proxyTimeout: 120_000,
  },
  async rewrites() {
    const api = process.env.API_URL ?? "http://api:4000";
    return [{ source: "/api/:path*", destination: `${api}/:path*` }];
  },
};

export default config;
