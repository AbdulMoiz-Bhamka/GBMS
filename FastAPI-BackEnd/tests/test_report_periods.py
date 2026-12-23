from datetime import date

import pytest
from fastapi import HTTPException

from app.modules.reports.periods import resolve_period
from app.modules.reports import repository
from app.core.permissions import effective_permissions


def test_week_uses_iso_monday_to_next_monday_boundary():
    start, end = resolve_period("weekly", year=2026, week=1)
    assert start == date(2025, 12, 29)
    assert end == date(2026, 1, 5)


def test_week_with_selected_start_date_includes_that_day_and_the_next_six():
    start, end = resolve_period("weekly", start_date=date(2026, 12, 1))
    assert (start, end) == (date(2026, 12, 1), date(2026, 12, 8))


def test_monthly_december_has_exclusive_new_year_boundary():
    start, end = resolve_period("monthly", year=2026, month=12)
    assert (start, end) == (date(2026, 12, 1), date(2027, 1, 1))


def test_yearly_period_covers_leap_year():
    start, end = resolve_period("yearly", year=2024)
    assert (start, end) == (date(2024, 1, 1), date(2025, 1, 1))


def test_custom_range_includes_selected_end_date():
    start, end = resolve_period(
        "custom", start_date=date(2026, 3, 4), end_date=date(2026, 3, 8)
    )
    assert (start, end) == (date(2026, 3, 4), date(2026, 3, 9))


@pytest.mark.parametrize(
    "kwargs",
    [
        {"period": "custom", "start_date": date(2026, 3, 9), "end_date": date(2026, 3, 8)},
        {"period": "custom", "start_date": date(2026, 3, 8)},
        {"period": "weekly", "year": 2021, "week": 53},
    ],
)
def test_invalid_periods_return_422(kwargs):
    with pytest.raises(HTTPException) as exc_info:
        resolve_period(**kwargs)
    assert exc_info.value.status_code == 422


class RecordingCursor:
    def __init__(self):
        self.statement = ""
        self.parameters = ()

    def execute(self, statement, *parameters):
        self.statement = statement
        self.parameters = parameters
        return self

    def fetchone(self):
        return (0,)


def test_transaction_count_is_tenant_scoped_and_uses_exclusive_end():
    cursor = RecordingCursor()
    start, end = date(2026, 3, 1), date(2026, 4, 1)
    repository.transaction_count(cursor, 73, start, end, "fabric")
    assert "r.CompanyID=?" in cursor.statement
    assert "r.ReceivedAt>=?" in cursor.statement
    assert "r.ReceivedAt<?" in cursor.statement
    assert cursor.parameters[:3] == (73, start, end)
    assert cursor.parameters[3:] == ("%fabric%",) * 4


def test_reports_permission_defaults_and_remains_explicit_for_other_company_roles():
    assert "reports.view" in effective_permissions("COMPANY_ADMIN", False)
    assert "reports.view" in effective_permissions("SUB_ADMIN", True, ["reports.view"])
    assert "reports.view" not in effective_permissions("SUB_ADMIN", True, [])
    assert "reports.view" not in effective_permissions("WORKER", True, ["reports.view"])
