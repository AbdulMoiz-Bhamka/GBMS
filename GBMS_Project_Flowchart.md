# GBMS Project Flow Chart

This chart summarizes the current files in the project. It distinguishes workflows connected to the app from database structures that do not yet have an app workflow.

## System architecture and user flow

```mermaid
flowchart TD
    User[Platform or company user] --> UI[React 19 interface<br/>Vite · React Router]
    UI --> Pages[Pages and protected routes<br/>Dashboard · Companies · Users<br/>Inventory · Suppliers · Purchasing<br/>Goods receipts · Barcodes · Material requests]
    Pages --> AuthUI[AuthContext and authService<br/>session token · shared API requests]
    AuthUI -->|JSON + Bearer JWT| API[FastAPI application<br/>/api/v1]
    API --> Auth[JWT validation and current user lookup]
    Auth --> Access[Role and permission checks<br/>company context loaded from database]
    Access --> Modules[Router → service → repository<br/>validation · business rules · SQL]
    Modules --> DB[(SQL Server<br/>GBMS_Database)]
    DB --> Modules
    Modules -->|JSON response| AuthUI
    AuthUI --> Pages
    Pages --> UI
    UI -. Development: Vite proxies /api and /health .-> API
```

## Operational workflows currently represented in the app

```mermaid
flowchart LR
    SA[SUPER_ADMIN] -->|creates and manages| Co[Companies]
    SA -->|sets up| CU[Company users and roles]
    CU --> Login[Login]
    Worker[WORKER] --> Login
    Admin[Company staff] --> Login
    Login --> Token[JWT session]
    Token --> Scope[Backend reloads role, permissions,<br/>company assignment for requests]

    Scope --> Catalogue[Product catalogue<br/>raw materials + finished goods]
    Scope --> Supplier[Suppliers]
    Supplier --> PO[Purchase orders<br/>draft → submitted → received/cancelled]
    PO --> Receipt[Goods receipt linked to PO]
    Receipt --> Lot[Material lot and barcode]
    Receipt --> Ledger[Inventory transaction ledger<br/>stock balance update]
    Catalogue --> Ledger
    Catalogue --> Plans[Finished-good material plan<br/>BOM components]
    Plans -. reference plan only .-> Finished[Finished-good product / barcode]
    Scope --> Barcode[Barcode lookup / labels]
    Scope --> WorkerRequest[Worker scans material barcode<br/>or requests material/cutting label]
    WorkerRequest --> Review[Authorized company user reviews request]
    Review --> Label[Approved or printable label]
    Scope --> Dashboard[Company dashboard metrics]

    Note[Manufacturing execution, consumption genealogy,<br/>quality inspection, and production output are not<br/>connected as end-to-end app workflows yet]
    Plans -. actual consumption not recorded .-> Note
```

## Main code and data map

| Area | Frontend | FastAPI module | Main SQL entities |
|---|---|---|---|
| Entry, login, access | `React (FrontEnd)/GBMS/src/App.jsx`, `src/auth/`, `src/services/authService.js` | `auth`, `users`, `companies`, `roles` | `Users`, `Roles`, `Companies`, `PermissionCatalog`, `UserPermissions`, `PasswordSecurityAudit` |
| Dashboard | `src/pages/Dashboard/` and `src/services/dashboardService.js` | `dashboard` | Products and worker/account data used for overview metrics |
| Product catalogue and stock | `src/pages/Inventory/`, `src/services/inventoryService.js` | `inventory` | `ProductCategories`, `UnitsOfMeasure`, `Products`, `InventoryTransactions`, `FinishedGoodMaterialComponents` |
| Suppliers and purchasing | `src/pages/Suppliers/`, `src/pages/Purchasing/` and their services | `suppliers`, `purchasing` | `Suppliers`, `PurchaseOrders`, `PurchaseOrderItems`, `PurchaseOrderStatusHistory` |
| Receiving and material lots | `src/pages/GoodsReceipts/`, `src/services/goodsReceiptService.js` | `goods_receipts` | `GoodsReceipts`, `GoodsReceiptItems`, `MaterialLots`, `BarcodeRegistry`, `InventoryTransactions` |
| Product barcodes | `src/pages/Barcodes/`, `src/services/barcodeService.js` | `barcodes` (router in `app/modules/barcodes/`) | `Products`, `FinishedGoodMaterialComponents`, `BarcodeRegistry` |
| Worker material handling | `src/pages/Workers/`, `src/services/materialHandlingService.js` | `material_handling` | Material-handling request tables (see migration scripts) |

## Important scope notes

- Company data scope and permissions are enforced by FastAPI and SQL queries; hiding a navigation item in React is not the security boundary.
- The frontend's landing page includes illustrative capabilities and preview values. Treat the protected app routes and backend modules as the evidence of working features.
- SQL also defines production-related entities such as `ProductionWorkOrders`, `ProductionBatches`, `ProductionMaterialConsumptions`, `ProductionStageHistory`, `ProductionBundles`, `QualityInspections`, and `FinishedGoodsRegistrations`. Their presence in SQL does not mean production workflows are implemented in the React app or registered FastAPI routers.
- The existing BOM (`FinishedGoodMaterialComponents`) describes planned material quantities. It does not prove which physical lots were consumed to make a finished item.
- `GBMS_Understanding_Guide.md` and the implementation notes are useful background, but parts describe earlier project states. This chart follows the current source files and SQL scripts where they differ.
- This is a static code and schema review; no tests were run and no live SQL Server connection was inspected.
