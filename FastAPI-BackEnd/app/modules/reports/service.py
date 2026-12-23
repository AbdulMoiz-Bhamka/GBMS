from app.db.connection import database_connection, database_cursor
from app.modules.reports import repository
from app.modules.reports.periods import resolve_period


def _context(company_id, period, start_date, end_date, year, month, week):
    start, end = resolve_period(
        period, start_date=start_date, end_date=end_date,
        year=year, month=month, week=week,
    )
    return start, end


def get_summary(company_id, period, start_date, end_date, year, month, week):
    start, end = _context(company_id, period, start_date, end_date, year, month, week)
    with database_connection() as connection, database_cursor(connection) as cursor:
        receipt, commitment = repository.summary(cursor, company_id, start, end)
    receipt_count, line_count, quantity, known_amount, missing_costs = receipt
    commitment_amount, missing_commitment_costs = commitment
    amount_status = "incomplete" if missing_costs else "available"
    return {
        "period": {"type": period, "start_date": start, "end_date_exclusive": end},
        "sales": {"amount": None, "status": "not_tracked", "message": "Sales transactions are not recorded in GBMS yet."},
        "received_purchases": {
            "amount": None if missing_costs else float(known_amount),
            "status": amount_status,
            "receipt_count": int(receipt_count), "line_count": int(line_count),
            "received_quantity": float(quantity), "missing_cost_line_count": int(missing_costs),
            "message": "Some received items have no recorded unit cost." if missing_costs else None,
        },
        "open_purchase_commitments": {
            "amount": None if missing_commitment_costs else float(commitment_amount),
            "status": "incomplete" if missing_commitment_costs else "available",
            "missing_cost_line_count": int(missing_commitment_costs),
            "message": "Some open purchase order lines have no recorded unit cost." if missing_commitment_costs else None,
        },
        "expenses": {"amount": None, "status": "not_tracked", "message": "Expense transactions are not recorded in GBMS yet."},
        "net_difference": {"amount": None, "status": "not_available", "message": "A financial net difference cannot be calculated without sales and expenses."},
        "transactions": {"count": int(line_count), "label": "Goods receipt lines"},
        "employees": {"count": None, "status": "not_tracked", "message": "Worker accounts are not a complete employee directory."},
    }


def get_transactions(company_id, period, start_date, end_date, year, month, week,
                     search, sort_by, direction, limit, offset):
    start, end = _context(company_id, period, start_date, end_date, year, month, week)
    with database_connection() as connection, database_cursor(connection) as cursor:
        total = repository.transaction_count(cursor, company_id, start, end, search)
        rows = repository.list_transactions(cursor, company_id, start, end, search,
                                             sort_by, direction, limit, offset)
    return {
        "items": [{
            "date": row[0], "reference_number": row[1], "category": row[2],
            "description": row[3], "sku": row[4], "supplier_name": row[5],
            "quantity": float(row[6]), "unit_code": row[7],
            "transaction_type": "RECEIVED_PURCHASE", "amount": None if row[9] is None else float(row[9]),
            "status": "RECEIVED",
        } for row in rows],
        "total": int(total), "limit": limit, "offset": offset,
        "period": {"start_date": start, "end_date_exclusive": end},
    }


def get_trends(company_id, period, start_date, end_date, year, month, week):
    start, end = _context(company_id, period, start_date, end_date, year, month, week)
    # Yearly reports use month buckets; shorter reports use daily buckets.
    with database_connection() as connection, database_cursor(connection) as cursor:
        rows = repository.trends(
            cursor, company_id, start, end,
            period == "yearly" or (end - start).days > 90,
        )
    return {
        "basis": "received purchase value",
        "complete": all(int(row[2] or 0) == 0 for row in rows),
        "items": [{"period_start": row[0], "amount": float(row[1] or 0), "missing_cost_line_count": int(row[2] or 0)} for row in rows],
    }
