.PHONY: up start down migrate seed admin test lint backup er

er:
	docker compose exec -T -e PYTHONPATH=/app backend python scripts/gen_er.py > docs/er-diagram.md

up:
	docker compose up -d --build

# без пересборки образов: быстро и без интернета, если зависимости не менялись
start:
	docker compose up -d

down:
	docker compose down

migrate:
	docker compose exec backend alembic upgrade head

seed:
	docker compose exec backend python -m app.seed

# make admin EMAIL=user@example.com — выдать роль администратора зарегистрированному
admin:
	docker compose exec backend python -m app.make_admin $(EMAIL)

test:
	docker compose exec backend pytest
	docker compose exec frontend pnpm test

lint:
	docker compose exec backend ruff check .
	docker compose exec backend mypy app/services app/quantum
	docker compose exec frontend pnpm lint

backup:
	mkdir -p backups
	docker compose exec -T db sh -c 'pg_dump -Fc -U $$POSTGRES_USER $$POSTGRES_DB' > backups/quantum-$$(date +%F).dump
