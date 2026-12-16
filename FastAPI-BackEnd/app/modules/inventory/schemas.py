from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.core.config import SKU_PATTERN
from app.core.validation import normalize_required_text


class CompanyCategoryCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    category_name: str = Field(min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=300)

    @field_validator("category_name")
    @classmethod
    def category_name_not_blank(cls, value):
        return normalize_required_text(value, "Category name")


class ProductCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    sku: str = Field(min_length=1, max_length=60, pattern=SKU_PATTERN)
    product_name: str = Field(min_length=1, max_length=180)
    product_type: Literal["RAW_MATERIAL", "FINISHED_GOOD"]
    unit_id: int = Field(gt=0)
    category_id: int | None = Field(default=None, gt=0)
    description: str | None = Field(default=None, max_length=1000)
    variant_design: str | None = Field(default=None, max_length=100)
    variant_size: str | None = Field(default=None, max_length=40)
    variant_color: str | None = Field(default=None, max_length=50)
    selling_price: Decimal | None = Field(default=None, ge=0, max_digits=18, decimal_places=2)
    quantity_on_hand: Decimal = Field(default=Decimal("0"), ge=0, max_digits=18, decimal_places=3)
    reorder_level: Decimal = Field(default=Decimal("0"), ge=0, max_digits=18, decimal_places=3)

    @field_validator("product_name")
    @classmethod
    def product_name_not_blank(cls, value):
        return normalize_required_text(value, "Product name")

    @field_validator("sku")
    @classmethod
    def sku_normalized(cls, value):
        return value.upper()

    @field_validator("variant_design", "variant_size", "variant_color")
    @classmethod
    def normalize_variant_text(cls, value):
        return value.strip() or None if value is not None else None


class ProductUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    sku: str | None = Field(default=None, min_length=1, max_length=60, pattern=SKU_PATTERN)
    product_name: str | None = Field(default=None, min_length=1, max_length=180)
    product_type: Literal["RAW_MATERIAL", "FINISHED_GOOD"] | None = None
    unit_id: int | None = Field(default=None, gt=0)
    category_id: int | None = Field(default=None, gt=0)
    description: str | None = Field(default=None, max_length=1000)
    variant_design: str | None = Field(default=None, max_length=100)
    variant_size: str | None = Field(default=None, max_length=40)
    variant_color: str | None = Field(default=None, max_length=50)
    selling_price: Decimal | None = Field(default=None, ge=0, max_digits=18, decimal_places=2)
    reorder_level: Decimal | None = Field(default=None, ge=0, max_digits=18, decimal_places=3)

    @field_validator("product_name")
    @classmethod
    def product_name_not_blank(cls, value):
        return normalize_required_text(value, "Product name") if value is not None else value

    @field_validator("sku")
    @classmethod
    def sku_normalized(cls, value):
        return value.upper() if value is not None else value

    @field_validator("variant_design", "variant_size", "variant_color")
    @classmethod
    def normalize_variant_text(cls, value):
        return value.strip() or None if value is not None else None


class ProductStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    is_active: bool


class ProductDeleteAuthorization(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: str = Field(min_length=1, max_length=1024)


class ProductDeleteConfirm(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    authorization_token: str = Field(min_length=1, max_length=2048)
    confirmation_sku: str = Field(min_length=1, max_length=60)


class StockReceiptCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    received_quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=3)
    supplier_id: int | None = Field(default=None, gt=0)
    purchase_order_id: int | None = Field(default=None, gt=0)
    reference_number: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=1000)
    idempotency_key: UUID


class StockIssueCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    issued_quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=3)
    reference_number: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=1000)
    idempotency_key: UUID


class StockAdjustmentCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    quantity_delta: Decimal = Field(ne=0, max_digits=18, decimal_places=3)
    reference_number: str | None = Field(default=None, max_length=120)
    notes: str = Field(min_length=1, max_length=1000)
    idempotency_key: UUID
