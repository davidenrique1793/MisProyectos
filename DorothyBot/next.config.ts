import path from 'node:path';
import type { NextConfig } from 'next';

function getSupabaseRemotePatterns(): NonNullable<NextConfig['images']>['remotePatterns'] {
  const patterns: NonNullable<NextConfig['images']>['remotePatterns'] = [
    {
      protocol: 'https',
      hostname: '**.supabase.co',
      pathname: '/storage/v1/object/public/catalog-images/**',
    },
  ];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseUrl) {
    try {
      const parsed = new URL(supabaseUrl);
      patterns.push({
        protocol: parsed.protocol === 'http:' ? 'http' : 'https',
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        pathname: '/storage/v1/object/public/catalog-images/**',
      });
    } catch {
      // Ignore malformed URL at config load time; env validation handles runtime checks.
    }
  }

  return patterns;
}

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(process.cwd()),
  images: {
    remotePatterns: getSupabaseRemotePatterns(),
  },
};

export default nextConfig;
