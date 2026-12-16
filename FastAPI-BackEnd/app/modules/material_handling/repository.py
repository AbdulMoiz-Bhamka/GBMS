"""Company-scoped parameterized SQL for handling-unit workflows."""


def find_barcode(cursor, company_id, barcode_value):
    return cursor.execute(
        """SELECT b.BarcodeRegistryID,b.EntityType,COALESCE(b.HandlingUnitID,h.HandlingUnitID),
                  h.HandlingUnitType,h.MaterialLotID,h.ProductID,h.Quantity,h.UnitCode,h.Status,
                  p.SKU,p.ProductName,u.UnitName,u.Symbol,l.OriginalQuantity,l.RemainingQuantity,
                  r.ReceiptNumber,po.PurchaseOrderNumber,s.SupplierName,r.ReceivedAt
             FROM dbo.BarcodeRegistry b
             JOIN dbo.MaterialHandlingUnits h ON h.CompanyID=b.CompanyID AND (
                 h.HandlingUnitID=b.HandlingUnitID OR
                 (b.EntityType=N'MATERIAL_LOT' AND h.MaterialLotID=b.MaterialLotID AND h.HandlingUnitType=N'ORIGINAL'))
             JOIN dbo.Products p ON p.CompanyID=h.CompanyID AND p.ProductID=h.ProductID
             JOIN dbo.UnitsOfMeasure u ON u.UnitID=p.UnitID
             LEFT JOIN dbo.MaterialLots l ON l.CompanyID=h.CompanyID AND l.MaterialLotID=h.MaterialLotID
             LEFT JOIN dbo.GoodsReceipts r ON r.CompanyID=l.CompanyID AND r.GoodsReceiptID=l.GoodsReceiptID
             LEFT JOIN dbo.PurchaseOrders po ON po.CompanyID=r.CompanyID AND po.PurchaseOrderID=r.PurchaseOrderID
             LEFT JOIN dbo.Suppliers s ON s.CompanyID=r.CompanyID AND s.SupplierID=r.SupplierID
            WHERE b.CompanyID=? AND b.BarcodeValue=? AND p.IsDeleted=0 AND b.EntityType IN(N'MATERIAL_HANDLING_UNIT',N'MATERIAL_LOT')""",
        company_id, barcode_value,
    ).fetchone()


def linked_barcodes(cursor, company_id, handling_unit_id):
    return cursor.execute(
        """;WITH UnitTree AS (
               SELECT HandlingUnitID, 0 AS Depth
                 FROM dbo.MaterialHandlingUnits
                WHERE CompanyID=? AND HandlingUnitID=?
               UNION ALL
               SELECT child.HandlingUnitID, parent.Depth+1
                 FROM dbo.MaterialHandlingUnits child
                 JOIN UnitTree parent ON child.ParentHandlingUnitID=parent.HandlingUnitID
                WHERE child.CompanyID=?
           )
           SELECT label.BarcodeValue,h.HandlingUnitType,h.Quantity,h.UnitCode,h.Status,tree.Depth
             FROM UnitTree tree
             JOIN dbo.MaterialHandlingUnits h ON h.CompanyID=? AND h.HandlingUnitID=tree.HandlingUnitID
             OUTER APPLY (SELECT TOP (1) b.BarcodeValue FROM dbo.BarcodeRegistry b
                 WHERE b.CompanyID=h.CompanyID AND (b.HandlingUnitID=h.HandlingUnitID OR
                   (b.EntityType=N'MATERIAL_LOT' AND b.MaterialLotID=h.MaterialLotID AND h.HandlingUnitType=N'ORIGINAL'))
                 ORDER BY CASE WHEN b.HandlingUnitID=h.HandlingUnitID THEN 0 ELSE 1 END,b.BarcodeRegistryID) label
            WHERE label.BarcodeValue IS NOT NULL
            ORDER BY tree.Depth, h.HandlingUnitID
            OPTION (MAXRECURSION 100)""",
        company_id, handling_unit_id, company_id, company_id,
    ).fetchall()


def create_request(cursor, company_id, actor_id, source_id, request_type, quantity, source_quantity, note, key):
    return cursor.execute(
        """INSERT INTO dbo.MaterialBarcodeRequests
           (CompanyID,RequestedByUserID,SourceHandlingUnitID,RequestType,RequestedQuantity,SourceQuantityAtRequest,Note,IdempotencyKey)
           OUTPUT INSERTED.RequestID VALUES(?,?,?,?,?,?,?,?)""",
        company_id, actor_id, source_id, request_type, quantity, source_quantity, note, str(key),
    ).fetchone()[0]


def get_request_by_key(cursor, company_id, actor_id, key):
    return cursor.execute(
        "SELECT RequestID,Status FROM dbo.MaterialBarcodeRequests WHERE CompanyID=? AND RequestedByUserID=? AND IdempotencyKey=?",
        company_id, actor_id, str(key),
    ).fetchone()


def list_requests(cursor, company_id, actor_id=None, status=None):
    where = ["q.CompanyID=?"]
    params = [company_id]
    if actor_id is not None:
        where.append("q.RequestedByUserID=?")
        params.append(actor_id)
    if status and status != "ALL":
        where.append("q.Status=?")
        params.append(status)
    return cursor.execute(
        f"""SELECT q.RequestID,q.RequestType,q.Status,q.RequestedQuantity,q.Note,q.CreatedAt,
                   q.RequestedByUserID,requester.FullName,q.SourceHandlingUnitID,src.BarcodeValue,
                   h.HandlingUnitType,q.SourceQuantityAtRequest,h.UnitCode,p.ProductName,p.SKU,
                   s.SupplierName,po.PurchaseOrderNumber,q.ReviewedByUserID,reviewer.FullName,q.ReviewedAt,q.DecisionNote,
                   q.GeneratedHandlingUnitID,outbar.BarcodeValue
              FROM dbo.MaterialBarcodeRequests q
              JOIN dbo.Users requester ON requester.UserID=q.RequestedByUserID
              JOIN dbo.MaterialHandlingUnits h ON h.CompanyID=q.CompanyID AND h.HandlingUnitID=q.SourceHandlingUnitID
              JOIN dbo.Products p ON p.CompanyID=h.CompanyID AND p.ProductID=h.ProductID
              OUTER APPLY (SELECT TOP (1) b.BarcodeValue FROM dbo.BarcodeRegistry b
                  WHERE b.CompanyID=h.CompanyID AND (b.HandlingUnitID=h.HandlingUnitID OR
                    (b.EntityType=N'MATERIAL_LOT' AND b.MaterialLotID=h.MaterialLotID AND h.HandlingUnitType=N'ORIGINAL'))
                  ORDER BY CASE WHEN b.HandlingUnitID=h.HandlingUnitID THEN 0 ELSE 1 END,b.BarcodeRegistryID) src
              LEFT JOIN dbo.MaterialLots l ON l.CompanyID=h.CompanyID AND l.MaterialLotID=h.MaterialLotID
              LEFT JOIN dbo.GoodsReceipts gr ON gr.CompanyID=l.CompanyID AND gr.GoodsReceiptID=l.GoodsReceiptID
              LEFT JOIN dbo.PurchaseOrders po ON po.CompanyID=gr.CompanyID AND po.PurchaseOrderID=gr.PurchaseOrderID
              LEFT JOIN dbo.Suppliers s ON s.CompanyID=gr.CompanyID AND s.SupplierID=gr.SupplierID
              LEFT JOIN dbo.Users reviewer ON reviewer.UserID=q.ReviewedByUserID
              LEFT JOIN dbo.MaterialHandlingUnits outunit ON outunit.CompanyID=q.CompanyID AND outunit.HandlingUnitID=q.GeneratedHandlingUnitID
              OUTER APPLY (SELECT TOP (1) b.BarcodeValue FROM dbo.BarcodeRegistry b
                  WHERE b.CompanyID=outunit.CompanyID AND (b.HandlingUnitID=outunit.HandlingUnitID OR
                    (b.EntityType=N'MATERIAL_LOT' AND b.MaterialLotID=outunit.MaterialLotID AND outunit.HandlingUnitType=N'ORIGINAL'))
                  ORDER BY b.BarcodeRegistryID) outbar
             WHERE {' AND '.join(where)} ORDER BY CASE WHEN q.Status=N'PENDING' THEN 0 ELSE 1 END,q.CreatedAt DESC""",
        *params,
    ).fetchall()


def get_request_for_update(cursor, company_id, request_id):
    return cursor.execute(
        """SELECT q.RequestID,q.RequestType,q.Status,q.RequestedQuantity,q.Note,q.SourceHandlingUnitID,
                  h.MaterialLotID,h.ProductID,h.Quantity,h.UnitCode,h.Status,p.QuantityOnHand,p.ProductType,h.HandlingUnitType
             FROM dbo.MaterialBarcodeRequests q WITH (UPDLOCK,HOLDLOCK)
             JOIN dbo.MaterialHandlingUnits h WITH (UPDLOCK,HOLDLOCK)
               ON h.CompanyID=q.CompanyID AND h.HandlingUnitID=q.SourceHandlingUnitID
             JOIN dbo.Products p WITH (UPDLOCK,HOLDLOCK) ON p.CompanyID=h.CompanyID AND p.ProductID=h.ProductID
            WHERE q.CompanyID=? AND q.RequestID=? AND p.IsDeleted=0""", company_id, request_id,
    ).fetchone()


def decide_request(cursor, company_id, request_id, actor_id, status, note):
    cursor.execute(
        """UPDATE dbo.MaterialBarcodeRequests SET Status=?,ReviewedByUserID=?,ReviewedAt=SYSUTCDATETIME(),DecisionNote=?
            WHERE CompanyID=? AND RequestID=? AND Status=N'PENDING'""",
        status, actor_id, note, company_id, request_id,
    )
    return cursor.rowcount


def create_handling_unit(cursor, company_id, lot_id, product_id, unit_type, parent_unit_id, quantity, unit_code, actor_id):
    return cursor.execute(
        """INSERT INTO dbo.MaterialHandlingUnits(CompanyID,MaterialLotID,ProductID,HandlingUnitType,ParentHandlingUnitID,OriginalQuantity,Quantity,UnitCode,Status,CreatedByUserID)
           OUTPUT INSERTED.HandlingUnitID VALUES(?,?,?,?,?,?,?, ?,N'ACTIVE',?)""",
        company_id, lot_id, product_id, unit_type, parent_unit_id, quantity, quantity, unit_code, actor_id,
    ).fetchone()[0]


def create_barcode(cursor, company_id, value, handling_unit_id, actor_id):
    cursor.execute(
        """INSERT INTO dbo.BarcodeRegistry(CompanyID,BarcodeValue,EntityType,HandlingUnitID,CreatedByUserID)
           VALUES(?,?,N'MATERIAL_HANDLING_UNIT',?,?)""", company_id, value, handling_unit_id, actor_id,
    )


def record_movement(cursor, company_id, from_id, to_id, request_id, movement_type, quantity, actor_id, note):
    cursor.execute(
        """INSERT INTO dbo.MaterialHandlingUnitMovements
           (CompanyID,FromHandlingUnitID,ToHandlingUnitID,RequestID,MovementType,Quantity,PerformedByUserID,Note)
           VALUES(?,?,?,?,?,?,?,?)""", company_id, from_id, to_id, request_id, movement_type, quantity, actor_id, note,
    )


def split_source(cursor, company_id, handling_unit_id, remaining, status):
    cursor.execute(
        "UPDATE dbo.MaterialHandlingUnits SET Quantity=?,Status=?,UpdatedAt=SYSUTCDATETIME() WHERE CompanyID=? AND HandlingUnitID=?",
        remaining, status, company_id, handling_unit_id,
    )


def update_lot_and_product(cursor, company_id, lot_id, product_id, quantity, actor_id, request_id, previous, new_balance):
    cursor.execute(
        "UPDATE dbo.MaterialLots SET RemainingQuantity=RemainingQuantity-? WHERE CompanyID=? AND MaterialLotID=? AND RemainingQuantity>=?",
        quantity, company_id, lot_id, quantity,
    )
    if cursor.rowcount != 1:
        raise ValueError("The material lot no longer has enough quantity.")
    cursor.execute(
        "UPDATE dbo.Products SET QuantityOnHand=? WHERE CompanyID=? AND ProductID=? AND QuantityOnHand=?",
        new_balance, company_id, product_id, previous,
    )
    if cursor.rowcount != 1:
        raise ValueError("Stock changed while this request was being reviewed.")
    cursor.execute(
        """INSERT INTO dbo.InventoryTransactions
           (CompanyID,ProductID,TransactionType,QuantityChanged,PreviousBalance,NewBalance,ReferenceNumber,CreatedByUserID,Notes,IdempotencyKey,MaterialLotID)
           VALUES(?,?,'STOCK_ISSUE',?,?,?,?,?,?,NEWID(),?)""",
        company_id, product_id, -quantity, previous, new_balance, f"CUT-REQ-{request_id}", actor_id,
        "Raw material consumed during approved remainder split.", lot_id,
    )


def mark_request_complete(cursor, company_id, request_id, new_unit_id):
    cursor.execute(
        "UPDATE dbo.MaterialBarcodeRequests SET GeneratedHandlingUnitID=? WHERE CompanyID=? AND RequestID=?",
        new_unit_id, company_id, request_id,
    )
