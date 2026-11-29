import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Hidden so it never covers the phone tab bar during demos; errors still show.
  devIndicators: false,
  // The server creates its own tables on first start, so ship the migration files with the API routes.
  outputFileTracingIncludes: { "/api/**": ["./supabase/migrations/*.sql"] },
  // In development only: on every page load, tell the browser to drop cached JS and remove any
  // service worker / Cache Storage left on localhost by another project, so a demo machine never
  // runs stale chunks. ReStocka keeps nothing in browser storage. Production is untouched.
  async headers() {
    if (process.env.NODE_ENV !== "development") return [];
    return [
      {
        source: "/((?!_next|api).*)",
        headers: [{ key: "Clear-Site-Data", value: '"cache", "storage"' }],
      },
    ];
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
};

export default nextConfig;
