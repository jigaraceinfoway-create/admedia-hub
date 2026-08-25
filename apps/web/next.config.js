const path = require('node:path');

/**
 * `standalone` output is required by Dockerfile.web's runner stage.
 *
 * outputFileTracingRoot must point at the workspace root or the standalone
 * bundle silently omits workspace packages like @app/types. On Next 14 it lives
 * under `experimental`; it was promoted to a top-level key in Next 15, so move
 * it when upgrading. Dockerfile.web's header comment shows the Next 15 form.
 */
/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  experimental: {
    outputFileTracingRoot: path.join(__dirname, '../../'),
  },
  reactStrictMode: true,
  poweredByHeader: false,
};

module.exports = nextConfig;
