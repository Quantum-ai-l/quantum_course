# Замена Makefile для Windows без make: .\make.ps1 up | start | down | migrate | seed | admin <почта> | test | lint | backup | er
param([Parameter(Mandatory = $true)][string]$Task, [string]$Arg)

switch ($Task) {
    'up'      { docker compose up -d --build }
    # без пересборки образов: быстро и без интернета, если зависимости не менялись
    'start'   { docker compose up -d }
    'down'    { docker compose down }
    'migrate' { docker compose exec backend alembic upgrade head }
    'seed'    { docker compose exec backend python -m app.seed }
    'admin'   { docker compose exec backend python -m app.make_admin $Arg }
    'test' {
        docker compose exec backend pytest
        docker compose exec frontend pnpm test
    }
    'lint' {
        docker compose exec backend ruff check .
        docker compose exec backend mypy app/services app/quantum
        docker compose exec frontend pnpm lint
    }
    'backup' {
        New-Item -ItemType Directory -Force backups | Out-Null
        $f = "backups/quantum-$(Get-Date -Format yyyy-MM-dd).dump"
        docker compose exec -T db sh -c 'pg_dump -Fc -U $POSTGRES_USER $POSTGRES_DB' | Set-Content -Encoding Byte $f
    }
    'er' {
        # cmd /c сохраняет байты UTF-8 как есть (PowerShell 5.1 портит кириллицу при перенаправлении)
        cmd /c "docker compose exec -T -e PYTHONPATH=/app backend python scripts/gen_er.py > docs\er-diagram.md"
    }
    default   { Write-Error "Неизвестная задача: $Task" }
}
