'use strict';

const { createState, nextId } = require('../shared/store');
const { PROFILES, DEMO_PASSWORD, ADMIN } = require('../shared/seed');
const { hashPassword } = require('./token');

/**
 * Учётные записи: id, e-mail, хеш пароля, роль и статус доступа (active | blocked).
 * Профили (предметы, слоты, рейтинг) живут в core-service.
 */
function createAccounts({ file = null, now = () => new Date() } = {}) {
  const { state, save, close } = createState(file, () => {
    const hash = hashPassword(DEMO_PASSWORD);
    const accounts = PROFILES.map((p) => ({ id: p.id, email: p.email, name: p.name, passHash: hash, role: 'user', status: p.status === 'blocked' ? 'blocked' : 'active', createdAt: now().toISOString() }));
    accounts.push({ id: ADMIN.id, email: ADMIN.email, name: ADMIN.name, passHash: hashPassword(ADMIN.password), role: 'admin', status: 'active', createdAt: now().toISOString() });
    return { accounts };
  });
  const norm = (s) => String(s).trim().toLowerCase();
  return {
    close,
    byId: (id) => state.accounts.find((a) => a.id === id) || null,
    byEmail: (email) => state.accounts.find((a) => norm(a.email) === norm(email)) || null,
    create({ name, email, passHash }) {
      const account = { id: nextId('u', state.accounts), email: email.trim(), name: name.trim(), passHash, role: 'user', status: 'active', createdAt: now().toISOString() };
      state.accounts.push(account);
      save();
      return account;
    },
    setStatus(id, status) {
      const a = state.accounts.find((x) => x.id === id);
      if (a) {
        a.status = status;
        save();
      }
      return a || null;
    },
    remove(id) {
      const i = state.accounts.findIndex((x) => x.id === id);
      if (i >= 0) {
        state.accounts.splice(i, 1);
        save();
      }
    },
  };
}

module.exports = { createAccounts };
