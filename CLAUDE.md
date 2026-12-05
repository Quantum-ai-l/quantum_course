# QazQuantum

Учебная платформа по квантовым вычислениям (дипломный проект). Владелец — ТОО DigitAlem, продукт называется QazQuantum.

## Где что лежит

- `docs/00-ТЗ-общее.md`, `01-ТЗ-база-данных.md`, `02-ТЗ-бэкенд.md`, `03-ТЗ-фронтенд.md` — ТЗ. Поведение берётся отсюда. Папка `тз/` — копия тех же файлов, при правке ТЗ обновлять обе.
- `docs/platform-design-spec.md`, раздел 5 «Блок стиля» — обязательный визуальный стиль. PNG в `docs/design/` — только примерная раскладка.
- `docs/er-diagram.md` — генерируется (`make er`), руками не править.
- `backend/` — FastAPI + SQLAlchemy async + Alembic + Celery. Код: `app/api/v1` (роуты), `app/services` (логика), `app/models`, `app/schemas`, миграции в `backend/migrations`.
- `frontend/` — Next.js 15 (App Router) + React 19 + Tailwind 3 + next-intl + Better Auth, pnpm. Страницы в `src/app/[locale]`, компоненты в `src/components/<область>`, API-клиент в `src/lib/api.ts`, типы API в `src/lib/api-types.ts` (генерируются `pnpm gen:api`).
- `frontend/messages/{ru,kk,en}.json` — переводы. Любой новый ключ добавлять во все три файла (`pnpm check:messages` это проверяет).

## Стиль

Швейцарский академический стиль: сетка 24×60, отступы 8/16/24/48/96, тонкие линии 1 px вместо теней, радиус 4, без градиентов, «таблеток» и эмодзи, кнопки 44 px. Фиолетовый — только для квантовой нотации, зелёный и красный — только для верно и неверно. Шрифты: Source Serif 4 + IBM Plex Sans/Mono. Интерфейс простой, но не безликий.

## Проверки

Фронтенд (локально, из `frontend/`): `pnpm exec tsc --noEmit`, `pnpm lint`, `pnpm test`.
Бэкенд (в Docker): `docker compose exec backend ruff check .`, `docker compose exec backend mypy app/services app/quantum`, `docker compose exec backend pytest`. Если контейнеры не запущены — `make start`.
Миграции должны проходить вверх, вниз и снова вверх (это проверяет CI).

## Git

Коммиты на русском, коротко, в стиле «Фронт: …», «Бэкенд: …», «Миграция 000N: …», «ТЗ: …». Коммитить только по просьбе пользователя.

## Распределение работы (только для основной сессии)

Основная сессия (Opus) планирует и проверяет, код пишет агент `coder` (Sonnet). Подробные правила — в памяти: delegate-to-sonnet.
