# studybuddy-auth-service

Сервис StudyBuddy: **аутентификация: регистрация, вход, токены, блокировка доступа**. Порт **4001**.

Маршруты: `POST /auth/register`, `POST /auth/login` (публичные, через gateway); `POST /internal/introspect`, `PATCH|DELETE /internal/accounts/:id` (внутренние, нужен заголовок `x-internal-key`). Код: `src/server.js`, `src/accounts.js`, `src/token.js` (scrypt и подписанный токен). Общий код сервисов скопирован в `shared/`.

## Запуск

```bash
npm run lint && npm test      # проверки
PORT=4001 npm start               # запуск (нужен Node.js 20+, зависимостей нет)
docker build -t studybuddy-auth-service .   # образ
```

## Переменные окружения

| Переменная | Назначение |
|---|---|
| `PORT` | порт (по умолчанию 4001) |
| `AUTH_SECRET` | секрет подписи токенов (в production обязателен) |
| `INTERNAL_KEY` | ключ «сервис — сервис» (в production обязателен) |
| `DATA_FILE` | JSON-файл с данными (без него — в памяти) |

## Ветки и слияние в прод

Репозиторий — отдельный проект. `main` — прод. Работаем только в личных ветках `sandbox/<роль>-<номер>`:

- `sandbox/backend-1`, `sandbox/backend-2` — личные ветки двух бэкенд-разработчиков.

```bash
git switch sandbox/backend-1
git fetch origin && git merge origin/main     # подтянуть свежий main
# ... работа, небольшие коммиты (Conventional Commits, ключ Jira в конце) ...
npm run lint && npm test
git push
```

Затем Pull Request **`sandbox/<роль>-<номер>` → `main`**. Проверки CI и «Политика веток» должны быть зелёными, нужен Approve другого участника. После слияния «CD (прод)» публикует образ `ghcr.io/fedikss/studybuddy-auth-service`. Прямые коммиты и force-push в `main` запрещены. Общая схема системы — в репозитории [studybuddy](https://github.com/fedikss/studybuddy).
