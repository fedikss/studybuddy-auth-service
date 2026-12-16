'use strict';

const crypto = require('node:crypto');

const ISSUER = 'studybuddy-auth';
const AUDIENCE = 'studybuddy';
const secret = () => process.env.AUTH_SECRET || 'dev-secret-change-me';

const b64u = (value) => Buffer.from(value).toString('base64url');
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');

// ---------- Пароли: scrypt (соль + параметры стоимости хранятся вместе с хешем) ----------
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };

/** Формат хеша: scrypt$N$r$p$соль(base64)$хеш(base64). */
function hashPassword(password, salt = crypto.randomBytes(16)) {
  const { N, r, p, keylen } = SCRYPT;
  const hash = crypto.scryptSync(String(password), salt, keylen, { N, r, p });
  return ['scrypt', N, r, p, salt.toString('base64'), hash.toString('base64')].join('$');
}

/** Старый формат «соль:хеш» (hex, scrypt по умолчанию) — только для проверки и последующего обновления хеша при входе. */
const isLegacy = (stored) => /^[0-9a-f]{32}:[0-9a-f]{64}$/.test(String(stored));
const needsRehash = (stored) => isLegacy(stored);

function verifyPassword(password, stored) {
  if (isLegacy(stored)) {
    const [salt, hash] = String(stored).split(':');
    const known = Buffer.from(hash, 'hex');
    const test = crypto.scryptSync(String(password), salt, known.length);
    return crypto.timingSafeEqual(known, test);
  }
  const parts = String(stored).split('$');
  if (parts[0] !== 'scrypt' || parts.length !== 6) return false;
  const [, N, r, p, salt, hash] = parts;
  const known = Buffer.from(hash, 'base64');
  let test;
  try {
    test = crypto.scryptSync(String(password), Buffer.from(salt, 'base64'), known.length, { N: Number(N), r: Number(r), p: Number(p) });
  } catch {
    return false;
  }
  return known.length === test.length && crypto.timingSafeEqual(known, test);
}

// ---------- JWT (RFC 7519), алгоритм HS256 ----------
/**
 * Подписывает JWT: заголовок.тело.подпись, все части в base64url.
 * Служебные поля: iss, aud, iat, exp, jti (уникальный идентификатор токена).
 */
function signToken(payload, ttlSeconds = 15 * 60) {
  const iat = Math.floor(Date.now() / 1000);
  const claims = { iss: ISSUER, aud: AUDIENCE, jti: crypto.randomUUID(), ...payload, iat, exp: iat + ttlSeconds };
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify(claims));
  const sig = crypto.createHmac('sha256', secret()).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

/** Проверяет подпись, алгоритм, срок действия, издателя и аудиторию. Возвращает claims или null. */
function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [head, body, sig] = parts;
  try {
    const header = JSON.parse(Buffer.from(head, 'base64url').toString('utf8'));
    // алгоритм жёстко зафиксирован: токены с alg=none и подмена алгоритма отвергаются
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null;
    const expected = crypto.createHmac('sha256', secret()).update(`${head}.${body}`).digest();
    const given = Buffer.from(sig, 'base64url');
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (claims.iss !== ISSUER || claims.aud !== AUDIENCE) return null;
    if (!claims.exp || claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

// ---------- Refresh-токены: случайная строка, в базе хранится только её SHA-256 ----------
const newRefreshToken = () => crypto.randomBytes(32).toString('base64url');

module.exports = { hashPassword, verifyPassword, needsRehash, signToken, verifyToken, newRefreshToken, sha256 };
