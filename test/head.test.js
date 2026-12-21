import test from 'node:test';
import assert from 'node:assert/strict';
import { originFromConfig, socialMeta } from '../src/views/head.js';

test('originFromConfig keeps http(s) origins and drops anything else', () => {
  assert.equal(originFromConfig('https://news.example.com/path?q=1'), 'https://news.example.com');
  assert.equal(originFromConfig('http://localhost:8787'), 'http://localhost:8787');
  assert.equal(originFromConfig('javascript:alert(1)'), '');
  assert.equal(originFromConfig('not a url'), '');
  assert.equal(originFromConfig(''), '');
});

test('social meta escapes text and builds absolute card URLs', () => {
  const html = socialMeta({
    ctx: {
      fullPath: '/item?id=1&x=2',
      req: { headers: { host: 'news.example.com', 'x-forwarded-proto': 'https' } },
    },
    title: 'A <b>title</b>',
    description: 'Tom & Jerry',
    siteName: 'Biopunk News',
    imagePath: '/static/og.png',
    imageAlt: 'Card "alt"',
    type: 'article',
  });
  assert.match(html, /rel="canonical" href="https:\/\/news.example.com\/item\?id=1&amp;x=2"/);
  assert.match(html, /property="og:title" content="A &lt;b&gt;title&lt;\/b&gt;"/);
  assert.match(html, /Tom &amp; Jerry/);
  assert.match(html, /property="og:image" content="https:\/\/news.example.com\/static\/og.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.match(html, /property="og:type" content="article"/);
  assert.match(html, /content="Card &quot;alt&quot;"/);
});
