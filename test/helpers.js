'use strict';

const http = require('node:http');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fx = require('./fixtures');

const CLI = path.join(__dirname, '..', 'bin', 'orioncli.js');
const GOOD_TOKEN = 'sk-orion-testtoken-abcdef0123456789';

// A local Orion API stand-in. Routes mirror the real service; every request is
// recorded on `requests` so a test can assert what the CLI actually sent (path,
// query, token). `opts.override(entry)` may return `{ status, body }` to force a
// response (used for the 429 passthrough case). No network leaves the loopback.
function startMock(opts = {}) {
  const token = opts.token || GOOD_TOKEN;
  const override = opts.override || null;
  const requests = [];

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    const entry = {
      method: req.method,
      path: u.pathname,
      query: Object.fromEntries(u.searchParams),
      token: req.headers['x-orion-token'] || null,
    };
    requests.push(entry);

    const json = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };

    if (override) {
      const forced = override(entry);
      if (forced) return json(forced.status, forced.body);
    }

    const authed = entry.token === token;

    if (u.pathname === '/v1/health') return json(200, fx.health);

    if (u.pathname === '/v1/protocols') {
      return authed ? json(200, fx.protocols) : json(401, fx.unauthorized);
    }

    const contractsRoute = /^\/v1\/protocols\/([^/]+)\/contracts$/.exec(u.pathname);
    if (contractsRoute) {
      if (!authed) return json(401, fx.unauthorized);
      if (contractsRoute[1] !== 'blend') return json(404, fx.unknownProtocol);
      return json(200, fx.contracts);
    }

    if (/^\/v1\/users\/[^/]+\/positions$/.test(u.pathname)) {
      if (!authed) return json(401, fx.unauthorized);
      if (u.searchParams.has('as_of_ledger')) return json(501, fx.positions501);
      return json(200, fx.positions);
    }

    if (/^\/v1\/users\/[^/]+\/activities$/.test(u.pathname)) {
      return authed ? json(200, fx.activities) : json(401, fx.unauthorized);
    }

    return json(404, { error: { code: 'not_found', message: 'no route' } });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        requests,
        close: () => new Promise((r) => server.close(r)),
      });
    });
  });
}

// Spawn the real CLI as a child process. The environment is scrubbed of the
// caller's Orion settings so each run is hermetic; `opts.env` and `opts.home`
// layer the test's own config on top. `opts.input` feeds stdin (for `init`).
function runCli(args, opts = {}) {
  const env = { ...process.env, NODE_NO_WARNINGS: '1' };
  delete env.ORION_API_KEY;
  delete env.ORION_API_URL;
  delete env.XDG_CONFIG_HOME;
  if (opts.home) env.HOME = opts.home;
  Object.assign(env, opts.env || {});

  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(opts.input != null ? opts.input : '');
  });
}

module.exports = { startMock, runCli, CLI, GOOD_TOKEN };
