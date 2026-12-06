import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Screens are per-user. Cache Components stay off until a public shell is worth prerendering.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
