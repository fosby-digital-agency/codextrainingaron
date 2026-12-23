import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { prepareAccountStore, readAccount, resetPassword, validPassword, verifyCredentials } from './preview-auth.js';
import { makeReport, properties } from './report.js';

const port = Number(process.env.PORT ?? 4173);
const origin = new URL(process.env.PREVIEW_ORIGIN ?? 'http://localhost:' + port);
const local = origin.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(origin.hostname);
if (!local && origin.protocol !== 'https:') throw new Error('PREVIEW_ORIGIN must use HTTPS');

await prepareAccountStore();

const cookieName = local ? 'preview_session' : '__Host-preview_session';
const sessions = new Map();
const idleMs = 30 * 60_000;
const maxAgeMs = 8 * 60 * 60_000;
let attempts = 0;
let checkingPassword = false;
let resetsAt = 0;
const staticFiles = new Map(await Promise.all([
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/app.css', 'app.css', 'text/css; charset=utf-8'],
  ['/app.js', 'app.js', 'text/javascript; charset=utf-8'],
  ['/fonts/dm-sans.woff2', 'fonts/dm-sans.woff2', 'font/woff2'],
  ['/fonts/instrument-serif.woff2', 'fonts/instrument-serif.woff2', 'font/woff2'],
].map(async ([route, file, type]) => [
  route, { type, body: await readFile(new URL('../public/' + file, import.meta.url)) },
])));

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function cookie(value, seconds) {
  return cookieName + '=' + value + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + seconds +
    (local ? '' : '; Secure');
}

function sessionId(req) {
  return req.headers.cookie?.split(';').map(item => item.trim()).find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}

async function getSession(req, now) {
  const id = sessionId(req);
  const session = sessions.get(id);
  if (!session) return;
  if (now >= session.expires || now >= session.idleUntil || session.accountId !== (await readAccount())?.id) {
    sessions.delete(id);
    return;
  }
  session.idleUntil = now + idleMs;
  return session;
}

setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now >= session.expires || now >= session.idleUntil) sessions.delete(id);
  }
}, 60_000).unref();

async function authenticate(req, res, now, reset) {
  if (now >= resetsAt) {
    attempts = 0;
    resetsAt = now + 60_000;
  }
  if (++attempts > 12) return send(res, 429, { error: 'Too many attempts. Try again in a minute.' });
  if (req.headers['content-type'] !== 'application/json') {
    return send(res, 415, { error: 'Expected JSON.' });
  }
  try {
    let body = '';
    for await (const chunk of req.setEncoding('utf8')) {
      body += chunk;
      if (body.length > 4096) return send(res, 413, { error: 'Request is too large.' });
    }
    const { email, password, code } = JSON.parse(body);
    if (typeof email !== 'string' || email.length > 254 ||
        typeof password !== 'string' || password.length > 256) throw new Error();
    if (reset && !validPassword(password)) {
      return send(res, 400, { error: 'Choose a password with at least 15 characters.' });
    }
    if (reset && (typeof code !== 'string' || !/^[A-Za-z0-9_-]{32}$/.test(code))) throw new Error();
    if (checkingPassword) return send(res, 429, { error: 'Sign-in is busy. Try again shortly.' });
    checkingPassword = true;
    let account;
    try {
      if (reset) {
        if (!(await resetPassword(email.trim(), code, password))) throw new Error();
        sessions.clear();
        res.setHeader('Set-Cookie', cookie('', 0));
        return send(res, 200, { reset: true });
      }
      account = await verifyCredentials(email.trim(), password);
    } finally {
      checkingPassword = false;
    }
    if (!account) throw new Error();
    sessions.delete(sessionId(req));
    const id = randomBytes(32).toString('hex');
    const signedInAt = Date.now();
    sessions.set(id, { accountId: account.id, expires: signedInAt + maxAgeMs, idleUntil: signedInAt + idleMs });
    res.setHeader('Set-Cookie', cookie(id, maxAgeMs / 1000));
    return send(res, 200, { authenticated: true });
  } catch {
    return send(res, 401, { error: reset ? 'Email or reset code is invalid or expired.' : 'Email or password is incorrect.' });
  }
}

async function handleRequest(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');

  if (!req.url?.startsWith('/') || req.url.startsWith('//')) return send(res, 400, { error: 'Invalid URL.' });
  const url = new URL(req.url, origin);
  if (url.origin !== origin.origin) return send(res, 400, { error: 'Invalid URL.' });
  const now = Date.now();

  if (req.method === 'POST') {
    if (req.headers.origin !== origin.origin) return send(res, 403, { error: 'Invalid request origin.' });
    if (url.pathname === '/api/login') return authenticate(req, res, now, false);
    if (url.pathname === '/api/reset-password') return authenticate(req, res, now, true);
    if (url.pathname === '/api/logout') {
      sessions.delete(sessionId(req));
      res.setHeader('Set-Cookie', cookie('', 0));
      return send(res, 200, { authenticated: false });
    }
  }

  if (req.method === 'GET') {
    const file = staticFiles.get(url.pathname);
    if (file) {
      res.writeHead(200, { 'Content-Type': file.type });
      return res.end(file.body);
    }
    if (url.pathname === '/api/session') {
      return send(res, 200, { authenticated: Boolean(await getSession(req, now)) });
    }
    if (url.pathname === '/api/report') {
      if (!(await getSession(req, now))) return send(res, 401, { error: 'Sign in to view the report.' });
      const days = url.searchParams.get('days') ?? '7';
      if (!['7', '14', '30'].includes(days)) return send(res, 400, { error: 'Invalid date range.' });
      const property = properties.get(url.searchParams.get('property') ?? 'store');
      if (!property) return send(res, 400, { error: 'Invalid demo property.' });
      return send(res, 200, makeReport(Number(days), new Date(now), property));
    }
  }
  return send(res, 404, { error: 'Page not found.' });
}

const server = http.createServer({ requestTimeout: 10_000 }, (req, res) => {
  handleRequest(req, res).catch(() => {
    if (!res.headersSent) send(res, 500, { error: 'The preview is unavailable. Try again.' });
    else res.end();
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log('Preview listening on 127.0.0.1:' + server.address().port);
});
