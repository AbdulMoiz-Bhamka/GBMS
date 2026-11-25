from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class HandlingRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    barcode_value: str = Field(min_length=1, max_length=64)
    request_type: Literal["REMAINDER", "CUTTING_OUTPUT", "REPRINT"]
    quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=3)
    note: str | None = Field(default=None, max_length=500)
    idempotency_key: UUID


class ReviewDecision(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    decision: Literal["APPROVE", "REJECT"]
    note: str | None = Field(default=None, max_length=500)
