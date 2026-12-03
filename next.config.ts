import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // La app es 100% dinámica (datos de Supabase por request, auth), así que
  // desactivamos Cache Components en vez de envolver cada página en Suspense.
  cacheComponents: false,
  experimental: {
    serverActions: {
      // Las fotos de productos nuevos se suben de a una (hasta 10 MB cada una).
      bodySizeLimit: "11mb",
    },
  },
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
