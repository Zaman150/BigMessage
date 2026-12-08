import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['@libsql/client', 'libsql'],
  // Migrations are applied at runtime on first request (see src/db/ready.ts), so ship them with every route.
  outputFileTracingIncludes: {
    '/*': ['./drizzle/**/*'],
    '/**/*': ['./drizzle/**/*'],
  },
};

export default nextConfig;
