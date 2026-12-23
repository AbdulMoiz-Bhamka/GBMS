from datetime import date, timedelta
from datetime import datetime, timezone

from fastapi import HTTPException


def resolve_period(period="monthly", *, start_date=None, end_date=None,
                   year=None, month=None, week=None, today=None):
    """Return a half-open [start, end) date range for report timestamps."""
    today = today or datetime.now(timezone.utc).date()
    selected_year = year or today.year
    try:
        if period == "weekly":
            if start_date is not None:
                start = start_date
                end = start + timedelta(days=7)
            else:
                iso_year = year or today.isocalendar().year
                iso_week = week or today.isocalendar().week
                start = date.fromisocalendar(iso_year, iso_week, 1)
                end = start + timedelta(days=7)
        elif period == "monthly":
            selected_month = month or today.month
            start = date(selected_year, selected_month, 1)
            end = date(selected_year + (selected_month == 12),
                       1 if selected_month == 12 else selected_month + 1, 1)
        elif period == "yearly":
            start = date(selected_year, 1, 1)
            end = date(selected_year + 1, 1, 1)
        elif period == "custom":
            if start_date is None or end_date is None:
                raise HTTPException(422, "Custom reports require start_date and end_date.")
            if end_date < start_date:
                raise HTTPException(422, "end_date must be on or after start_date.")
            start = start_date
            end = end_date + timedelta(days=1)
        else:
            raise HTTPException(422, "period must be weekly, monthly, yearly, or custom.")
    except (ValueError, OverflowError) as exc:
        raise HTTPException(422, "The selected report period is not valid.") from exc
    return start, end
