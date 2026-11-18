import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const sessionAge = 8 * 60 * 60 * 1000;
const cookieName = 'radprot_session';

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 32);
  return salt.toString('hex') + ':' + hash.toString('hex');
}

export function requireSameOrigin(req, res, next) {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!host || origin !== req.protocol + '://' + host) {
    return res.status(403).send('Разрешены только запросы с этого сайта.');
  }
  next();
}

export function rateLimit({ limit, windowMs, onLimit }) {
  const attempts = new Map();
  let nextCleanup = 0;
  return (req, res, next) => {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [key, attempt] of attempts) {
        if (attempt.until <= now) attempts.delete(key);
      }
      nextCleanup = now + windowMs;
    }
    const key = req.ip;
    let attempt = attempts.get(key);
    if (!attempt || attempt.until <= now) {
      attempt = { count: 0, until: now + windowMs };
      attempts.set(key, attempt);
    }
    if (attempt.count >= limit) {
      res.set('Retry-After', String(Math.ceil((attempt.until - now) / 1000)));
      if (onLimit) return onLimit(req, res);
      return res.status(429).send('Слишком много запросов. Попробуйте позже.');
    }
    attempt.count++;
    next();
  };
}

export function moderatorAuth({ username, passwordHash }) {
  const sessions = new Map();
  const configured = Boolean(username && /^[0-9a-f]{32}:[0-9a-f]{64}$/i.test(passwordHash || ''));
  const cookieOptions = req => ({
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure,
    path: '/admin',
  });

  function sessionToken(req) {
    return (req.headers.cookie || '').match(/(?:^|;\s*)radprot_session=([a-zA-Z0-9_-]{43})(?:;|$)/)?.[1];
  }

  function requireModerator(req, res, next) {
    res.set('Cache-Control', 'no-store');
    const token = sessionToken(req);
    const session = sessions.get(token);
    if (!session || session.expires <= Date.now()) {
      sessions.delete(token);
      if (req.method === 'GET') return res.redirect('/admin/login');
      return res.status(401).send('Требуется вход модератора.');
    }
    req.moderator = session;
    next();
  }

  function requireCsrf(req, res, next) {
    if (req.body.csrf !== req.moderator.csrf) {
      return res.status(403).send('Недействительная форма. Обновите страницу.');
    }
    next();
  }

  async function login(req, res) {
    if (!configured) return false;
    const { username: supplied, password } = req.body;
    if (typeof supplied !== 'string' || typeof password !== 'string' || password.length > 1024) return false;
    const [salt, expected] = passwordHash.split(':').map(value => Buffer.from(value, 'hex'));
    const actual = await derive(password, salt, expected.length);
    if (!timingSafeEqual(actual, expected) || supplied !== username) return false;
    const now = Date.now();
    for (const [key, session] of sessions) {
      if (session.expires <= now) sessions.delete(key);
    }
    sessions.delete(sessionToken(req));
    const token = randomBytes(32).toString('base64url');
    sessions.set(token, { username, expires: now + sessionAge, csrf: randomBytes(32).toString('base64url') });
    res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: sessionAge });
    return true;
  }

  function logout(req, res) {
    sessions.delete(sessionToken(req));
    res.clearCookie(cookieName, cookieOptions(req));
  }

  return { configured, login, logout, requireModerator, requireCsrf };
}
