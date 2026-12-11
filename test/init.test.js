'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { startMock, runCli, GOOD_TOKEN } = require('./helpers');

// `init` validates against a live endpoint before persisting, writes mode 600,
// and writes nothing when validation fails.

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'orioncli-init-'));
}

function cfgPath(home) {
  return path.join(home, '.config', 'orion', 'config.json');
}

test('init validates then writes config at mode 600', async () => {
  const mock = await startMock();
  try {
    const home = tmpHome();
    const r = await runCli(['init'], { home, input: `${mock.url}\n${GOOD_TOKEN}\n` });
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /key:\s+accepted/);
    assert.match(r.stdout, /mode 600/);

    const file = cfgPath(home);
    assert.ok(fs.existsSync(file), 'config file written');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(saved.apiUrl, mock.url);
    assert.equal(saved.apiKey, GOOD_TOKEN);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600, 'config file is mode 600');
  } finally {
    await mock.close();
  }
});

test('init rejects a bad key and persists nothing', async () => {
  const mock = await startMock();
  try {
    const home = tmpHome();
    const r = await runCli(['init'], { home, input: `${mock.url}\nwrong-key\n` });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /that API key was rejected \(401\)/);
    assert.equal(fs.existsSync(cfgPath(home)), false, 'nothing written on rejection');
  } finally {
    await mock.close();
  }
});

test('init writes nothing when no key is entered', async () => {
  const mock = await startMock();
  try {
    const home = tmpHome();
    const r = await runCli(['init'], { home, input: `${mock.url}\n\n` });
    assert.equal(r.code, 2);
    assert.match(r.stderr, /no API key entered/);
    assert.equal(fs.existsSync(cfgPath(home)), false);
  } finally {
    await mock.close();
  }
});
