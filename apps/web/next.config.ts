import type { NextConfig } from 'next';
import path from 'node:path';
const config: NextConfig = {
  turbopack: { root: path.resolve(process.cwd(), '../..') },
  agentRules: false,
  experimental: { agentUpgrade: false }
};export default config;
