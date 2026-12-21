import { raw, esc } from '../../util.js';
import { fontLinks, socialMeta } from '../../views/head.js';

export const BIOFACE_NAME = 'Bioface';
export const BIOFACE_TAGLINE = 'The network behind the bench.';

const TABS = [
  { href: '/bioface', label: 'home', match: (p) => p === '/bioface' },
  { href: '/bioface/forum', label: 'forum', match: (p) => p.startsWith('/bioface/forum') || p.startsWith('/bioface/post') || p.startsWith('/bioface/ask') },
  { href: '/bioface/people', label: 'people', match: (p) => p.startsWith('/bioface/people') || p.startsWith('/bioface/p/') },
  { href: '/bioface/labs', label: 'labs', match: (p) => p.startsWith('/bioface/lab') },
  { href: '/bioface/deals', label: 'deals', match: (p) => p.startsWith('/bioface/deal') },
  { href: '/bioface/funders', label: 'funders', match: (p) => p.startsWith('/bioface/funder') || p.startsWith('/bioface/pipeline') },
  { href: '/bioface/hours', label: 'hours', match: (p) => p.startsWith('/bioface/hours') },
  { href: '/bioface/jobs', label: 'jobs', match: (p) => p.startsWith('/bioface/job') },
  { href: '/bioface/events', label: 'events', match: (p) => p.startsWith('/bioface/event') },
  { href: '/bioface/library', label: 'library', match: (p) => p.startsWith('/bioface/library') },
];

/* A petri dish with a face in it. The mark for the members-only side. */
const DISH = raw(`<svg class="dish" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <circle cx="12" cy="12" r="9.2" stroke="#b4ff00" stroke-width="1.6" />
  <circle cx="12" cy="12" r="6.4" stroke="#b4ff00" stroke-width="0.9" opacity=".45" />
  <circle cx="9.3" cy="10" r="1.15" fill="#b4ff00" />
  <circle cx="14.7" cy="10" r="1.15" fill="#b4ff00" />
  <path d="M8.6 14.4c1.1 1.5 5.7 1.5 6.8 0" stroke="#b4ff00" stroke-width="1.4" stroke-linecap="round" />
</svg>`);

/**
 * Bioface chrome. Deliberately a different masthead from the news side —
 * you should be able to tell at a glance whether you are in public or in
 * the members-only room — but the same palette, grid and scanlines.
 *
 * @param {object} ctx  { user, csrf, path, fullPath, badges }
 */
export function biofaceLayout(ctx, { title, description, content, flash, error, subnav = '' }) {
  const fullTitle = title ? `${title} | ${BIOFACE_NAME}` : `${BIOFACE_NAME} — ${BIOFACE_TAGLINE}`;
  const desc = description || 'Bioface — the members-only network of biopunk.community: forum, member directory, lab directory, deals, funder reviews, office hours, jobs, events and library.';

  return raw(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark" />
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(desc)}" />
<meta name="csrf-token" content="${esc(ctx.csrf || '')}" />
${socialMeta({
  ctx,
  title: fullTitle,
  description: desc,
  siteName: BIOFACE_NAME,
  imagePath: '/static/og-bioface.png',
  imageAlt: `${BIOFACE_NAME} — ${BIOFACE_TAGLINE}`,
  robots: 'noindex',
})}
<meta name="theme-color" content="#0a0a0a" />
<link rel="icon" href="/static/bioface.svg" type="image/svg+xml" />
<link rel="icon" href="/static/bioface-32.png" type="image/png" sizes="32x32" />
<link rel="apple-touch-icon" href="/static/apple-touch-bioface.png" />
${fontLinks()}
<link rel="stylesheet" href="/static/style.css" />
<link rel="stylesheet" href="/static/bioface.css" />
</head>
<body class="bioface">
<a class="skip" href="#content">Skip to content</a>
${masthead(ctx)}
${subnav ? `<nav class="subnav" aria-label="Section"><div class="wrap">${subnav}</div></nav>` : ''}
<main id="content" tabindex="-1">
  <div class="wrap">
    ${error ? `<div class="notice error">${esc(error)}</div>` : ''}
    ${flash ? `<div class="notice">${esc(flash)}</div>` : ''}
    ${content}
  </div>
</main>
${footer()}
<script src="/static/bioface.js" defer></script>
</body>
</html>`);
}

function masthead(ctx) {
  const path = ctx.path || '/bioface';
  const tabs = TABS.map((tab) => {
    const on = tab.match(path);
    return `<a href="${tab.href}" class="${on ? 'on' : ''}"${on ? ' aria-current="page"' : ''}>${tab.label}</a>`;
  }).join('');
  const badges = ctx.badges || {};

  const me = ctx.user
    ? `<a class="icon" href="/bioface/messages" title="Messages">&#9993;${
        badges.messages ? `<i>${badges.messages}</i>` : ''
      }</a>
       <a class="icon" href="/bioface/notifications" title="Notifications">&#9679;${
         badges.notifications ? `<i>${badges.notifications}</i>` : ''
       }</a>
       <a class="mehandle" href="/bioface/p/${encodeURIComponent(ctx.user.id)}">${esc(ctx.user.id)}</a>`
    : `<a class="btn-nav" href="/login?next=${encodeURIComponent(ctx.fullPath || '/bioface')}">Log in</a>`;

  return `<header class="masthead bf">
  <div class="wrap">
    <a class="brand" href="/bioface">${DISH} BIO<b>FACE</b></a>
    <nav class="tabs" aria-label="Bioface">${tabs}</nav>
    <div class="me">${me}</div>
  </div>
</header>`;
}

const DEMO_NOTICE = process.env.BIOPUNK_DEMO
  ? '<div class="tagline">Demo deploy &mdash; sample members and sample labs, reset when the server sleeps.</div>'
  : '';

function footer() {
  return `<footer class="foot">
  <div class="wrap">
    <nav aria-label="Bioface site">
      <a href="/bioface/search">Search</a>
      <a href="/bioface/settings">Settings</a>
      <a href="/bioface/saved">Saved</a>
      <a href="/bioface/intros">Intros</a>
      <a href="/bioface/about">About Bioface</a>
      <a href="/">&larr; Biopunk News</a>
      <a href="https://biopunk.community">biopunk.community</a>
    </nav>
    <p class="tagline">${esc(BIOFACE_TAGLINE)} Members only &mdash; what is said here stays here.</p>
    ${DEMO_NOTICE}
  </div>
</footer>`;
}
