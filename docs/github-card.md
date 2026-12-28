# Контекст · карточка GitHub

Локальный черновик для согласования. Поле Website оставляем пустым до выбора публичного адреса. Ссылки на 127.0.0.1 работают только при локальном запуске.

## About

Offline PDF search with on-device OCR and highlighted citations. Runs in the browser without an account or API keys. Optional Next.js server with hybrid search and model integrations.

Русский вариант для портфолио

> Поиск по PDF без сети. Браузер распознаёт сканы и выделяет найденную строку в оригинале. Для работы не нужны аккаунт и ключи. Отдельная серверная версия поддерживает гибридный поиск и подключение языковых моделей.

## Topics

`pdf` `ocr` `offline-first` `pwa` `document-search` `full-text-search` `tesseract-js` `pdfjs` `indexeddb` `typescript` `react` `vite` `nextjs` `postgresql` `pgvector` `storybook` `playwright`

## Social preview

[PNG 1280 × 640](web-preview.png) подготовлен для репозитория. У серверной страницы входа остаётся [собственная обложка](../public/login/social-preview.png).

![Контекст Web. Поиск по PDF без сети, ответ и выделенная строка на телефоне](web-preview.png)

## Навигация

| Для чего | Материалы в репозитории | Проверить локально |
| --- | --- | --- |
| Увидеть результат | [Видео Web](web.mp4) · [Галерея](gallery.md) · [Видео Server](context.mp4) | [Открыть демо Web](http://127.0.0.1:6174/) |
| Изучить интерфейс | [Запуск Storybook](../README.md#каталог-интерфейса) · [Сценарии Web](../.storybook/stories/12-browser.stories.tsx) | [Первый визит](http://127.0.0.1:6106/catalog/?path=/story/сценарии-контекст-web--welcome) · [Примеры](http://127.0.0.1:6106/catalog/?path=/story/сценарии-контекст-web--scenarios) |
| Проверить решения | [Архитектура](architecture.svg) · [Кейс OCR](portfolio.md#мелкие-таблицы) · [Поиск](../eval/browser-search.md) | [Запуск Web](../README.md#запуск-web) · [Запуск Server](../README.md#контекст-server) |

Для одновременного просмотра запустите Web по инструкции и в другом терминале выполните `bun run build:storybook` и `bun run preview:storybook --bypass-lock`. Параметр позволяет Vite обслуживать две разные сборки из одного проекта на разных портах.
