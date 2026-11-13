"""ER-диаграмма из актуальных моделей: python scripts/gen_er.py > ../docs/er-diagram.md

Генерирует Mermaid `erDiagram` (отображается на GitHub и в VS Code).
"""

import re
import sys

from sqlalchemy import Table

from app.models import Base


def col_type(col: object) -> str:
    raw = str(getattr(col, "type", "unknown"))
    return re.sub(r"\W+", "_", raw.split("(")[0].strip().lower()) or "unknown"


def entity(table: Table) -> list[str]:
    lines = [f"    {table.name} {{"]
    fk_cols = {fk.parent.name for fk in table.foreign_keys}
    for col in table.columns:
        keys = []
        if col.primary_key:
            keys.append("PK")
        if col.name in fk_cols:
            keys.append("FK")
        key = f" {','.join(keys)}" if keys else ""
        lines.append(f"        {col_type(col)} {col.name}{key}")
    lines.append("    }")
    return lines


def relations(table: Table) -> list[str]:
    out = []
    for fk in sorted(table.foreign_keys, key=lambda f: f.parent.name):
        parent = fk.column.table.name
        optional = fk.parent.nullable
        left = "|o" if optional else "||"
        out.append(f"    {parent} {left}--o{{ {table.name} : {fk.parent.name}")
    return out


def main() -> None:
    tables = sorted(Base.metadata.tables.values(), key=lambda t: t.name)
    out = [
        "# ER-диаграмма базы данных",
        "",
        "Сгенерировано из моделей SQLAlchemy командой `python scripts/gen_er.py`. "
        f"Таблиц: {len(tables)}. Не редактировать вручную.",
        "",
        "```mermaid",
        "erDiagram",
    ]
    for t in tables:
        out.extend(entity(t))
    for t in tables:
        out.extend(relations(t))
    out.append("```")
    sys.stdout.write("\n".join(out) + "\n")


if __name__ == "__main__":
    main()
