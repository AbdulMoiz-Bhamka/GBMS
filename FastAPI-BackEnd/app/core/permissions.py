"""Permission identifiers and role defaults used by API authorization."""

PERMISSION_LABELS = {
    "dashboard.view": "View dashboard",
    "dashboard.company_overview": "View company overview metrics",
    "users.view": "View company users",
    "users.create": "Create company users",
    "users.update": "Edit company users",
    "users.deactivate": "Activate or deactivate users",
    "users.delete": "Permanently delete company users",
    "users.assign_role": "Assign roles and permissions",
    "inventory.view": "View inventory",
    "inventory.create": "Create inventory records",
    "inventory.update": "Edit inventory records",
    "inventory.delete": "Remove products from active inventory",
    "inventory.stock.receive": "Receive stock into inventory",
    "inventory.stock.issue": "Issue stock from inventory",
    "inventory.stock.adjust": "Adjust inventory stock balances",
    "suppliers.view": "View company suppliers",
    "suppliers.create": "Create company suppliers",
    "suppliers.update": "Edit company suppliers",
    "suppliers.deactivate": "Activate or deactivate suppliers",
    "purchasing.view": "View purchase orders",
    "purchasing.create": "Create purchase orders",
    "purchasing.update": "Edit draft purchase orders",
    "purchasing.submit": "Submit purchase orders",
    "purchasing.cancel": "Cancel purchase orders",
    "reports.view": "View company reports",
    "inventory.barcode.manage": "Generate and manage finished-garment barcodes",
    "inventory.material.scan": "Scan raw material labels",
    "inventory.material.request": "Request a remaining-material label",
    "inventory.cutting_box.request": "Request a cutting output box label",
    "inventory.material_request.review": "Review material barcode requests and print labels",
}

WORKER_ROLE = "WORKER"
ALL_PERMISSIONS = tuple(PERMISSION_LABELS)
COMPANY_USER_ROLES = ("SUB_ADMIN", "INVENTORY_USER", WORKER_ROLE)
COMPANY_ADMIN_PERMISSIONS = frozenset(
    {
        "dashboard.view",
        "dashboard.company_overview",
        "users.view",
        "users.create",
        "users.update",
        "users.deactivate",
        "users.delete",
        "users.assign_role",
        "inventory.view",
        "inventory.create",
        "inventory.update",
        "inventory.delete",
        "inventory.material.scan",
        "inventory.material.request",
        "inventory.cutting_box.request",
        "inventory.stock.receive",
        "inventory.stock.issue",
        "inventory.stock.adjust",
        "suppliers.view",
        "suppliers.create",
        "suppliers.update",
        "suppliers.deactivate",
        "purchasing.view",
        "purchasing.create",
        "purchasing.update",
        "purchasing.submit",
        "purchasing.cancel",
        "reports.view",
        "inventory.barcode.manage",
        "inventory.material_request.review",
    }
)
LEGACY_INVENTORY_PERMISSIONS = frozenset(
    {"dashboard.view", "inventory.view", "inventory.create", "inventory.update"}
)


def effective_permissions(role_name, configured, assigned=()):
    if role_name == "SUPER_ADMIN":
        return list(ALL_PERMISSIONS)
    if role_name == WORKER_ROLE:
        worker_allowed = {
            "inventory.material.scan",
            "inventory.material.request",
            "inventory.cutting_box.request",
        }
        # Barcode requests are part of the worker workflow for every company.
        # Keep the role restricted to scan/request operations, but do not make
        # access depend on per-account permission setup.
        return sorted({"dashboard.view", *worker_allowed})
    if role_name == "COMPANY_ADMIN":
        # A company's primary administrator is its owner-level account. Keep
        # its access stable even if an older account was initialized with an
        # empty custom-permissions flag. Other company roles remain granular.
        return sorted(COMPANY_ADMIN_PERMISSIONS)
    if not configured and role_name in COMPANY_USER_ROLES:
        return sorted(LEGACY_INVENTORY_PERMISSIONS)
    return sorted({"dashboard.view", *assigned})


def has_permission(user, permission_code):
    if user.get("role_name") == "SUPER_ADMIN":
        return True
    return permission_code in user.get("permissions", ())
