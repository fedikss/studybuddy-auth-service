'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { signToken, verifyToken, hashPassword, verifyPassword } = require('../src/token');

test('пароль хранится как соль:хеш и проверяется', () => {
  const stored = hashPassword('secret123');
  assert.match(stored, /^[0-9a-f]{32}:[0-9a-f]{64}$/);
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
