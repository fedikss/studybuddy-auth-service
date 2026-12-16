'use strict';

const { createService, fail } = require('../shared/http');
const { requireInternal } = require('../shared/internal');
const { hashPassword, verifyPassword, needsRehash, signToken, verifyToken, newRefreshToken, sha256 } = require('./token');
const { createAccounts } = require('./accounts');
const pkg = require('../package.json');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MAX_PASSWORD = 128; // scrypt дорогой: длинные «пароли» — вектор DoS
const DUMMY_HASH = hashPassword('timing-equalizer');

const publicAccount = (a) => ({ id: a.id, email: a.email, name: a.name, role: a.role, status: a.status });

/**
 * Сервис аутентификации.
 *   Публичные (через шлюз):  POST /auth/register, /auth/login, /auth/refresh, /auth/logout
 *   Внутренние (x-internal-key): POST /internal/introspect, POST /internal/accounts/:id/password, PATCH|DELETE /internal/accounts/:id
 *   Токены: access — JWT HS256 на 15 минут, refresh — случайная строка на 14 дней с ротацией (в базе только хеш).
 */
function createServer({ accounts = createAccounts() } = {}) {
  const svc = createService({ name: 'auth-service', version: pkg.version });

  /** Пара токенов для аккаунта: короткий JWT + refresh-токен (его хеш сохраняется в базе). */
  const issueTokens = (account) => {
    const refreshToken = newRefreshToken();
    accounts.issueRefresh(account.id, sha256(refreshToken));
    return { token: signToken({ sub: account.id, role: account.role }), refreshToken, expiresIn: 15 * 60 };
  };

  svc.route('POST', '/auth/register', ({ body }) => {
    const errors = [];
    if (typeof body.name !== 'string' || !body.name.trim()) errors.push('Не указано имя');
    if (typeof body.email !== 'string' || !EMAIL_RE.test(body.email)) errors.push('Некорректный e-mail');
    if (typeof body.password !== 'string' || body.password.length < 8) errors.push('Пароль должен быть не короче 8 символов');
    else if (body.password.length > MAX_PASSWORD) errors.push('Пароль слишком длинный');
    if (typeof body.name === 'string' && body.name.length > 100) errors.push('Слишком длинное имя');
    if (errors.length) fail(400, errors.join('; '));
    if (accounts.byEmail(body.email)) fail(409, 'Пользователь с таким e-mail уже есть');
    // dryRun — проверка первого шага регистрации без создания записи
    if (body.dryRun) return { payload: { ok: true } };
    const account = accounts.create({ name: body.name, email: body.email, passHash: hashPassword(body.password) });
    return { status: 201, payload: { ...issueTokens(account), account: publicAccount(account) } };
  });

  svc.route('POST', '/auth/login', ({ body }) => {
    const password = typeof body.password === 'string' && body.password.length <= MAX_PASSWORD ? body.password : '';
    const account = accounts.byEmail(typeof body.email === 'string' ? body.email : '');
    if (account && accounts.isLocked(account)) fail(429, 'Слишком много неудачных попыток входа. Попробуйте через 15 минут');
    // для несуществующего e-mail тоже считаем хеш, чтобы время ответа не выдавало наличие аккаунта
    const ok = verifyPassword(password, account ? account.passHash : DUMMY_HASH);
    if (!account || !ok) {
      if (account) accounts.registerFailure(account);
      fail(401, 'Неверный e-mail или пароль');
    }
    if (account.status === 'blocked') fail(403, 'Аккаунт заблокирован');
    accounts.registerSuccess(account);
    if (needsRehash(account.passHash)) accounts.upgradeHash(account.id, hashPassword(password)); // старый формат хеша → новый
    return { payload: { ...issueTokens(account), account: publicAccount(account) } };
  });

  // Обновление сессии. Refresh-токен одноразовый: при обмене выдаётся новый, старый отзывается.
  // Повторное предъявление уже использованного токена считается кражей — отзываются все сессии аккаунта.
  svc.route('POST', '/auth/refresh', ({ body }) => {
    const stored = typeof body.refreshToken === 'string' ? accounts.findRefresh(sha256(body.refreshToken)) : null;
    if (!stored) fail(401, 'Сессия недействительна');
    if (stored.revoked) {
      accounts.revokeAll(stored.accountId);
      fail(401, 'Сессия недействительна');
    }
    const account = accounts.byId(stored.accountId);
    if (!accounts.refreshAlive(stored) || !account || account.status === 'blocked') fail(401, 'Сессия недействительна');
    accounts.revokeRefresh(stored);
    return { payload: { ...issueTokens(account), account: publicAccount(account) } };
  });

  svc.route('POST', '/auth/logout', ({ body }) => {
    const stored = typeof body.refreshToken === 'string' ? accounts.findRefresh(sha256(body.refreshToken)) : null;
    if (stored) accounts.revokeRefresh(stored);
    return { payload: { ok: true } };
  });

  svc.route('POST', '/internal/introspect', ({ headers, body }) => {
    requireInternal(headers);
    const claims = verifyToken(body.token);
    const account = claims && accounts.byId(claims.sub);
    if (!account || account.status === 'blocked') return { payload: { active: false } };
    return { payload: { active: true, sub: account.id, role: account.role, status: account.status } };
  });

  svc.route('POST', '/internal/accounts/(?<id>[\\w-]+)/password', ({ headers, params, body }) => {
    requireInternal(headers);
    const account = accounts.byId(params.id);
    if (!account) fail(404, 'Учётная запись не найдена');
    if (typeof body.current !== 'string' || !verifyPassword(body.current, account.passHash)) fail(403, 'Текущий пароль неверен');
    if (typeof body.next !== 'string' || body.next.length < 8 || body.next.length > MAX_PASSWORD) fail(400, 'Новый пароль должен быть от 8 до 128 символов');
    accounts.setPassword(account.id, hashPassword(body.next));
    return { payload: { ok: true } };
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
