from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query

from app.dependencies.permissions import require_company_permission
from app.modules.reports import service

router = APIRouter(prefix="/reports", tags=["company reports"])
Period = Literal["weekly", "monthly", "yearly", "custom"]


def _params(period, start_date, end_date, year, month, week, user):
    return (user["company_id"], period, start_date, end_date, year, month, week)


@router.get("/summary")
def summary(
    period: Period = Query(default="monthly"), start_date: date | None = None,
    end_date: date | None = None, year: int | None = Query(default=None, ge=1900, le=9998),
    month: int | None = Query(default=None, ge=1, le=12), week: int | None = Query(default=None, ge=1, le=53),
    user=Depends(require_company_permission("reports.view")),
):
    return service.get_summary(*_params(period, start_date, end_date, year, month, week, user))


@router.get("/transactions")
def transactions(
    period: Period = Query(default="monthly"), start_date: date | None = None,
    end_date: date | None = None, year: int | None = Query(default=None, ge=1900, le=9998),
    month: int | None = Query(default=None, ge=1, le=12), week: int | None = Query(default=None, ge=1, le=53),
    search: str = Query(default="", max_length=120),
    sort_by: Literal["date", "reference", "category", "description", "supplier", "amount", "status"] = "date",
    direction: Literal["asc", "desc"] = "desc",
    limit: int = Query(default=25, ge=1, le=100), offset: int = Query(default=0, ge=0),
    user=Depends(require_company_permission("reports.view")),
):
    return service.get_transactions(
        *_params(period, start_date, end_date, year, month, week, user),
        search, sort_by, direction.upper(), limit, offset,
    )


@router.get("/trends")
def trends(
    period: Period = Query(default="monthly"), start_date: date | None = None,
    end_date: date | None = None, year: int | None = Query(default=None, ge=1900, le=9998),
    month: int | None = Query(default=None, ge=1, le=12), week: int | None = Query(default=None, ge=1, le=53),
    user=Depends(require_company_permission("reports.view")),
):
    return service.get_trends(*_params(period, start_date, end_date, year, month, week, user))
