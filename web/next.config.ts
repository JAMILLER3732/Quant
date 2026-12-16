import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The vault setup route creates the database tables from schema.sql on
  // first run; make sure that file is deployed with it.
  outputFileTracingIncludes: {
    "/api/vault/auth/setup": ["./src/lib/db/schema.sql"],
  },
};

export default nextConfig;
