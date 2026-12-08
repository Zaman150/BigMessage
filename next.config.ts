import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['@libsql/client', 'libsql'],
  // Lets you open the dev server as 127.0.0.1 too: a second "site" with its own cookies, handy for
  // signing in as two teammates in one browser to try calls and live messages.
  allowedDevOrigins: ['127.0.0.1'],
  // Migrations are applied at runtime on first request (see src/db/ready.ts), so ship them with every route.
  outputFileTracingIncludes: {
    '/*': ['./drizzle/**/*'],
    '/**/*': ['./drizzle/**/*'],
  },
};

export default nextConfig;
