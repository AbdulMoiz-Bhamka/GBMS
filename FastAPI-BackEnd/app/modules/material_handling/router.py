from fastapi import APIRouter, Depends, HTTPException, Query

from app.core.permissions import has_permission
from app.dependencies.auth import get_current_user
from app.dependencies.permissions import require_company_permission
from app.modules.material_handling import service
from app.modules.material_handling.schemas import HandlingRequestCreate, ReviewDecision

router = APIRouter(prefix="/material-handling", tags=["material handling"])


@router.get("/scan/{barcode_value}")
def scan(barcode_value: str, user=Depends(require_company_permission("inventory.material.scan"))):
    return service.scan(user["company_id"], barcode_value)


@router.post("/requests", status_code=201)
def create_request(payload: HandlingRequestCreate, user=Depends(get_current_user)):
    if payload.request_type == "REPRINT":
        allowed = any(has_permission(user, code) for code in ("inventory.material.request", "inventory.cutting_box.request"))
        needed = "inventory.material.request or inventory.cutting_box.request"
    else:
        needed = "inventory.cutting_box.request" if payload.request_type == "CUTTING_OUTPUT" else "inventory.material.request"
        allowed = has_permission(user, needed)
    if user.get("company_id") is None or not allowed:
        raise HTTPException(403, f"Company permission required: {needed}.")
    return service.create_request(user["company_id"], user["user_id"], payload)


@router.get("/requests/mine")
def my_requests(user=Depends(require_company_permission("inventory.material.scan"))):
    return service.list_requests(user["company_id"], actor_id=user["user_id"])


@router.get("/requests")
def requests(status: str | None = Query(default="PENDING", pattern="^(PENDING|APPROVED|REJECTED|ALL)?$"),
             user=Depends(require_company_permission("inventory.material_request.review"))):
    return service.list_requests(user["company_id"], status=status)


@router.post("/requests/{request_id}/review")
def review(request_id: int, payload: ReviewDecision,
           user=Depends(require_company_permission("inventory.material_request.review"))):
    return service.review(user["company_id"], user["user_id"], request_id, payload.decision, payload.note)


@router.get("/requests/{request_id}/label")
def label(request_id: int, user=Depends(require_company_permission("inventory.material_request.review"))):
    return service.label(user["company_id"], request_id)
