process.env.BIOPUNK_DB = ':memory:';
process.env.BIOPUNK_SECRET = 'test-secret';

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { getDb } from '../src/db.js';
import { handle } from '../src/app.js';
import { resetRateLimits } from '../src/http.js';
import * as bf from '../src/bioface/models.js';
import { relTime, stamp, parseWhen, toLocalInput } from '../src/bioface/views/components.js';

getDb();

let server;
let base;

before(async () => {
  server = createServer((req, res) => handle(req, res));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

function agent() {
  const jar = new Map();
  return async function call(path, options = {}) {
    const headers = new Headers(options.headers || {});
    if (jar.size) headers.set('cookie', [...jar].map(([k, v]) => `${k}=${v}`).join('; '));
    const res = await fetch(base + path, { ...options, headers, redirect: 'manual' });
    for (const raw of res.headers.getSetCookie?.() ?? []) {
      const [pair] = raw.split(';');
      const idx = pair.indexOf('=');
      const value = pair.slice(idx + 1);
      if (value) jar.set(pair.slice(0, idx), value);
      else jar.delete(pair.slice(0, idx));
    }
    return res;
  };
}

function form(fields) {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  };
}

async function member(handleName) {
  resetRateLimits();
  const call = agent();
  const res = await call('/login', form({ mode: 'signup', id: handleName, password: 'a-good-passphrase', next: '/bioface' }));
  assert.equal(res.status, 303);
  const html = await (await call('/bioface')).text();
  const csrf = /name="csrf-token" content="([a-f0-9]*)"/.exec(html)?.[1] ?? '';
  assert.ok(csrf, 'a signed-in member should get a CSRF token');
  return { call, csrf, id: handleName };
}

/* --------------------------------------------------------------- the gate */

test('logged out visitors get the gate, not the network', async () => {
  const res = await fetch(`${base}/bioface`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Create a handle/);
  assert.match(html, /noindex/, 'Bioface must never be indexed');
  assert.doesNotMatch(html, /Live in the forum/);
});

test('logged out members cannot read the directory or the API', async () => {
  const directory = await fetch(`${base}/bioface/people`);
  assert.match(await directory.text(), /Create a handle/);

  const api = await fetch(`${base}/bioface/api/feed`);
  assert.equal(api.status, 401);
  assert.equal((await api.json()).error, 'members only');
});

test('an unknown /bioface path 404s in Bioface chrome, not the news layout', async () => {
  const res = await fetch(`${base}/bioface/nope`);
  assert.equal(res.status, 404);
  assert.match(await res.text(), /Back to the network/);
});

/* -------------------------------------------------------------- the shell */

test('every members-only surface renders for a signed-in member', async () => {
  const { call } = await member('gatecheck');
  const paths = [
    '/bioface', '/bioface/forum', '/bioface/ask', '/bioface/people', '/bioface/settings',
    '/bioface/labs', '/bioface/labs/new', '/bioface/deals', '/bioface/deals/new',
    '/bioface/funders', '/bioface/funders/new', '/bioface/pipeline', '/bioface/hours',
    '/bioface/hours/new', '/bioface/jobs', '/bioface/events', '/bioface/events/new',
    '/bioface/library', '/bioface/library/new', '/bioface/intros', '/bioface/messages',
    '/bioface/messages/new', '/bioface/notifications', '/bioface/saved', '/bioface/search',
    '/bioface/about',
  ];
  for (const path of paths) {
    const res = await call(path);
    assert.equal(res.status, 200, `${path} should render`);
    assert.match(res.headers.get('content-type'), /text\/html/);
  }
});

/* ------------------------------------------------------------------ forum */

test('posting, replying, accepting an answer and voting', async () => {
  const asker = await member('asker1');
  const answerer = await member('answerer1');

  const created = await asker.call('/bioface/ask', form({
    csrf: asker.csrf,
    title: 'What does a -80 actually cost to run per month?',
    body: 'Electricity, service contract, the lot. Numbers please.',
    kind: 'question',
    category: 'space',
    tags: 'freezer, ops',
  }));
  assert.equal(created.status, 303);
  const postUrl = created.headers.get('location');
  assert.match(postUrl, /^\/bioface\/post\/\d+$/);
  const postId = Number(postUrl.split('/').pop());

  const page = await (await asker.call(postUrl)).text();
  assert.match(page, /What does a -80 actually cost/);
  assert.match(page, /#freezer/);

  const replied = await answerer.call('/bioface/comment', form({
    csrf: answerer.csrf, post: String(postId), text: 'Ours is €41/month in electricity plus a €600/yr contract.',
  }));
  assert.equal(replied.status, 303);
  assert.equal(bf.getPost(postId).comment_count, 1);

  const [comment] = bf.commentTree(postId);
  const accepted = await asker.call('/bioface/answer', form({
    csrf: asker.csrf, post: String(postId), comment: String(comment.id),
  }));
  assert.equal(accepted.status, 303);
  assert.equal(bf.getPost(postId).answer_id, comment.id);

  // The answerer is notified, and the asker cannot upvote their own post.
  assert.ok(bf.notifications(answerer.id).some((n) => n.kind === 'answer'));
  assert.equal(bf.vote(asker.id, 'post', postId).ok, false);

  const before = bf.getPost(postId).points;
  await answerer.call('/bioface/vote', form({
    csrf: answerer.csrf, kind: 'post', id: String(postId), dir: 'up', goto: postUrl,
  }));
  assert.equal(bf.getPost(postId).points, before + 1);
  await answerer.call('/bioface/vote', form({
    csrf: answerer.csrf, kind: 'post', id: String(postId), dir: 'down', goto: postUrl,
  }));
  assert.equal(bf.getPost(postId).points, before);
});

test('only the person who asked can accept an answer', async () => {
  const asker = await member('asker2');
  const other = await member('other2');
  const postId = bf.createPost({ authorId: asker.id, title: 'Who can accept an answer here?', kind: 'question' });
  const commentId = bf.createComment({ postId, authorId: other.id, body: 'Not me, I hope.' });

  const res = await other.call('/bioface/answer', form({
    csrf: other.csrf, post: String(postId), comment: String(commentId),
  }));
  assert.equal(res.status, 403);
  assert.equal(bf.getPost(postId).answer_id, null);
});

test('anonymous posts hide the handle everywhere it is rendered', async () => {
  const { call, csrf, id } = await member('ghostwriter');
  const res = await call('/bioface/ask', form({
    csrf, title: 'What are freelancers really charging this year?', body: 'Anonymous because of who I work for.',
    kind: 'question', category: 'hiring', anonymous: '1',
  }));
  const postUrl = res.headers.get('location');
  const html = await (await call(postUrl)).text();
  assert.match(html, /anonymous member/);
  assert.doesNotMatch(html.replace(/mehandle" href="[^"]*">ghostwriter/g, ''), />ghostwriter</);

  const feed = await (await call('/bioface/api/feed?sort=new')).json();
  const entry = feed.posts.find((p) => p.title.startsWith('What are freelancers'));
  assert.equal(entry.by, null);
});

test('a locked thread refuses new replies', async () => {
  const { call, csrf, id } = await member('locksmith');
  const postId = bf.createPost({ authorId: id, title: 'This thread is closed for business', kind: 'discussion' });
  bf.setLocked(postId, true);
  const res = await call('/bioface/comment', form({ csrf, post: String(postId), text: 'Let me in' }));
  assert.equal(res.status, 403);
  assert.equal(bf.getPost(postId).comment_count, 0);
});

test('polls count one vote per member and let you change it', async () => {
  const { call, csrf, id } = await member('pollster');
  const voter = await member('pollvoter');
  const postId = bf.createPost({
    authorId: id, title: 'How long did your last raise take?', kind: 'poll',
    options: ['Under 6 weeks', '3-5 months', 'Still going'],
  });
  const [first, second] = bf.pollOptions(postId);

  await voter.call('/bioface/poll', form({ csrf: voter.csrf, post: String(postId), option: String(first.id) }));
  assert.equal(bf.pollOptions(postId).find((o) => o.id === first.id).votes, 1);

  await voter.call('/bioface/poll', form({ csrf: voter.csrf, post: String(postId), option: String(second.id) }));
  const options = bf.pollOptions(postId);
  assert.equal(options.find((o) => o.id === first.id).votes, 0);
  assert.equal(options.find((o) => o.id === second.id).votes, 1);
});

/* ------------------------------------------------------------- directory */

test('the directory finds people by expertise, and profiles render', async () => {
  const { call, csrf, id } = await member('taggedup');
  await call('/bioface/settings', form({
    csrf,
    name: 'Tag Person',
    headline: 'Fermentation at awkward scales',
    location: 'Porto, PT',
    cohort: 'S26',
    expertise: 'fermentation, bioreactors',
    open_intros: '1',
    open_hours: '1',
  }));

  const profile = await (await call(`/bioface/p/${id}`)).text();
  assert.match(profile, /Fermentation at awkward scales/);
  assert.match(profile, /open to intros/);

  const filtered = await (await call('/bioface/people?tag=fermentation')).text();
  assert.match(filtered, new RegExp(id));

  const missing = await (await call('/bioface/people?tag=astrophysics')).text();
  assert.doesNotMatch(missing.replace(/mehandle[^<]*<\/a>/g, ''), new RegExp(`/bioface/p/${id}"`));

  const api = await (await call(`/bioface/api/member/${id}`)).json();
  assert.deepEqual(api.member.expertise, ['bioreactors', 'fermentation']);
  assert.equal(api.member.open.office_hours, true);
});

/* ------------------------------------------------------------------ labs */

test('creating a lab makes you its admin and lets you post updates', async () => {
  const { call, csrf, id } = await member('labfounder');
  const created = await call('/bioface/labs/new', form({
    csrf, name: 'Test Foundry', tagline: 'A lab for the tests', kind: 'foundry', stage: 'bench',
    location: 'Nowhere', description: 'Exists only in memory.', tags: 'testing',
  }));
  assert.equal(created.status, 303);
  const slug = created.headers.get('location').split('/').pop();
  const org = bf.getOrg(slug);
  assert.ok(bf.isOrgAdmin(org.id, id));

  const posted = await call(`/bioface/lab/${slug}/update`, form({
    csrf, period: 'Week 1', body: 'Nothing broke.', metrics: '0 incidents', asks: 'A second autoclave',
  }));
  assert.equal(posted.status, 303);
  const page = await (await call(`/bioface/lab/${slug}`)).text();
  assert.match(page, /Nothing broke/);
  assert.match(page, /0 incidents/);
});

test('outsiders cannot edit a lab or post its updates', async () => {
  const owner = await member('labowner');
  const stranger = await member('labstranger');
  const created = await owner.call('/bioface/labs/new', form({ csrf: owner.csrf, name: 'Closed Doors Lab' }));
  const slug = created.headers.get('location').split('/').pop();

  assert.equal((await stranger.call(`/bioface/lab/${slug}/edit`)).status, 403);
  assert.equal((await stranger.call(`/bioface/lab/${slug}/update`, form({
    csrf: stranger.csrf, body: 'I do not work here',
  }))).status, 403);
});

/* ----------------------------------------------------------------- deals */

test('a deal code stays hidden until you claim it', async () => {
  const poster = await member('dealposter');
  const claimer = await member('dealclaimer');
  const created = await poster.call('/bioface/deals/new', form({
    csrf: poster.csrf, vendor: 'Testing Reagents', title: '40% off everything', category: 'reagents',
    worth: '€900/yr', code: 'SECRET-CODE-42', summary: 'A discount that does not exist.',
  }));
  const slug = created.headers.get('location').split('/').pop();

  const before = await (await claimer.call(`/bioface/deal/${slug}`)).text();
  assert.doesNotMatch(before, /SECRET-CODE-42/);
  assert.match(before, /Claim this deal/);

  await claimer.call(`/bioface/deal/${slug}/claim`, form({ csrf: claimer.csrf }));
  const after = await (await claimer.call(`/bioface/deal/${slug}`)).text();
  assert.match(after, /SECRET-CODE-42/);
});

/* --------------------------------------------------------------- funders */

test('funder reviews average, and anonymity is respected on the page', async () => {
  const author = await member('reviewer1');
  const second = await member('reviewer2');
  const created = await author.call('/bioface/funders/new', form({
    csrf: author.csrf, name: 'Imaginary Capital', kind: 'vc', focus: 'Nothing real',
  }));
  const slug = created.headers.get('location').split('/').pop();
  const funderId = bf.getFunder(slug).id;

  await author.call(`/bioface/funder/${slug}/review`, form({
    csrf: author.csrf, rating: '5', speed: '5', value_add: '4', invested: '1', body: 'Fast and straight.',
  }));
  await second.call(`/bioface/funder/${slug}/review`, form({
    csrf: second.csrf, rating: '2', body: 'Fourteen weeks then a pass.', anonymous: '1',
  }));

  assert.equal(bf.getFunder(slug).avg_rating, 3.5);
  assert.equal(bf.getFunder(slug).review_count, 2);

  const page = await (await author.call(`/bioface/funder/${slug}`)).text();
  assert.match(page, /Fourteen weeks then a pass/);
  assert.doesNotMatch(page.replace(/mehandle[^<]*<\/a>/g, ''), /reviewer2/);

  // Re-reviewing updates in place rather than stacking.
  await author.call(`/bioface/funder/${slug}/review`, form({ csrf: author.csrf, rating: '3' }));
  assert.equal(bf.getFunder(slug).review_count, 2);
});

test('the pipeline is private to its owner', async () => {
  const owner = await member('pipelineowner');
  const nosy = await member('pipelinenosy');
  const created = await owner.call('/bioface/funders/new', form({ csrf: owner.csrf, name: 'Private Notes Fund' }));
  const slug = created.headers.get('location').split('/').pop();

  await owner.call(`/bioface/funder/${slug}/track`, form({
    csrf: owner.csrf, status: 'diligence', amount: '€400k', notes: 'They asked for the cap table twice.',
  }));

  assert.match(await (await owner.call('/bioface/pipeline')).text(), /cap table twice/);
  assert.doesNotMatch(await (await nosy.call('/bioface/pipeline')).text(), /cap table twice/);
  assert.doesNotMatch(await (await nosy.call(`/bioface/funder/${slug}`)).text(), /cap table twice/);
});

/* ----------------------------------------------------------- office hours */

test('office hours book, fill up and notify the host', async () => {
  const host = await member('hourhost');
  const first = await member('hourguest1');
  const second = await member('hourguest2');
  const slotId = bf.createSlot({
    hostId: host.id, title: 'Half an hour on scale-up', startsAt: Math.floor(Date.now() / 1000) + 86400, capacity: 1,
  });

  const booked = await first.call(`/bioface/hours/${slotId}/book`, form({
    csrf: first.csrf, question: 'Foam control above 300L?',
  }));
  assert.equal(booked.status, 303);
  assert.ok(bf.notifications(host.id).some((n) => n.kind === 'booking'));

  const full = await second.call(`/bioface/hours/${slotId}/book`, form({ csrf: second.csrf }));
  assert.equal(full.status, 400);
  assert.equal(bf.slotBookings(slotId).length, 1);

  // Only the person who booked sees the question on the page; the host does too.
  assert.match(await (await host.call(`/bioface/hours/${slotId}`)).text(), /Foam control above 300L/);

  await first.call(`/bioface/hours/${slotId}/unbook`, form({ csrf: first.csrf }));
  assert.equal(bf.slotBookings(slotId).length, 0);
});

test('you cannot book your own session or one in the past', async () => {
  const host = await member('hourhost2');
  const now = Math.floor(Date.now() / 1000);
  const mine = bf.createSlot({ hostId: host.id, title: 'My own slot', startsAt: now + 86400 });
  assert.equal(bf.bookSlot(mine, host.id).ok, false);

  const past = bf.createSlot({ hostId: host.id, title: 'Yesterday', startsAt: now - 86400 });
  assert.equal(bf.bookSlot(past, 'hourhost').ok, false);
});

/* ------------------------------------------------------------------ jobs */

test('roles need a lab, and applications reach the poster', async () => {
  const founder = await member('jobfounder');
  const applicant = await member('jobapplicant');

  assert.equal((await applicant.call('/bioface/jobs/new')).status, 400);

  const lab = await founder.call('/bioface/labs/new', form({ csrf: founder.csrf, name: 'Hiring Lab' }));
  const orgId = bf.getOrg(lab.headers.get('location').split('/').pop()).id;
  const created = await founder.call('/bioface/jobs/new', form({
    csrf: founder.csrf, org: String(orgId), title: 'Bench scientist', discipline: 'wetlab',
    employment: 'full-time', location: 'Lisbon', description: 'Do the science.',
  }));
  assert.equal(created.status, 303);
  const jobUrl = created.headers.get('location');

  await applicant.call(`${jobUrl}/apply`, form({ csrf: applicant.csrf, note: 'I have done this.' }));
  assert.ok(bf.notifications(founder.id).some((n) => n.kind === 'application'));

  // The poster sees applicants; a stranger does not.
  assert.match(await (await founder.call(jobUrl)).text(), /I have done this/);
  assert.doesNotMatch(await (await applicant.call(jobUrl)).text(), /Applicants \(/);
});

/* ---------------------------------------------------------------- events */

test('RSVPs respect capacity', async () => {
  const host = await member('eventhost');
  const guest = await member('eventguest');
  const spare = await member('eventspare');
  const created = await host.call('/bioface/events/new', form({
    csrf: host.csrf, title: 'A very small meetup', kind: 'meetup',
    starts_at: toLocalInput(Math.floor(Date.now() / 1000) + 86400), minutes: '60', capacity: '2',
  }));
  const eventUrl = created.headers.get('location');
  const eventId = Number(eventUrl.split('/').pop());

  assert.equal(bf.myRsvp(eventId, host.id), 'going', 'the host is going to their own event');
  await guest.call(`${eventUrl}/rsvp`, form({ csrf: guest.csrf, status: 'going' }));
  assert.equal(bf.getEvent(eventId).going, 2);

  const full = await spare.call(`${eventUrl}/rsvp`, form({ csrf: spare.csrf, status: 'going' }));
  assert.equal(full.status, 400);
  assert.equal(bf.getEvent(eventId).going, 2);
});

/* ---------------------------------------------------- intros and messages */

test('an accepted intro opens a thread both members can read', async () => {
  const asker = await member('introasker');
  const target = await member('introtarget');
  bf.updateMember(target.id, { open_intros: true });

  const requested = await asker.call('/bioface/intros/new', form({
    csrf: asker.csrf, to: target.id,
    reason: 'You have shipped the thing I am about to ship and I would like twenty minutes on it.',
  }));
  assert.equal(requested.status, 303);
  assert.equal(bf.pendingIntroCount(target.id), 1);

  const [intro] = bf.introsFor(target.id).incoming;
  const resolved = await target.call(`/bioface/intros/${intro.id}/resolve`, form({
    csrf: target.csrf, decision: 'accepted',
  }));
  assert.equal(resolved.status, 303);
  const threadUrl = resolved.headers.get('location');
  assert.match(threadUrl, /^\/bioface\/messages\/\d+$/);

  assert.equal((await target.call(threadUrl)).status, 200);
  assert.equal((await asker.call(threadUrl)).status, 200);

  const outsider = await member('introoutsider');
  assert.equal((await outsider.call(threadUrl)).status, 404, 'a thread you are not in does not exist for you');
});

test('a short intro request is rejected, and closed members cannot be asked', async () => {
  const asker = await member('introasker2');
  const closed = await member('introclosed');
  bf.updateMember(closed.id, { open_intros: false });

  const short = await asker.call('/bioface/intros/new', form({ csrf: asker.csrf, to: closed.id, reason: 'hi' }));
  assert.equal(short.status, 403, 'the closed door is checked before the length');

  const open = await member('introopen');
  const tooShort = await asker.call('/bioface/intros/new', form({ csrf: asker.csrf, to: open.id, reason: 'hi' }));
  assert.equal(tooShort.status, 400);
});

test('direct threads are reused, and unread counts clear on read', async () => {
  const a = await member('msgsender');
  const b = await member('msgreceiver');

  const first = await a.call('/bioface/messages/new', form({
    csrf: a.csrf, to: b.id, text: 'First message.',
  }));
  const threadUrl = first.headers.get('location');

  const second = await a.call('/bioface/messages/new', form({
    csrf: a.csrf, to: b.id, text: 'Second message, same thread.',
  }));
  assert.equal(second.headers.get('location'), threadUrl, 'a second DM reuses the thread');

  assert.equal(bf.unreadMessageCount(b.id), 2);
  await b.call(threadUrl);
  assert.equal(bf.unreadMessageCount(b.id), 0);
  assert.equal(bf.unreadMessageCount(a.id), 0, 'your own messages are never unread');
});

/* ---------------------------------------------------------------- search */

test('search covers every surface at once', async () => {
  const { call, csrf, id } = await member('searcher');
  await call('/bioface/ask', form({
    csrf, title: 'Chromatophore sourcing in the EU', body: 'Where does anyone buy these?', category: 'wetlab',
  }));
  await call('/bioface/labs/new', form({ csrf, name: 'Chromatophore Works', tagline: 'We make them' }));
  await call('/bioface/settings', form({ csrf, headline: 'Chromatophore obsessive' }));

  const results = await (await call('/bioface/api/search?q=chromatophore')).json();
  assert.ok(results.results.posts.length, 'posts should match');
  assert.ok(results.results.orgs.length, 'labs should match');
  assert.ok(results.results.members.some((m) => m.user_id === id), 'members should match');

  const page = await (await call('/bioface/search?q=chromatophore')).text();
  assert.match(page, /Chromatophore Works/);
});

/* ------------------------------------------------------------------ CSRF */

test('writes without a CSRF token are refused', async () => {
  const { call } = await member('csrfvictim');
  for (const [path, fields] of [
    ['/bioface/ask', { title: 'A title long enough to pass', body: 'x' }],
    ['/bioface/settings', { headline: 'hijacked' }],
    ['/bioface/labs/new', { name: 'Hijacked Lab' }],
  ]) {
    const res = await call(path, form(fields));
    assert.equal(res.status, 403, `${path} must reject a missing token`);
  }
  assert.equal(bf.getMember('csrfvictim').headline, '');
});

test('the JSON vote endpoint checks CSRF too', async () => {
  const { call, csrf, id } = await member('apivoter');
  const author = await member('apiauthor');
  const postId = bf.createPost({ authorId: author.id, title: 'A post to vote on from the API' });

  const bad = await call('/bioface/api/vote', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'post', id: postId, dir: 'up' }),
  });
  assert.equal(bad.status, 403);

  const good = await call('/bioface/api/vote', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: JSON.stringify({ kind: 'post', id: postId, dir: 'up' }),
  });
  assert.equal(good.status, 200);
  assert.equal((await good.json()).voted, true);
  assert.ok(bf.hasVoted(id, 'post', postId));
});

/* ------------------------------------------------------------- unit bits */

test('slugs are unique per table', () => {
  const a = bf.createFunder({ name: 'Same Name Fund' });
  const b = bf.createFunder({ name: 'Same Name Fund' });
  assert.equal(bf.getFunder(a).slug, 'same-name-fund');
  assert.equal(bf.getFunder(b).slug, 'same-name-fund-2');
});

test('tags are normalised, deduplicated and capped', () => {
  assert.deepEqual(bf.parseTags('CRISPR, crispr, Protein Design, , ngs'), ['crispr', 'protein-design', 'ngs']);
  assert.equal(bf.parseTags('a,b,c,d,e,f,g,h', 3).length, 3);
});

test('the forum ranking floats unanswered questions and decays with age', () => {
  const now = Math.floor(Date.now() / 1000);
  const fresh = { points: 10, comment_count: 0, created_at: now - 3600, kind: 'question', answer_id: null };
  const stale = { points: 10, comment_count: 0, created_at: now - 40 * 3600, kind: 'question', answer_id: null };
  assert.ok(bf.postScore(fresh, now) > bf.postScore(stale, now), 'older posts sink');

  const asked = { points: 5, comment_count: 0, created_at: now - 3600, kind: 'question', answer_id: null };
  const chatted = { points: 5, comment_count: 0, created_at: now - 3600, kind: 'discussion', answer_id: null };
  assert.ok(bf.postScore(asked, now) > bf.postScore(chatted, now), 'unanswered questions get a lift');

  const discussed = { points: 5, comment_count: 8, created_at: now - 3600, kind: 'discussion', answer_id: null };
  assert.ok(bf.postScore(discussed, now) > bf.postScore(chatted, now), 'replies count for something');
});

test('time helpers read forwards and backwards, and round-trip through the form', () => {
  const now = Math.floor(Date.now() / 1000);
  assert.match(relTime(now + 3 * 86400, now), /^in 3 days$/);
  assert.match(relTime(now - 2 * 3600, now), /^2 hours ago$/);
  assert.match(relTime(now + 10, now), /starting now/);
  assert.match(stamp(1770000000), /UTC$/);

  const when = now - (now % 60);
  assert.equal(parseWhen(toLocalInput(when)), when, 'the datetime-local value survives a round trip as UTC');
  assert.equal(parseWhen('not a date'), null);
});

test('voting is idempotent and unvoting gives the karma back', () => {
  getDb().prepare("INSERT OR IGNORE INTO users (id, password_hash, created_at) VALUES ('karmaauthor', 'x', 0)").run();
  getDb().prepare("INSERT OR IGNORE INTO users (id, password_hash, created_at) VALUES ('karmavoter', 'x', 0)").run();
  bf.ensureMember('karmaauthor');
  bf.ensureMember('karmavoter');

  const postId = bf.createPost({ authorId: 'karmaauthor', title: 'A post about karma accounting' });
  const before = getDb().prepare('SELECT karma FROM users WHERE id = ?').get('karmaauthor').karma;

  bf.vote('karmavoter', 'post', postId);
  bf.vote('karmavoter', 'post', postId);
  assert.equal(bf.getPost(postId).points, 2, 'a second vote from the same member changes nothing');
  assert.equal(getDb().prepare('SELECT karma FROM users WHERE id = ?').get('karmaauthor').karma, before + 1);

  bf.unvote('karmavoter', 'post', postId);
  assert.equal(bf.getPost(postId).points, 1);
  assert.equal(getDb().prepare('SELECT karma FROM users WHERE id = ?').get('karmaauthor').karma, before);
});
