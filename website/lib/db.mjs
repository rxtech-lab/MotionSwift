import {createClient} from '@libsql/client';

export const repository = process.env.BENCHMARK_REPOSITORY || 'rxtech-lab/MotionSwift';
export const databaseUrl = () => process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL;
let client;
export function database() {
  if (!client) {
    const url = databaseUrl();
    if (!url) throw new Error('TURSO_DATABASE_URL is required');
    client = createClient({url, authToken: process.env.TURSO_AUTH_TOKEN || process.env.TURSO_TOKEN});
  }
  return client;
}
export function siteOrigin() {
  const url = new URL(process.env.BENCHMARK_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? 'https://' + process.env.VERCEL_PROJECT_PRODUCTION_URL : 'http://localhost:3000'));
  return url.origin;
}
