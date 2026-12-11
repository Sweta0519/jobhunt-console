import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Router cache: a revisit inside these windows is instant. Every write revalidates
  // the layout, which drops the client cache, so a stale page never outlives an action.
  experimental: {
    staleTimes: { dynamic: 30, static: 120 },
  },
  // Private console: keep it out of every index, at the header level too.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' }],
      },
    ]
  },
}

export default nextConfig
