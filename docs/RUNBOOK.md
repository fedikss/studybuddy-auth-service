# Запуск и эксплуатация: auth-service

## Локально
```bash
npm start            # порт 4001
curl http://localhost:4001/health
```

## Настройки (переменные окружения)
AUTH_SECRET — секрет подписи токенов (в проде обязателен); INTERNAL_KEY — ключ для служебных вызовов между сервисами; DATA_FILE — файл с данными (по умолчанию демо-данные); PORT — порт (4001).

## Проверка перед PR
```bash
npm run lint && npm test
```

## Docker
```bash
docker build -t studybuddy-auth-service .
docker run --rm -p 4001:4001 studybuddy-auth-service
```
Контейнер сам проверяет `/health` (healthcheck в Dockerfile).
