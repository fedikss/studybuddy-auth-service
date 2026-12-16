'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { signToken, verifyToken, hashPassword, verifyPassword, needsRehash } = require('../src/token');

test('пароль хранится как scrypt-хеш с солью и проверяется', () => {
  const stored = hashPassword('secret123');
  assert.match(stored, /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
  assert.ok(verifyPassword('secret123', stored));
  assert.ok(!verifyPassword('wrong', stored));
  assert.notEqual(hashPassword('secret123'), stored, 'соль должна быть случайной');
});

test('токен: подпись и срок действия', () => {
  const token = signToken({ sub: 'u1' });
  assert.equal(verifyToken(token).sub, 'u1');
  assert.equal(verifyToken(`${token}x`), null);
  assert.equal(verifyToken(signToken({ sub: 'u1' }, -10)), null);
  assert.equal(verifyToken('мусор'), null);
  assert.equal(verifyToken(undefined), null);
});

test('JWT: три части в base64url, заголовок HS256, стандартные claims', () => {
  const token = signToken({ sub: 'u1', role: 'user' });
  const [h, b, s] = token.split('.');
  assert.ok(h && b && s);
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url').toString()), { alg: 'HS256', typ: 'JWT' });
  const claims = JSON.parse(Buffer.from(b, 'base64url').toString());
  assert.equal(claims.iss, 'studybuddy-auth');
  assert.equal(claims.aud, 'studybuddy');
  assert.ok(claims.jti && claims.iat && claims.exp > claims.iat);
});

test('JWT: подделка тела и alg=none отвергаются', () => {
  const token = signToken({ sub: 'u1', role: 'user' });
  const [h, b, s] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(b, 'base64url').toString()), role: 'admin' })).toString('base64url');
  assert.equal(verifyToken(`${h}.${forged}.${s}`), null);
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  assert.equal(verifyToken(`${none}.${b}.`), null);
  assert.equal(verifyToken(`${none}.${b}.${s}`), null);
});

test('пароль: scrypt с параметрами в хеше, разная соль, неверный хеш не падает', () => {
  const a = hashPassword('secret-pass');
  const b = hashPassword('secret-pass');
  assert.match(a, /^scrypt\$16384\$8\$1\$/);
  assert.notEqual(a, b);
  assert.equal(verifyPassword('secret-pass', a), true);
  assert.equal(verifyPassword('wrong', a), false);
  assert.equal(verifyPassword('x', 'scrypt$garbage'), false);
  assert.equal(verifyPassword('x', 'plain-text'), false);
});

test('старый формат хеша «соль:хеш» принимается и помечается для обновления', () => {
  const crypto = require('node:crypto');
  const salt = crypto.randomBytes(16).toString('hex');
  const legacy = `${salt}:${crypto.scryptSync('old-pass-1', salt, 32).toString('hex')}`;
  assert.equal(verifyPassword('old-pass-1', legacy), true);
  assert.equal(verifyPassword('nope', legacy), false);
  assert.equal(needsRehash(legacy), true);
  assert.equal(needsRehash(hashPassword('x')), false);
});
