"""Схемы API сохранённых схем (ТЗ бэкенда, 6.4)."""

import uuid
from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, Field, StringConstraints

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class CircuitIn(BaseModel):
    title: Title
    definition: dict[str, Any]


class CircuitImport(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None = None
    qasm: str = Field(min_length=1)


class CircuitListItem(BaseModel):
    id: uuid.UUID
    title: str
    num_qubits: int
    gates: int
    updated_at: datetime


class CircuitOut(BaseModel):
    id: uuid.UUID
    title: str
    num_qubits: int
    definition: dict[str, Any]
    updated_at: datetime
    editable: bool
