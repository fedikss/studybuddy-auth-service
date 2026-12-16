'use strict';

const fs = require('node:fs');
const path = require('node:path');

const NAME = /^[a-z_]+$/;

/**
 * Хранилище состояния сервиса.
 *  - без file: данные только в памяти (тесты, быстрый запуск);
 *  - с file: база SQLite (встроенный node:sqlite, Node 22.5+), данные переживают перезапуск.
 *
 * Состояние — объект с массивами сущностей (у каждой есть id), например { users: [...], meetings: [...] }.
 * Каждый массив хранится в своей таблице (id, seq, data JSON). Код сервиса работает с обычными
 * массивами, а save() одной транзакцией записывает только изменившиеся строки и удаляет пропавшие.
 */
function createState(file, seed) {
  const initial = seed();
  if (!file) return { state: initial, save() {}, close() {} };

  const { DatabaseSync } = require('node:sqlite');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

  const names = Object.keys(initial);
  for (const name of names) {
    if (!NAME.test(name)) throw new Error(`Недопустимое имя коллекции: ${name}`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${name} (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, data TEXT NOT NULL)`);
  }

  const seeded = db.prepare("SELECT 1 FROM meta WHERE key = 'seeded'").get();
  const state = {};
  const snapshot = {};
  for (const name of names) {
    state[name] = seeded ? db.prepare(`SELECT data FROM ${name} ORDER BY seq`).all().map((r) => JSON.parse(r.data)) : initial[name];
    snapshot[name] = new Map();
    if (seeded) state[name].forEach((item, i) => snapshot[name].set(String(item.id), `${i}|${JSON.stringify(item)}`));
  }

  const upsert = {};
  const remove = {};
  for (const name of names) {
    upsert[name] = db.prepare(`INSERT INTO ${name} (id, seq, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET seq = excluded.seq, data = excluded.data`);
    remove[name] = db.prepare(`DELETE FROM ${name} WHERE id = ?`);
  }

  function save() {
    db.exec('BEGIN');
    try {
      for (const name of names) {
        const seen = new Set();
        state[name].forEach((item, i) => {
          const id = String(item.id);
          const json = JSON.stringify(item);
          seen.add(id);
          if (snapshot[name].get(id) !== `${i}|${json}`) {
            upsert[name].run(id, i, json);
            snapshot[name].set(id, `${i}|${json}`);
          }
        });
        for (const id of [...snapshot[name].keys()]) {
          if (!seen.has(id)) {
            remove[name].run(id);
            snapshot[name].delete(id);
          }
        }
      }
      if (!seeded) db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('seeded', '1')").run();
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  save();
  return { state, save, close: () => db.close() };
}

const nextId = (prefix, list) => {
  const max = list.reduce((m, x) => Math.max(m, Number(String(x.id).slice(prefix.length)) || 0), 0);
  return `${prefix}${max + 1}`;
};

module.exports = { createState, nextId };
