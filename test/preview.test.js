import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import test from 'node:test';

function launch(t, env = {}) {
  const home = mkdtempSync(join(tmpdir(), 'preview-launch-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const bin = join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'coder-preview-url'), '#!/bin/sh\nprintf "https://%s.preview.example/\\n" "$1"\n', { mode: 0o700 });
  writeFileSync(join(bin, 'node'), '#!/bin/sh\nprintf "%s\\n" "$PORT" "$PREVIEW_ORIGIN" "$@"\n', { mode: 0o700 });

  return execFileSync('bash', ['src/preview.sh'], {
    cwd: new URL('../', import.meta.url),
    encoding: 'utf8',
    env: { HOME: home, PATH: [bin, process.env.PATH].join(delimiter), ...env },
  }).trimEnd().split('\n');
}

test('the preview derives its origin from the default listening port', t => {
  assert.deepEqual(launch(t), ['4173', 'https://4173.preview.example/', 'src/server.js']);
});

test('the preview passes the configured listening port to the Coder helper', t => {
  assert.deepEqual(launch(t, { PORT: '4200' }), ['4200', 'https://4200.preview.example/', 'src/server.js']);
});

test('the preview honors an explicitly configured origin', t => {
  assert.deepEqual(launch(t, { PORT: '4200', PREVIEW_ORIGIN: 'https://preview.example' }),
    ['4200', 'https://preview.example', 'src/server.js']);
});
