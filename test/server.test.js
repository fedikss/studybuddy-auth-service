'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/server');
const { createAccounts } = require('../src/accounts');

const KEY = { 'x-internal-key': 'dev-internal-key' };

async function start(t) {
  const server = createServer({ accounts: createAccounts() });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { port } = server.address();
  return async (method, path, body, headers = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
}

test('регистрация: валидация, уникальность e-mail, dryRun', async (t) => {
  const call = await start(t);
  assert.equal((await call('POST', '/auth/register', { name: '', email: 'x', password: '1' })).status, 400);
  assert.equal((await call('POST', '/auth/register', { name: 'А', email: 'alina@edu.hse.ru', password: 'password1' })).status, 409);
  assert.equal((await call('POST', '/auth/register', { name: 'Новый', email: 'new@edu.ru', password: 'password1', dryRun: true })).status, 200);
  const created = await call('POST', '/auth/register', { name: 'Новый', email: 'new@edu.ru', password: 'password1' });
  assert.equal(created.status, 201);
  assert.ok(created.body.token);
  assert.equal(created.body.account.id, 'u8');
  assert.equal(created.body.account.passHash, undefined, 'хеш пароля не должен уходить наружу');
});

test('вход: неверный пароль 401, заблокированный 403', async (t) => {
  const call = await start(t);
  assert.equal((await call('POST', '/auth/login', { email: 'alina@edu.hse.ru', password: 'bad' })).status, 401);
  assert.equal((await call('POST', '/auth/login', { email: 'ivan.s@mail.ru', password: 'studybuddy1' })).status, 403);
  const ok = await call('POST', '/auth/login', { email: 'ALINA@edu.hse.ru', password: 'studybuddy1' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.account.role, 'user');
});

test('introspect и блокировка доступны только с внутренним ключом', async (t) => {
  const call = await start(t);
  const { token } = (await call('POST', '/auth/login', { email: 'alina@edu.hse.ru', password: 'studybuddy1' })).body;

  assert.equal((await call('POST', '/internal/introspect', { token })).status, 403);
  const active = await call('POST', '/internal/introspect', { token }, KEY);
  assert.deepEqual([active.body.active, active.body.sub, active.body.role], [true, 'u1', 'user']);

  assert.equal((await call('PATCH', '/internal/accounts/u1', { status: 'blocked' })).status, 403);
  assert.equal((await call('PATCH', '/internal/accounts/u1', { status: 'oops' }, KEY)).status, 400);
  assert.equal((await call('PATCH', '/internal/accounts/u1', { status: 'blocked' }, KEY)).status, 200);
  assert.equal((await call('POST', '/internal/introspect', { token }, KEY)).body.active, false, 'после блокировки токен перестаёт работать');
  assert.equal((await call('POST', '/internal/introspect', { token: 'мусор' }, KEY)).body.active, false);
});

test('health и неизвестный маршрут', async (t) => {
  const call = await start(t);
  const h = await call('GET', '/health');
  assert.equal(h.body.service, 'auth-service');
  assert.equal((await call('GET', '/nope')).status, 404);
});
