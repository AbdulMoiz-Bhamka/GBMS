import unittest

from app.core.permissions import effective_permissions
from app.main import app
from app.modules.material_handling.schemas import HandlingRequestCreate
from app.modules.material_handling.service import _raise_if_schema_missing, plan_split


class MaterialHandlingTests(unittest.TestCase):
    def test_material_handling_routes_are_registered(self):
        paths = app.openapi()["paths"]
        self.assertIn("/api/v1/material-handling/scan/{barcode_value}", paths)
        self.assertIn("/api/v1/material-handling/requests", paths)
        self.assertIn("/api/v1/material-handling/requests/mine", paths)
        self.assertIn("/api/v1/material-handling/requests/{request_id}/review", paths)
        self.assertIn("/api/v1/material-handling/requests/{request_id}/label", paths)

    def test_worker_permissions_are_limited_to_scan_and_requests(self):
        allowed = effective_permissions("WORKER", True, [
            "inventory.material.scan", "inventory.material.request",
            "inventory.cutting_box.request", "inventory.material_request.review",
            "inventory.view",
        ])
        self.assertEqual(allowed, [
            "dashboard.view", "inventory.cutting_box.request",
            "inventory.material.request", "inventory.material.scan",
        ])

    def test_worker_without_configured_grants_only_gets_dashboard(self):
        self.assertEqual(effective_permissions("WORKER", False, ["inventory.material.scan"]), ["dashboard.view"])

    def test_request_schema_requires_positive_quantity_and_idempotency_key(self):
        data = HandlingRequestCreate(
            barcode_value="GBMS000001HU1234", request_type="REMAINDER", quantity="50",
            idempotency_key="15542e2b-881d-4db7-8ca6-3b6d975c270a",
        )
        self.assertEqual(str(data.quantity), "50")
        with self.assertRaises(Exception):
            HandlingRequestCreate(
                barcode_value="GBMS000001HU1234", request_type="REMAINDER", quantity="0",
                idempotency_key="15542e2b-881d-4db7-8ca6-3b6d975c270a",
            )

    def test_reprint_request_is_supported_without_defining_a_new_quantity(self):
        data = HandlingRequestCreate(
            barcode_value="GBMS000001HU1234", request_type="REPRINT", quantity="20",
            idempotency_key="15542e2b-881d-4db7-8ca6-3b6d975c270a",
        )
        self.assertEqual(data.request_type, "REPRINT")
        from pathlib import Path
        migration = Path(__file__).resolve().parents[1].parent / "SQL Server Query" / "Migrations" / "Material_Handling_Requests.sql"
        sql = migration.resolve().read_text(encoding="utf-8")
        self.assertIn("N'REPRINT'", sql)

    def test_missing_material_request_table_returns_actionable_service_unavailable(self):
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as raised:
            _raise_if_schema_missing(Exception("42S02 Invalid object name 'dbo.MaterialBarcodeRequests'."))
        self.assertEqual(raised.exception.status_code, 503)
        self.assertIn("Material_Handling_Requests.sql", raised.exception.detail)

    def test_remainder_split_issues_used_quantity_once_and_preserves_remainder(self):
        plan = plan_split("REMAINDER", "100", "50")
        self.assertEqual(plan["consumed_quantity"], 50)
        self.assertEqual(plan["stock_issue_quantity"], 50)
        self.assertEqual(plan["target_quantity"], 50)
        self.assertEqual(plan["source_quantity"], 0)
        self.assertEqual(plan["consumed_quantity"] + plan["target_quantity"], 100)

    def test_remainder_greater_than_source_is_rejected(self):
        with self.assertRaises(ValueError):
            plan_split("REMAINDER", "100", "120")

    def test_duplicate_pending_requests_are_blocked_by_migration_constraint(self):
        from pathlib import Path
        migration = Path(__file__).resolve().parents[1].parent / "SQL Server Query" / "Migrations" / "Material_Handling_Requests.sql"
        sql = migration.resolve().read_text(encoding="utf-8")
        self.assertIn("UQ_MaterialBarcodeRequests_OnePendingSourceType", sql)
        self.assertIn("WHERE Status=N'PENDING'", sql)

    def test_cutting_box_transfers_quantity_without_issuing_it_twice(self):
        plan = plan_split("CUTTING_OUTPUT", "100", "40")
        self.assertEqual(plan["source_quantity"] + plan["target_quantity"], 100)
        self.assertEqual(plan["stock_issue_quantity"], 0)

    def test_full_cutting_output_closes_source_unit(self):
        plan = plan_split("CUTTING_OUTPUT", "100", "100")
        self.assertEqual(plan["source_status"], "SPLIT")
        self.assertEqual(plan["source_quantity"], 0)


if __name__ == "__main__":
    unittest.main()
