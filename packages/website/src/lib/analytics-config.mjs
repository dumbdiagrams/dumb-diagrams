import { privacyConfig } from './privacy-config.mjs';

// Build-time configuration only. Empty settings ship no analytics UI or runtime.
export function analyticsConfig(env = process.env) {
  const measurementId = (env.PUBLIC_GA_MEASUREMENT_ID || '').trim();
  if (measurementId && !/^G-[A-Z0-9]+$/.test(measurementId)) {
    throw new Error('PUBLIC_GA_MEASUREMENT_ID must be a GA4 measurement ID (G-…), not a GTM container ID.');
  }
  const cloudflareToken = (env.PUBLIC_CF_BEACON_TOKEN || '').trim();
  if (cloudflareToken && !/^[A-Za-z0-9]+$/.test(cloudflareToken)) {
    throw new Error('PUBLIC_CF_BEACON_TOKEN must be the site token from the Cloudflare Web Analytics snippet.');
  }
  if ((measurementId || cloudflareToken) && !privacyConfig(env).ready) {
    const required = measurementId
      ? 'PUBLIC_SITE_OPERATOR, PUBLIC_PRIVACY_EMAIL, and PUBLIC_ANALYTICS_RETENTION_MONTHS'
      : 'PUBLIC_SITE_OPERATOR and PUBLIC_PRIVACY_EMAIL';
    throw new Error(`Before enabling analytics, set ${required} and review the privacy notice.`);
  }
  return { measurementId, cloudflareToken };
}
