import type { NextConfig } from 'next';

/**
 * A static export: the site is plain HTML, CSS and JS in `out/`, so it can be hosted
 * for free on any static host (Vercel, Netlify, GitHub Pages).
 */
const nextConfig: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
};

export default nextConfig;
