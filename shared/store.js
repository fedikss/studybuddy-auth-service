'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** Простое хранилище: состояние в памяти + необязательный JSON-файл (DATA_FILE). */
function createJsonState(file, seed) {
  let state = null;
  if (file && fs.existsSync(file)) {
    try {
      state = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      state = null;
    }
  }
  if (!state) state = seed();
  const save = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state, null, 2));
  };
  save();
  return { state, save };
}

const nextId = (prefix, list) => {
  const max = list.reduce((m, x) => Math.max(m, Number(String(x.id).slice(prefix.length)) || 0), 0);
  return `${prefix}${max + 1}`;
};

module.exports = { createJsonState, nextId };
