"""Transactional material remainder and cutting-output barcode requests."""
import secrets
from decimal import Decimal

import barcode
import pyodbc
from barcode.writer import SVGWriter
from fastapi import HTTPException

from app.db.connection import database_connection, database_cursor
from app.modules.material_handling import repository


def _raise_if_schema_missing(exc):
    message = str(exc)
    if "42S02" in message or "Invalid object name" in message:
        raise HTTPException(
            status_code=503,
            detail="Material barcode tables are missing from the configured database. Run SQL Server Query/GBMS_DB.sql in SQL Server Management Studio, then retry.",
        ) from exc


def _code(company_id):
    return f"GBMS{company_id:06X}HU{secrets.token_hex(8).upper()}"


def plan_split(request_type, source_quantity, requested_quantity):
    source = Decimal(str(source_quantity))
    requested = Decimal(str(requested_quantity))
    if source <= 0 or requested <= 0:
        raise ValueError("Quantities must be greater than zero.")
    if request_type == "REMAINDER":
        if requested >= source:
            raise ValueError("Remaining quantity must be lower than the source quantity.")
        return {"target_quantity": requested, "source_quantity": Decimal("0"),
                "consumed_quantity": source - requested, "stock_issue_quantity": source - requested,
                "target_type": "REMAINDER", "source_status": "SPLIT"}
    if request_type == "CUTTING_OUTPUT":
        if requested > source:
            raise ValueError("Cutting output quantity cannot exceed the source quantity.")
        left = source - requested
        return {"target_quantity": requested, "source_quantity": left,
                "consumed_quantity": Decimal("0"), "stock_issue_quantity": Decimal("0"),
                "target_type": "CUTTING_OUTPUT", "source_status": "SPLIT" if left == 0 else "ACTIVE"}
    raise ValueError("Unknown material handling request type.")


def _serialize(row):
    return {
        "request_id": row[0], "request_type": row[1], "status": row[2],
        "quantity": row[3], "note": row[4], "created_at": row[5],
        "requested_by_user_id": row[6], "requested_by": row[7],
        "source_handling_unit_id": row[8], "source_barcode": row[9],
        "source_unit_type": row[10], "source_quantity": row[11], "unit_code": row[12],
        "product_name": row[13], "sku": row[14], "supplier_name": row[15],
        "purchase_order_number": row[16], "reviewed_by_user_id": row[17],
        "reviewed_by": row[18], "reviewed_at": row[19], "decision_note": row[20],
        "generated_handling_unit_id": row[21], "generated_barcode": row[22],
    }


def scan(company_id, barcode_value):
    with database_connection() as connection, database_cursor(connection) as cursor:
        row = repository.find_barcode(cursor, company_id, barcode_value)
        if not row:
            raise HTTPException(404, "Material barcode was not found for this company.")
        if row[3] not in {"ORIGINAL", "REMAINDER", "CUTTING_OUTPUT"} or row[8] not in {"ACTIVE", "SPLIT"}:
            raise HTTPException(409, "This handling unit is not available for a new request.")
        linked_units = repository.linked_barcodes(cursor, company_id, row[2])
    return {
        "handling_unit_id": row[2], "handling_unit_type": row[3], "material_lot_id": row[4],
        "product_id": row[5], "quantity": row[6], "unit_code": row[7], "status": row[8],
        "sku": row[9], "product_name": row[10], "unit_name": row[11], "unit_symbol": row[12],
        "original_received_quantity": row[13], "lot_remaining_quantity": row[14],
        "receipt_number": row[15], "purchase_order_number": row[16], "supplier_name": row[17],
        "received_at": row[18], "barcode_value": barcode_value,
        "related_barcodes": [
            {"barcode_value": unit[0], "handling_unit_type": unit[1], "quantity": unit[2],
             "unit_code": unit[3], "status": unit[4], "depth": unit[5]}
            for unit in linked_units
        ],
    }


def create_request(company_id, actor_id, payload):
    if not payload.note or not payload.note.strip():
        raise HTTPException(422, "Enter a reason for the barcode request.")
    with database_connection() as connection, database_cursor(connection) as cursor:
        prior = repository.get_request_by_key(cursor, company_id, actor_id, payload.idempotency_key)
        if prior:
            rows = repository.list_requests(cursor, company_id, actor_id)
            item = next((_serialize(r) for r in rows if r[0] == prior[0]), None)
            if item:
                return {**item, "already_processed": True}
        unit = repository.find_barcode(cursor, company_id, payload.barcode_value)
        if not unit:
            raise HTTPException(404, "Material barcode was not found for this company.")
        if unit[8] != "ACTIVE":
            raise HTTPException(409, "This handling unit is not available for a new request.")
        if unit[3] not in {"ORIGINAL", "REMAINDER", "CUTTING_OUTPUT"}:
            raise HTTPException(422, "Only raw-material handling-unit labels can be used here.")
        if payload.request_type != "REPRINT":
            try:
                plan_split(payload.request_type, unit[6], payload.quantity)
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
        elif Decimal(str(payload.quantity)) != Decimal(str(unit[6])):
            raise HTTPException(422, "A reprint request must retain the scanned handling-unit quantity.")
        try:
            request_id = repository.create_request(
                cursor, company_id, actor_id, unit[2], payload.request_type,
                payload.quantity, unit[6], payload.note, payload.idempotency_key,
            )
            connection.commit()
        except pyodbc.IntegrityError as exc:
            connection.rollback()
            raise HTTPException(409, "This request was already submitted.") from exc
        rows = repository.list_requests(cursor, company_id, actor_id)
        result = next(_serialize(r) for r in rows if r[0] == request_id)
    return result


def list_requests(company_id, actor_id=None, status=None):
    try:
        with database_connection() as connection, database_cursor(connection) as cursor:
            rows = repository.list_requests(cursor, company_id, actor_id, status)
    except pyodbc.ProgrammingError as exc:
        _raise_if_schema_missing(exc)
        raise
    return {"items": [_serialize(row) for row in rows]}


def review(company_id, actor_id, request_id, decision, note=None):
    with database_connection() as connection, database_cursor(connection) as cursor:
        row = repository.get_request_for_update(cursor, company_id, request_id)
        if not row:
            raise HTTPException(404, "Barcode request not found for this company.")
        if row[2] != "PENDING":
            raise HTTPException(409, "This barcode request has already been reviewed.")
        if decision == "REJECT":
            repository.decide_request(cursor, company_id, request_id, actor_id, "REJECTED", note)
            connection.commit()
            return {"request_id": request_id, "status": "REJECTED"}
        request_type, qty = row[1], row[3]
        current_qty, current_status, product_balance, product_type = row[8], row[10], row[11], row[12]
        if current_status != "ACTIVE" or product_type != "RAW_MATERIAL":
            raise HTTPException(409, "The source handling unit is no longer available.")
        try:
            plan = plan_split(request_type, current_qty, qty)
        except ValueError as exc:
            raise HTTPException(409, "The request is no longer valid: " + str(exc)) from exc
        if request_type == "REPRINT":
            repository.mark_request_complete(cursor, company_id, request_id, row[5])
            repository.decide_request(cursor, company_id, request_id, actor_id, "APPROVED", note)
            connection.commit()
            existing = repository.list_requests(cursor, company_id, status="APPROVED")
            item = next((r for r in existing if r[0] == request_id), None)
            return {"request_id": request_id, "status": "APPROVED", "barcode_value": item[22] if item else None,
                    "handling_unit_id": row[5], "quantity": qty, "unit_code": row[9],
                    "handling_unit_type": row[13]}
        if request_type == "REMAINDER":
            used = plan["stock_issue_quantity"]
            new_balance = Decimal(str(product_balance)) - used
            if new_balance < 0:
                raise HTTPException(409, "The company stock balance cannot cover the material used.")
            try:
                repository.update_lot_and_product(
                    cursor, company_id, row[6], row[7], used, actor_id, request_id,
                    product_balance, new_balance,
                )
            except ValueError as exc:
                raise HTTPException(409, str(exc)) from exc
            repository.split_source(cursor, company_id, row[5], plan["source_quantity"], plan["source_status"])
            movement_type, new_quantity = "CONSUME_AND_REMAINDER", plan["target_quantity"]
            new_unit_type = plan["target_type"]
        else:
            used = plan["target_quantity"]
            repository.split_source(cursor, company_id, row[5], plan["source_quantity"], plan["source_status"])
            movement_type, new_quantity = "CUTTING_OUTPUT", plan["target_quantity"]
            new_unit_type = plan["target_type"]
        try:
            new_unit_id = repository.create_handling_unit(
                cursor, company_id, row[6], row[7], new_unit_type, row[5], new_quantity, row[9], actor_id,
            )
            code = _code(company_id)
            repository.create_barcode(cursor, company_id, code, new_unit_id, actor_id)
            repository.record_movement(
                cursor, company_id, row[5], new_unit_id, request_id, movement_type, used, actor_id, note,
            )
            repository.mark_request_complete(cursor, company_id, request_id, new_unit_id)
            repository.decide_request(cursor, company_id, request_id, actor_id, "APPROVED", note)
            connection.commit()
        except pyodbc.IntegrityError as exc:
            connection.rollback()
            raise HTTPException(409, "The label could not be saved. Retry the request review.") from exc
        except Exception:
            connection.rollback()
            raise
    return {"request_id": request_id, "status": "APPROVED", "barcode_value": code,
            "handling_unit_id": new_unit_id, "quantity": new_quantity, "unit_code": row[9],
            "handling_unit_type": new_unit_type}


def label(company_id, request_id):
    with database_connection() as connection, database_cursor(connection) as cursor:
        rows = repository.list_requests(cursor, company_id)
        row = next((r for r in rows if r[0] == request_id and r[2] == "APPROVED"), None)
        if not row or not row[22]:
            raise HTTPException(404, "Approved label was not found for this company.")
        svg = barcode.get("code128", row[22], writer=SVGWriter()).render(
            writer_options={"module_width": 0.28, "module_height": 18, "quiet_zone": 4,
                           "font_size": 9, "text_distance": 2, "background": "white", "foreground": "black"}
        )
    return {**_serialize(row), "barcode_svg_base64": __import__("base64").b64encode(svg).decode("ascii")}
