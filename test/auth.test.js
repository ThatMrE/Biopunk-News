process.env.BIOPUNK_DB = ':memory:';
process.env.BIOPUNK_SECRET = 'test-secret';

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveSecret } from '../src/auth.js';

const GOOD = '0123456789abcdef0123456789abcdef';

test('production refuses a missing CSRF secret', () => {
  assert.throws(() => resolveSecret({ NODE_ENV: 'production' }), /BIOPUNK_SECRET is unset/);
  assert.throws(() => resolveSecret({ NODE_ENV: 'production', BIOPUNK_SECRET: '   ' }), /BIOPUNK_SECRET is unset/);
});

test('production refuses a short, repeated, or placeholder secret', () => {
  assert.throws(() => resolveSecret({ NODE_ENV: 'production', BIOPUNK_SECRET: 'test-secret' }), /too weak/);
  assert.throws(() => resolveSecret({ NODE_ENV: 'production', BIOPUNK_SECRET: 'a'.repeat(40) }), /too weak/);
  assert.throws(() => resolveSecret({ NODE_ENV: 'production', BIOPUNK_SECRET: GOOD.slice(0, 31) }), /too weak/);
});

test('production accepts a long random secret and does not echo it', () => {
  assert.equal(resolveSecret({ NODE_ENV: 'production', BIOPUNK_SECRET: `  ${GOOD}  ` }), GOOD);
});

test('development uses a random secret when the variable is unset', () => {
  const secret = resolveSecret({ NODE_ENV: 'development' }, { warn: false });
  assert.match(secret, /^[0-9a-f]{64}$/);
});

test('a production process exits when BIOPUNK_SECRET is missing', () => {
  const result = spawnSync(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'server.js'],
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NODE_ENV: 'production',
        BIOPUNK_DB: ':memory:',
        PORT: '0',
        HOST: '127.0.0.1',
      },
      encoding: 'utf8',
      timeout: 8000,
    },
  );
  assert.notEqual(result.status, 0);
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  assert.match(output, /BIOPUNK_SECRET is unset/);
  assert.doesNotMatch(output, /hardcoded fallback|changeme/);
});
