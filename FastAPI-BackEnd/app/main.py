# app/main.py
"""FastAPI app construction and router registration."""

from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import ALLOWED_ORIGINS
from app.db.connection import database_connection, database_cursor
from app.modules.auth.router import router as auth_router
from app.modules.barcodes.router import router as barcodes_router
from app.modules.companies.router import router as companies_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.goods_receipts.router import router as goods_receipts_router
from app.modules.inventory.router import router as inventory_router
from app.modules.material_handling.router import router as material_handling_router
from app.modules.purchasing.router import router as purchasing_router
from app.modules.reports.router import router as reports_router
from app.modules.suppliers.router import router as suppliers_router
from app.modules.users.router import router as users_router

app = FastAPI(title="GBMS API", version="1.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/")
def root():
    """Provide a successful response for the service's public base URL."""
    return {
        "status": "ok",
        "service": "GBMS API",
        "health": "/health",
        "docs": "/docs",
    }


@app.head("/", include_in_schema=False)
def root_head():
    """Handle Render's HEAD health probe without a duplicate OpenAPI operation."""
    return Response(status_code=200)


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/ready")
def readiness():
    """Report ready only when the API can reach its configured SQL database."""
    with database_connection() as connection, database_cursor(connection) as cursor:
        cursor.execute("SELECT 1").fetchone()
    return {"status": "ready", "database": "connected"}


app.include_router(auth_router, prefix="/api/v1")
app.include_router(companies_router, prefix="/api/v1")
app.include_router(dashboard_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(inventory_router, prefix="/api/v1")
app.include_router(material_handling_router, prefix="/api/v1")
app.include_router(goods_receipts_router, prefix="/api/v1")
app.include_router(barcodes_router, prefix="/api/v1")
app.include_router(purchasing_router, prefix="/api/v1")
app.include_router(suppliers_router, prefix="/api/v1")
app.include_router(reports_router, prefix="/api/v1")
