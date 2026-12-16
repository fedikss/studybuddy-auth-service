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
| `DATA_FILE` | путь к базе SQLite, например `data/auth.sqlite` (без него данные только в памяти и пропадают при перезапуске) |

## Ветки (Git Flow)

| Ветка | Назначение |
|---|---|
| `main` | прод: только выпущенные версии (`release/*`, `hotfix/*`) |
| `develop` | интеграция готовых задач, источник для тестового сервера (образ `staging`) |
| `feature/*`, `sandbox/<роль>-<номер>` | задачи и личные ветки разработчиков (``sandbox/backend-1`, `sandbox/backend-2``) → PR в `develop` |
| `release/X.Y.Z` | подготовка релиза (версия, CHANGELOG), PR в `main`, затем `main` → `develop` |
| `hotfix/X.Y.Z` | срочное исправление прода: от `main`, PR в `main` и в `develop` |

```bash
git switch sandbox/backend-1
git fetch origin && git merge origin/develop   # подтянуть свежий develop
# ... работа, небольшие коммиты (Conventional Commits, ключ Jira в конце) ...
npm run lint && npm test
git push
```

Затем Pull Request `sandbox/backend-1` → `develop`: CI (линтер, тесты на Node 20 и 22 или сборка фронтенда, сборка Docker-образа) и «Политика веток» должны быть зелёными, нужен Approve другого участника. После слияния в `develop` «CD» публикует образ `ghcr.io/fedikss/studybuddy-auth-service:staging`; после слияния `release/*` в `main` — `:latest`. Прямые коммиты и force-push в `main` и `develop` запрещены. Полный регламент и схема системы — в репозитории [studybuddy](https://github.com/fedikss/studybuddy) (`docs/GIT_FLOW.md`).
