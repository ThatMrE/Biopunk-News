import { html, raw, esc, timeAgo, plural, formatText, displayDomain } from '../util.js';
import { topicLabel, TOPICS } from '../models.js';

/** The acid-green upvote triangle. Falls back to a plain form POST. */
export function voteButton(ctx, item, { voted = false } = {}) {
  if (!ctx.user) {
    const next = encodeURIComponent(ctx.fullPath || '/');
    return html`<a class="voter" href="/login?next=${raw(next)}" title="log in to upvote" aria-label="Log in to upvote">&#9650;</a>`;
  }
  if (item.by === ctx.user.id) {
    return html`<button class="voter" disabled title="your own post" aria-label="Your own post">&#9650;</button>`;
  }
  return html`<form class="voteform" method="post" action="/vote" data-item="${item.id}">
    <input type="hidden" name="csrf" value="${ctx.csrf}" />
    <input type="hidden" name="id" value="${item.id}" />
    <input type="hidden" name="dir" value="${voted ? 'down' : 'up'}" />
    <input type="hidden" name="goto" value="${ctx.fullPath || '/'}" />
    <button class="voter" type="submit" aria-pressed="${voted ? 'true' : 'false'}"
            title="${voted ? 'undo upvote' : 'upvote'}" aria-label="Upvote">&#9650;</button>
  </form>`;
}

export function relTime(seconds) {
  return html`<time data-ts="${seconds}" datetime="${new Date(seconds * 1000).toISOString()}">${timeAgo(seconds)}</time>`;
}

function kindTag(item) {
  if (item.kind === 'ask') return html`<a class="tag ask" href="/ask">Ask BN</a>`;
  if (item.kind === 'show') return html`<a class="tag show" href="/show">Show BN</a>`;
  return '';
}

function topicTag(item) {
  if (!item.topic) return '';
  return html`<a class="tag" href="/topic?t=${item.topic}">${topicLabel(item.topic) || item.topic}</a>`;
}

/**
 * One row of the feed.
 * @param {object} opts { rank, voted, showText }
 */
export function storyRow(ctx, item, { rank = null, voted = false, showText = false, lead = false, article = false } = {}) {
  const domain = item.domain || displayDomain(item.url);
  const href = item.url || `/item?id=${item.id}`;
  const external = Boolean(item.url);
  const canDelete = ctx.user && (ctx.user.id === item.by || ctx.user.is_admin);

  const titleLink = html`<a class="title" href="${href}" ${external ? raw('rel="nofollow noopener ugc" target="_blank"') : ''}>${item.title}</a>`;
  return html`<li class="story ${item.dead ? 'is-dead' : ''} ${lead ? 'is-lead' : ''} ${article ? 'is-article' : ''}">
    <span class="rank">${rank === null ? '' : raw(`${rank}.`)}</span>
    ${voteButton(ctx, item, { voted })}
    <div class="title-line">
      ${article ? html`<h1>${titleLink}</h1>` : titleLink}
      ${domain ? html` <span class="sitebit">(<a href="/from?site=${domain}">${domain}</a>)</span>` : ''}
      ${kindTag(item)}${topicTag(item)}${item.dead ? html`<span class="tag dead">quarantined</span>` : ''}
    </div>
    <span class="subline">
      <span class="pts" data-points="${item.id}">${plural(item.points, 'point')}</span>
      <span class="sep">|</span>
      <a href="/user?id=${item.by}">${item.by}</a>
      <span class="sep">|</span>
      ${relTime(item.created_at)}
      <span class="sep">|</span>
      <a href="/item?id=${item.id}">${item.comment_count > 0 ? plural(item.comment_count, 'comment') : 'discuss'}</a>
      ${ctx.user ? html`<span class="sep">|</span>${actionForm(ctx, '/flag', item.id, item.flagged ? 'unflag' : 'flag')}` : ''}
      ${ctx.user ? html`<span class="sep">|</span>${actionForm(ctx, '/favorite', item.id, item.favorited ? 'unfave' : 'fave')}` : ''}
      ${canDelete ? html`<span class="sep">|</span><a href="/edit?id=${item.id}">edit</a>` : ''}
    </span>
    ${showText && item.text ? html`<div class="text-body">${formatText(item.text)}</div>` : ''}
  </li>`;
}

function actionForm(ctx, action, id, label) {
  return html`<form method="post" action="${action}">
    <input type="hidden" name="csrf" value="${ctx.csrf}" />
    <input type="hidden" name="id" value="${id}" />
    <input type="hidden" name="goto" value="${ctx.fullPath || '/'}" />
    <button class="linkish" type="submit">${label}</button>
  </form>`;
}

export function feed(ctx, items, { startRank = 1, voted = new Set(), numbered = true, lead = false } = {}) {
  if (!items.length) {
    return html`<div class="empty">// no signal in this channel yet</div>`;
  }
  return html`<ol class="feed">
    ${items.map((item, i) =>
      storyRow(ctx, item, {
        rank: numbered ? startRank + i : null,
        voted: voted.has(item.id),
        lead: lead && i === 0,
      }),
    )}
  </ol>`;
}

/** A single comment in a thread view. */
export function commentNode(ctx, comment, { voted = false, opId = null, indentPx = 22 } = {}) {
  const canEdit = ctx.user && (ctx.user.id === comment.by || ctx.user.is_admin);
  const isOp = opId && comment.by === opId;

  if (comment.deleted) {
    return html`<div class="comment deleted" data-depth="${comment.depth}"
      style="margin-left:${comment.depth * indentPx}px">
      <div class="chead"><span class="toggle" role="button" tabindex="0" aria-expanded="true" aria-label="Collapse comment">[&ndash;]</span><span>[flagged &mdash; sequence deleted]</span></div>
      <div class="cbody">This comment was removed by its author.</div>
    </div>`;
  }

  return html`<div class="comment ${isOp ? 'op' : ''}" data-depth="${comment.depth}"
    style="margin-left:${comment.depth * indentPx}px" id="c${comment.id}">
    <div class="chead">
      <span class="toggle" role="button" tabindex="0" title="Collapse" aria-expanded="true" aria-label="Collapse comment">[&ndash;]</span>
      ${voteButton(ctx, comment, { voted })}
      <a class="who" href="/user?id=${comment.by}">${comment.by}</a>
      ${isOp ? html`<span class="tag">op</span>` : ''}
      <span class="sep">|</span>
      <span data-points="${comment.id}">${plural(comment.points, 'point')}</span>
      <span class="sep">|</span>
      ${relTime(comment.created_at)}
      ${comment.edited_at ? html`<span class="sep">|</span><span>edited</span>` : ''}
      <a href="/item?id=${comment.id}">link</a>
      ${comment.story_title
        ? html`<span class="sep">|</span>on
            <a href="/item?id=${comment.story_id}">${comment.story_title}</a>`
        : ''}
    </div>
    <div class="cbody">${formatText(comment.text)}</div>
    <div class="cfoot">
      <a href="/reply?id=${comment.id}" data-reply="${comment.id}">reply</a>
      ${ctx.user ? actionForm(ctx, '/flag', comment.id, comment.flagged ? 'unflag' : 'flag') : ''}
      ${canEdit ? html`<a href="/edit?id=${comment.id}">edit</a>` : ''}
      ${canEdit ? html`<a href="/delete?id=${comment.id}">delete</a>` : ''}
    </div>
  </div>`;
}

export function commentForm(ctx, parentId, { label = 'Add to the thread', autofocus = false } = {}) {
  if (!ctx.user) {
    return html`<p class="empty" style="margin-top:18px">
      <a href="/login?next=${raw(encodeURIComponent(ctx.fullPath || '/'))}">Log in</a> to join the thread.
    </p>`;
  }
  return html`<form class="stack" method="post" action="/comment" style="margin-top:18px">
    <input type="hidden" name="csrf" value="${ctx.csrf}" />
    <input type="hidden" name="parent" value="${parentId}" />
    <div class="field">
      <label for="ctext">${label}</label>
      <textarea id="ctext" name="text" rows="5" required
        placeholder="// transmit &mdash; data, protocols, prior art, dissent" ${autofocus ? raw('autofocus') : ''}></textarea>
    </div>
    <button class="btn solid" type="submit">Transmit</button>
  </form>`;
}

export function pager(basePath, page, total, pageSize) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return '';
  const link = (p, label) => {
    const sep = basePath.includes('?') ? '&' : '?';
    return html`<a class="btn ghost small" href="${raw(esc(basePath))}${raw(sep)}p=${p}">${raw(label)}</a>`;
  };
  return html`<div class="more">
    ${page > 1 ? link(page - 1, '&larr; Back') : ''}
    ${page < pages ? link(page + 1, 'More &rarr;') : ''}
    <span class="mono" style="align-self:center;color:var(--muted)">page ${page} / ${pages}</span>
  </div>`;
}

export function topicNav(active = null) {
  return html`<nav class="topics" aria-label="Channels">
    <a href="/" class="${active ? '' : 'on'}">all</a>
    ${TOPICS.map(
      (t) => html`<a href="/topic?t=${t.slug}" class="${active === t.slug ? 'on' : ''}">${t.label}</a>`,
    )}
  </nav>`;
}
