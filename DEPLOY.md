# Деплой

Приложение не развёрнуто. Ниже инструкция, как поднять его самому. Живую ссылку в README не добавляли.

## Что нужно

- Docker и Docker Compose.
- Файл `.env` по образцу `.env.example`. Пароль Postgres в `docker-compose.yml` сейчас `assistant`. Перед машиной, открытой в интернет, смените пользователя, пароль и `DATABASE_URL`.
- Ключ эмбеддингов (`EMBEDDING_BASE_URL`, `EMBEDDING_API_KEY`, модель на 256 чисел) и хотя бы один ключ LLM. `EMBEDDING_PROVIDER=local` поднимает пайплайн без модели, но поиск по хешу не семантический.
- Для GigaChat нужен российский корневой сертификат НУЦ в доверенных. Не отключайте проверку TLS через `NODE_TLS_REJECT_UNAUTHORIZED`.

## Docker Compose

```bash
cp .env.example .env
docker compose up --build
docker compose exec app npm run seed
```

`seed` кладёт вымышленные правила, тарифы и памятки клиники «Северная» из `eval/docs` в сессию `demo`. Эти файлы видят все анонимные сессии. Если ключа эмбеддингов нет, документы останутся в статусе `failed`, и в логе будет текст ошибки, а не нулевые векторы.

Приложение слушает порт 3000. При старте контейнер применяет миграции из `drizzle/`, затем запускает `next start`. Проверка живости: `GET /api/health` (база и расширение vector).

Профиль Ollama:

```bash
docker compose --profile ollama up --build
```

В интерфейсе Ollama нужно выбрать явно. Режим «Авто» её не берёт, чтобы не ходить в выключенный сервис.

## HTTPS через Caddy

Пример конфига: `deploy/Caddyfile`. На VPS добавьте сервис в тот же compose-проект, пробросьте 80 и 443 и подставьте свой домен:

```yaml
caddy:
  image: caddy:2
  ports:
    - "80:80"
    - "443:443"
  volumes:
    - ./deploy/Caddyfile:/etc/caddy/Caddyfile:ro
    - caddy-data:/data
    - caddy-config:/config
  depends_on:
    - app
```

Порт 3000 наружу можно не публиковать: Caddy ходит в `app:3000` по сети Compose.

## Где держать машину

- Домашний сервер. Бесплатно, если есть домен и белый IP без CGNAT и открыты порты 80 и 443. Compose и Caddy те же.
- Российский VPS (Timeweb Cloud, Selectel, Yandex Cloud). Плата от нескольких сотен рублей в месяц, сеть стабильнее домашней.
- Vercel и Neon с pgvector технически подходят, но оплата и доступ из России могут мешать. Это запасной вариант, не основной.

## Публичное демо

Пока демо не публикуется. Если откроете его незнакомцам, уменьшите `DAILY_LIMIT_RUB` и `MAX_UPLOAD_BYTES`: чужие запросы тратят бюджет LLM. Стоимость в интерфейсе — оценка по таблице в `src/lib/llm/pricing.ts`, не счёт провайдера.
