# API сервиса auth-service

| Метод и путь | Назначение |
|---|---|
| `POST /auth/register` | регистрация (поддерживает `dryRun` для проверки без создания) |
| `POST /auth/login` | вход, возвращает токен |
| `POST /internal/introspect` | проверка токена (служебный вызов от шлюза) |
| `PATCH /internal/accounts/:id` | смена статуса аккаунта (служебный вызов) |
| `DELETE /internal/accounts/:id` | удаление аккаунта (откат регистрации) |
| `GET /health` | проверка работоспособности |

Служебные вызовы (`/internal/*`) требуют заголовок `x-internal-key`.
