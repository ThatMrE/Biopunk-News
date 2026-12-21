import { esc } from '../util.js';

/** Absolute origin for canonical and social URLs. */

export function originFromConfig(value) {
  const rawUrl = typeof value === 'string' ? value.trim() : '';
  if (!rawUrl) return '';
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.origin;
  } catch {
    return '';
  }
}

export function siteOrigin(ctx) {
  const configured = originFromConfig(process.env.BIOPUNK_URL);
  if (configured) return configured;
  const host = String(ctx?.req?.headers?.host || 'localhost');
  if (!/^[A-Za-z0-9.:\-[\]]+$/.test(host)) return 'http://localhost';
  const forwarded = String(ctx?.req?.headers?.['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const proto = forwarded === 'https' ? 'https' : 'http';
  return `${proto}://${host}`;
}

export function pageUrl(ctx) {
  const path = ctx?.fullPath || ctx?.path || '/';
  return siteOrigin(ctx) + (path.startsWith('/') ? path : `/${path}`);
}

/** Preload the three faces used on first paint. The rest load with the page. */
export function fontLinks() {
  return `<link rel="preload" href="/static/fonts/instrument-serif-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/static/fonts/instrument-sans-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/static/fonts/ibm-plex-mono-400-normal-latin.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/static/fonts.css" />`;
}

/**
 * Canonical, Open Graph, and Twitter card tags.
 * Image URLs are absolute so a share preview can fetch them.
 */
export function socialMeta({ ctx, title, description, siteName, imagePath, imageAlt, type = 'website', robots = '' }) {
  const url = pageUrl(ctx);
  const image = `${siteOrigin(ctx)}${imagePath}`;
  const robotsTag = robots ? `<meta name="robots" content="${esc(robots)}" />\n` : '';
  return `${robotsTag}<link rel="canonical" href="${esc(url)}" />
<meta property="og:site_name" content="${esc(siteName)}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:type" content="${esc(type)}" />
<meta property="og:url" content="${esc(url)}" />
<meta property="og:locale" content="en_US" />
<meta property="og:image" content="${esc(image)}" />
<meta property="og:image:type" content="image/png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${esc(imageAlt)}" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<meta name="twitter:description" content="${esc(description)}" />
<meta name="twitter:image" content="${esc(image)}" />
<meta name="twitter:image:alt" content="${esc(imageAlt)}" />`;
}
