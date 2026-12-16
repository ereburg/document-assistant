# Деплой

Локально приложение стартует без ключей и без отдельного Postgres: `npm install && npm run dev`. Ниже варианты, если нужна своя машина или облако.

## Docker Compose

```bash
cp .env.example .env
docker compose up --build
```

Compose поднимает `pgvector/pgvector:pg17` и приложение. `DATABASE_URL` внутри сети Compose указывает на сервис `db`. При старте применяются миграции из `drizzle/`, затем индексируется демо-корпус из `eval/docs`. Приложение слушает порт 3000. Проверка: `GET /api/health` (база и расширение vector).

Пароль Postgres в compose сейчас `assistant`. На машине, открытой в интернет, смените пользователя, пароль и `DATABASE_URL`.

Без ключей эмбеддингов и LLM работает демо: локальный хеш и экстрактивные ответы. Чтобы подключить модель, заполните ключи в `.env` и перезапустите `app`.

Профиль Ollama:

```bash
docker compose --profile ollama up --build
```

В интерфейсе Ollama выбирается явно. «Авто» её не берёт.

Повторная индексация демо-корпуса, если файлы уже «готовы», ничего не переписывает:

```bash
docker compose exec app npm run seed
```

## Свой Postgres и Vercel + Neon

Нужен Postgres с расширением `vector`. На Neon в SQL-редакторе:

```sql
create extension if not exists vector;
```

Бесплатный тариф Neon это умеет. Дальше:

1. Создайте проект Neon, скопируйте строку подключения.
2. Импортируйте репозиторий в Vercel. Framework: Next.js. Команда сборки: `npm run build`.
3. Переменные окружения: `DATABASE_URL` (строка Neon), `EMBEDDING_PROVIDER=local`, при желании ключи LLM из `.env.example`. `EMBEDDING_DIMENSIONS` оставьте 256.
4. Задеплойте. При первом запуске сервер применит миграции и проиндексирует `eval/docs`.
5. Откройте выданный URL. В шапке чата должно быть «Демо», в документах пять файлов клиники «Северная».

Если `CREATE EXTENSION vector` на выбранном хосте недоступен, процесс переходит на встроенный PGlite с pgvector. Демо-корпус при этом поднимается заново после рестарта, свои загрузки между рестартами не сохраняются. Для постоянных данных нужен Postgres с `vector`.

## Публикация на Grok Build

В корне лежит `cursor-app.json` с `"database": "postgres"`. Хост подставляет `DATABASE_URL`. Если у этого Postgres нет расширения `vector`, приложение само включает встроенный PGlite с pgvector и заново индексирует демо-корпус. Ключи моделей не обязательны.

## HTTPS через Caddy

Пример конфига: `deploy/Caddyfile`. На VPS добавьте сервис в тот же compose-проект, пробросьте 80 и 443 и подставьте свой домен.
