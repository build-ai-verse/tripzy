import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // don't advertise the framework in response headers
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
};

export default nextConfig;
