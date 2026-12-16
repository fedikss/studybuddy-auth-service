'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createState, nextId } = require('../shared/store');
const { createAccounts } = require('../src/accounts');

let hasSqlite = true;
try {
  require('node:sqlite');
} catch {
  hasSqlite = false;
}
const sqlite = { skip: hasSqlite ? false : 'нужен Node 22.5+ (node:sqlite)' };
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sb-auth-')), 'db', 'auth.sqlite');

test('без файла данные живут в памяти', () => {
  const { state } = createState(null, () => ({ items: [{ id: 'a1' }] }));
  assert.equal(state.items.length, 1);
});

test('nextId выдаёт следующий номер', () => {
  assert.equal(nextId('u', [{ id: 'u3' }, { id: 'u9' }]), 'u10');
  assert.equal(nextId('u', []), 'u1');
});

test('SQLite: данные переживают перезапуск', sqlite, () => {
  const file = tmp();
  const a = createAccounts({ file });
  const created = a.create({ name: 'Тест', email: 'persist@test.ru', passHash: 'h' });
  a.setStatus('u2', 'blocked');
  a.remove('u3');
  a.close();

  const b = createAccounts({ file });
  assert.equal(b.byEmail('persist@test.ru').id, created.id);
  assert.equal(b.byId('u2').status, 'blocked');
  assert.equal(b.byId('u3'), null);
  assert.ok(b.byEmail('admin@studybuddy.ru'), 'демо-данные не затёрты');
  b.close();
});

test('SQLite: демо-данные создаются один раз', sqlite, () => {
  const file = tmp();
  const a = createAccounts({ file });
  a.remove('u1');
  a.close();
  const b = createAccounts({ file });
  assert.equal(b.byId('u1'), null, 'удалённая запись не возвращается при следующем запуске');
  b.close();
});
