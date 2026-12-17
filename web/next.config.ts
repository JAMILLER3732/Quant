import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vault routes create missing database tables from schema.sql on first use
  // (lib/vault/bootstrap.ts); make sure that file is deployed with them.
  outputFileTracingIncludes: {
    "/api/vault/**/*": ["./src/lib/db/schema.sql"],
    "/vault/**/*": ["./src/lib/db/schema.sql"],
  },
};

export default nextConfig;
