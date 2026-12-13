'use strict';

const { createService, fail } = require('../shared/http');
const { requireInternal } = require('../shared/internal');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('./token');
const { createAccounts } = require('./accounts');
const pkg = require('../package.json');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const publicAccount = (a) => ({ id: a.id, email: a.email, name: a.name, role: a.role, status: a.status });

/**
 * Сервис аутентификации.
 *   Публичные (через шлюз):  POST /auth/register, POST /auth/login
 *   Внутренние (x-internal-key): POST /internal/introspect, PATCH|DELETE /internal/accounts/:id
 */
function createServer({ accounts = createAccounts(), now = () => new Date() } = {}) {
  const svc = createService({ name: 'auth-service', version: pkg.version });

  svc.route('POST', '/auth/register', ({ body }) => {
    const errors = [];
    if (typeof body.name !== 'string' || !body.name.trim()) errors.push('Не указано имя');
    if (typeof body.email !== 'string' || !EMAIL_RE.test(body.email)) errors.push('Некорректный e-mail');
    if (typeof body.password !== 'string' || body.password.length < 8) errors.push('Пароль должен быть не короче 8 символов');
    if (errors.length) fail(400, errors.join('; '));
    if (accounts.byEmail(body.email)) fail(409, 'Пользователь с таким e-mail уже есть');
    // dryRun — проверка первого шага регистрации без создания записи
    if (body.dryRun) return { payload: { ok: true } };
    const account = accounts.create({ name: body.name, email: body.email, passHash: hashPassword(body.password) });
    return { status: 201, payload: { token: signToken({ sub: account.id }), account: publicAccount(account) } };
  });

  svc.route('POST', '/auth/login', ({ body }) => {
    const account = accounts.byEmail(body.email || '');
    if (!account || !verifyPassword(body.password || '', account.passHash)) fail(401, 'Неверный e-mail или пароль');
    if (account.status === 'blocked') fail(403, 'Аккаунт заблокирован');
    return { payload: { token: signToken({ sub: account.id }), account: publicAccount(account) } };
  });

  svc.route('POST', '/internal/introspect', ({ headers, body }) => {
    requireInternal(headers);
    const claims = verifyToken(body.token);
    const account = claims && accounts.byId(claims.sub);
    if (!account || account.status === 'blocked') return { payload: { active: false } };
    return { payload: { active: true, sub: account.id, role: account.role, status: account.status } };
  });

  svc.route('PATCH', '/internal/accounts/(?<id>[\\w-]+)', ({ headers, params, body }) => {
    requireInternal(headers);
    if (!['active', 'blocked'].includes(body.status)) fail(400, 'Недопустимый статус');
    const account = accounts.setStatus(params.id, body.status);
    if (!account) fail(404, 'Учётная запись не найдена');
    return { payload: publicAccount(account) };
  });

  svc.route('DELETE', '/internal/accounts/(?<id>[\\w-]+)', ({ headers, params }) => {
    requireInternal(headers);
    accounts.remove(params.id);
    return { payload: { ok: true } };
  });

  return svc.server;
}

module.exports = { createServer };
