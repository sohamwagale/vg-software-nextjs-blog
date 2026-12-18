import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
    serverActions: {
      bodySizeLimit: "5mb",
    },
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    dangerouslyAllowLocalIP: true,
    remotePatterns: [
      {
        hostname: "127.0.0.1",
        protocol: "http",
        port: "3210",
      },
      {
        hostname: "*",
        protocol: "https",
        port: "",
      },
      {
        hostname: "images.unsplash.com",
        protocol: "https",
        port: "",
      },
      {
        hostname: "images8.alphacoders.com",
        protocol: "https",
        port: "",
      },
      {
        hostname: "grateful-mosquito-699.convex.cloud",
        protocol: "https",
        port: "",
      },
      {
        hostname: "*.convex.cloud",
        protocol: "https",
        port: "",
      },
      {
        hostname: "modest-cow-230.convex.cloud",
        protocol: "https",
        port: "",
      },
      {
        hostname: "lovable-bloodhound-237.convex.cloud",
        protocol: "https",
        port: "",
      },
    ],
  },
};

export default nextConfig;

