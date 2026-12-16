'use strict';

const { createState, nextId } = require('../shared/store');
const { PROFILES, DEMO_PASSWORD, ADMIN } = require('../shared/seed');
const { hashPassword } = require('./token');

const REFRESH_TTL_MS = 14 * 24 * 3600 * 1000;
const MAX_FAILED = 5;
const LOCK_MS = 15 * 60 * 1000;

/**
 * Учётные записи: id, e-mail, хеш пароля, роль, статус доступа (active | blocked) и счётчик неудачных входов.
 * Refresh-токены лежат в отдельной таблице со связью на аккаунт (ON DELETE CASCADE), хранится только их хеш.
 * Профили (предметы, слоты, рейтинг) живут в core-service.
 */
function createAccounts({ file = null, now = () => new Date() } = {}) {
  const { state, save, close } = createState(
    file,
    () => {
      const hash = hashPassword(DEMO_PASSWORD);
      const accounts = PROFILES.map((p) => ({ id: p.id, email: p.email, name: p.name, passHash: hash, role: 'user', status: p.status === 'blocked' ? 'blocked' : 'active', createdAt: now().toISOString() }));
      accounts.push({ id: ADMIN.id, email: ADMIN.email, name: ADMIN.name, passHash: hashPassword(ADMIN.password), role: 'admin', status: 'active', createdAt: now().toISOString() });
      return { accounts, refreshTokens: [] };
    },
    { refreshTokens: { refs: { accountId: 'accounts' } } },
  );
  const norm = (s) => String(s).trim().toLowerCase();
  const byId = (id) => state.accounts.find((a) => a.id === id) || null;

  return {
    close,
    byId,
    byEmail: (email) => state.accounts.find((a) => norm(a.email) === norm(email)) || null,
    create({ name, email, passHash }) {
      const account = { id: nextId('u', state.accounts), email: email.trim(), name: name.trim(), passHash, role: 'user', status: 'active', createdAt: now().toISOString() };
      state.accounts.push(account);
      save();
      return account;
    },
    setStatus(id, status) {
      const a = byId(id);
      if (a) {
        a.status = status;
        if (status === 'blocked') state.refreshTokens.forEach((t) => t.accountId === id && (t.revoked = true));
        save();
      }
      return a || null;
    },
    setPassword(id, passHash) {
      const a = byId(id);
      if (a) {
        a.passHash = passHash;
        // смена пароля завершает все остальные сессии
        state.refreshTokens.forEach((t) => t.accountId === id && (t.revoked = true));
        save();
      }
    },
    upgradeHash(id, passHash) {
      const a = byId(id);
      if (a) {
        a.passHash = passHash;
        save();
      }
    },
    remove(id) {
      const i = state.accounts.findIndex((x) => x.id === id);
      if (i >= 0) {
        state.accounts.splice(i, 1);
        state.refreshTokens = state.refreshTokens.filter((t) => t.accountId !== id);
        save();
      }
    },

    // ----- защита от подбора пароля -----
    isLocked: (a) => Boolean(a.lockedUntil && new Date(a.lockedUntil) > now()),
    registerFailure(a) {
      a.failedLogins = (a.failedLogins || 0) + 1;
      if (a.failedLogins >= MAX_FAILED) {
        a.lockedUntil = new Date(now().getTime() + LOCK_MS).toISOString();
        a.failedLogins = 0;
      }
      save();
    },
    registerSuccess(a) {
      if (a.failedLogins || a.lockedUntil) {
        a.failedLogins = 0;
        a.lockedUntil = null;
        save();
      }
    },

    // ----- refresh-токены -----
    issueRefresh(accountId, hash) {
      const t = { id: nextId('t', state.refreshTokens), accountId, hash, revoked: false, createdAt: now().toISOString(), expiresAt: new Date(now().getTime() + REFRESH_TTL_MS).toISOString() };
      state.refreshTokens.push(t);
      // чистим просроченные и отозванные старше суток
      const cutoff = now().getTime() - 24 * 3600 * 1000;
      state.refreshTokens = state.refreshTokens.filter((x) => new Date(x.expiresAt).getTime() > now().getTime() && !(x.revoked && new Date(x.createdAt).getTime() < cutoff));
      save();
      return t;
    },
    findRefresh: (hash) => state.refreshTokens.find((t) => t.hash === hash) || null,
    revokeRefresh(t) {
      t.revoked = true;
      save();
    },
    revokeAll(accountId) {
      state.refreshTokens.forEach((t) => t.accountId === accountId && (t.revoked = true));
      save();
    },
    refreshAlive: (t) => !t.revoked && new Date(t.expiresAt) > now(),
  };
}

module.exports = { createAccounts, MAX_FAILED };
