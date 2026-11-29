import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // La app es 100% dinámica (datos de Supabase por request, auth), así que
  // desactivamos Cache Components en vez de envolver cada página en Suspense.
  cacheComponents: false,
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
