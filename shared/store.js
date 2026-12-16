'use strict';

const fs = require('node:fs');
const path = require('node:path');

const NAME = /^[a-zA-Z_]+$/;

/**
 * Хранилище состояния сервиса.
 *  - без file: данные только в памяти (тесты, быстрый запуск);
 *  - с file: база SQLite (встроенный node:sqlite, Node 22.5+), данные переживают перезапуск.
 *
 * Состояние — объект с массивами сущностей (у каждой есть id), например { users: [...], meetings: [...] }.
 * Каждый массив хранится в своей таблице (id, seq, data JSON). Код сервиса работает с обычными
 * массивами, а save() одной транзакцией записывает только изменившиеся строки и удаляет пропавшие.
 *
 * Связи между таблицами задаёт schema: { коллекция: { refs: { поле: 'родительская_коллекция' }, index: ['поле'] } }.
 * Поля-ссылки выносятся в отдельные столбцы с FOREIGN KEY ... ON DELETE CASCADE (PRAGMA foreign_keys = ON),
 * по ним строится индекс. Родительские коллекции в seed должны идти раньше дочерних.
 */
function createState(file, seed, schema = {}) {
  const initial = seed();
  if (!file) return { state: initial, save() {}, close() {} };

  const { DatabaseSync } = require('node:sqlite');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

  const names = Object.keys(initial);
  for (const name of names) {
    if (!NAME.test(name)) throw new Error(`Недопустимое имя коллекции: ${name}`);
    const refs = (schema[name] && schema[name].refs) || {};
    const extra = Object.entries(refs).map(([field, parent]) => {
      if (!NAME.test(field.toLowerCase()) && !/^[a-zA-Z]+$/.test(field)) throw new Error(`Недопустимое поле: ${field}`);
      if (!names.includes(parent)) throw new Error(`Нет родительской коллекции: ${parent}`);
      return `, ${field} TEXT REFERENCES ${parent}(id) ON DELETE CASCADE`;
    });
    db.exec(`CREATE TABLE IF NOT EXISTS ${name} (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, data TEXT NOT NULL${extra.join('')})`);
    // миграция: таблица создана прежней версией без столбца-ссылки — добавляем столбец и заполняем из JSON
    const have = new Set(db.prepare(`PRAGMA table_info(${name})`).all().map((c) => c.name));
    for (const [field, parent] of Object.entries(refs)) {
      if (have.has(field)) continue;
      db.exec(`ALTER TABLE ${name} ADD COLUMN ${field} TEXT REFERENCES ${parent}(id) ON DELETE CASCADE`);
      db.exec(`UPDATE ${name} SET ${field} = json_extract(data, '$.${field}')`);
    }
    for (const field of Object.keys(refs)) db.exec(`CREATE INDEX IF NOT EXISTS idx_${name}_${field} ON ${name}(${field})`);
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
  const refFields = {};
  const remove = {};
  for (const name of names) {
    const fields = Object.keys((schema[name] && schema[name].refs) || {});
    refFields[name] = fields;
    const cols = ['id', 'seq', 'data', ...fields];
    upsert[name] = db.prepare(`INSERT INTO ${name} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON CONFLICT(id) DO UPDATE SET ${cols.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')}`);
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
            upsert[name].run(id, i, json, ...refFields[name].map((f) => (item[f] == null ? null : String(item[f]))));
            snapshot[name].set(id, `${i}|${json}`);
          }
        });
      }
      // удаляем в обратном порядке: сначала дочерние таблицы, потом родительские
      for (const name of [...names].reverse()) {
        const seen = new Set(state[name].map((item) => String(item.id)));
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
