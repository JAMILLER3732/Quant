import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vault routes create missing database tables from schema.sql on first use
  // (lib/vault/bootstrap.ts); make sure that file is deployed with them.
  outputFileTracingIncludes: {
    "/api/vault/**/*": ["./src/lib/db/schema.sql"],
    "/vault/**/*": ["./src/lib/db/schema.sql"],
    // the Morphe log page's download builds the extension from these files
    "/api/vault/morphe/extension": ["./morphe-extension/**/*"],
  },
};

export default nextConfig;
