"""SQL Server aggregations and rows for company purchase receipt reports."""


def summary(cursor, company_id, start, end):
    receipts = cursor.execute(
        """SELECT COUNT_BIG(DISTINCT r.GoodsReceiptID), COUNT_BIG(i.GoodsReceiptItemID),
                  COALESCE(SUM(i.ReceivedQuantity), 0),
                  COALESCE(SUM(CASE WHEN i.UnitCost IS NOT NULL
                                    THEN i.ReceivedQuantity * i.UnitCost ELSE 0 END), 0),
                  COALESCE(SUM(CASE WHEN i.UnitCost IS NULL THEN 1 ELSE 0 END), 0)
             FROM dbo.GoodsReceipts r
             LEFT JOIN dbo.GoodsReceiptItems i
               ON i.CompanyID=r.CompanyID AND i.GoodsReceiptID=r.GoodsReceiptID
            WHERE r.CompanyID=? AND r.ReceivedAt>=? AND r.ReceivedAt<?""",
        company_id, start, end,
    ).fetchone()
    commitments = cursor.execute(
        """SELECT COALESCE(SUM(CASE WHEN pi.UnitCost IS NOT NULL THEN
                       CASE WHEN pi.Quantity-COALESCE(received.ReceivedQuantity,0)>0
                            THEN pi.Quantity-COALESCE(received.ReceivedQuantity,0) ELSE 0 END * pi.UnitCost
                       ELSE 0 END),0),
                  COALESCE(SUM(CASE WHEN pi.UnitCost IS NULL THEN 1 ELSE 0 END),0)
             FROM dbo.PurchaseOrders po
             JOIN dbo.PurchaseOrderItems pi
               ON pi.CompanyID=po.CompanyID AND pi.PurchaseOrderID=po.PurchaseOrderID
             OUTER APPLY (
                 SELECT SUM(gri.ReceivedQuantity) AS ReceivedQuantity
                   FROM dbo.GoodsReceiptItems gri
                  WHERE gri.CompanyID=pi.CompanyID AND gri.PurchaseOrderItemID=pi.PurchaseOrderItemID
             ) received
            WHERE po.CompanyID=? AND po.OrderDate>=? AND po.OrderDate<?
              AND po.Status IN (N'SUBMITTED',N'PARTIALLY_RECEIVED')""",
        company_id, start, end,
    ).fetchone()
    return receipts, commitments


def transaction_count(cursor, company_id, start, end, search=""):
    clauses = ["r.CompanyID=?", "r.ReceivedAt>=?", "r.ReceivedAt<?"]
    params = [company_id, start, end]
    if search:
        clauses.append("(r.ReceiptNumber LIKE ? OR s.SupplierName LIKE ? OR p.ProductName LIKE ? OR p.SKU LIKE ?)")
        params.extend([f"%{search}%"] * 4)
    return cursor.execute(
        """SELECT COUNT_BIG(*)
             FROM dbo.GoodsReceiptItems i
             JOIN dbo.GoodsReceipts r ON r.CompanyID=i.CompanyID AND r.GoodsReceiptID=i.GoodsReceiptID
             JOIN dbo.Suppliers s ON s.CompanyID=r.CompanyID AND s.SupplierID=r.SupplierID
             JOIN dbo.Products p ON p.CompanyID=i.CompanyID AND p.ProductID=i.ProductID
            WHERE """ + " AND ".join(clauses), *params,
    ).fetchone()[0]


def list_transactions(cursor, company_id, start, end, search, sort_by, direction, limit, offset):
    sort_columns = {
        "date": "r.ReceivedAt", "reference": "r.ReceiptNumber",
        "category": "p.ProductType", "description": "p.ProductName", "supplier": "s.SupplierName",
        "amount": "i.ReceivedQuantity*i.UnitCost", "status": "r.ReceivedAt",
    }
    order = sort_columns[sort_by]
    clauses = ["r.CompanyID=?", "r.ReceivedAt>=?", "r.ReceivedAt<?"]
    params = [company_id, start, end]
    if search:
        clauses.append("(r.ReceiptNumber LIKE ? OR s.SupplierName LIKE ? OR p.ProductName LIKE ? OR p.SKU LIKE ?)")
        params.extend([f"%{search}%"] * 4)
    return cursor.execute(
        f"""SELECT r.ReceivedAt,r.ReceiptNumber,p.ProductType,p.ProductName,p.SKU,
                   s.SupplierName,i.ReceivedQuantity,u.UnitCode,i.UnitCost,
                   CASE WHEN i.UnitCost IS NULL THEN NULL ELSE i.ReceivedQuantity*i.UnitCost END AS Amount
              FROM dbo.GoodsReceiptItems i
              JOIN dbo.GoodsReceipts r ON r.CompanyID=i.CompanyID AND r.GoodsReceiptID=i.GoodsReceiptID
              JOIN dbo.Suppliers s ON s.CompanyID=r.CompanyID AND s.SupplierID=r.SupplierID
              JOIN dbo.Products p ON p.CompanyID=i.CompanyID AND p.ProductID=i.ProductID
              JOIN dbo.UnitsOfMeasure u ON u.UnitID=p.UnitID
             WHERE {' AND '.join(clauses)}
             ORDER BY {order} {direction},r.GoodsReceiptID DESC,i.GoodsReceiptItemID DESC
             OFFSET ? ROWS FETCH NEXT ? ROWS ONLY""",
        *params, offset, limit,
    ).fetchall()


def export_transactions(cursor, company_id, start, end, search, sort_by, direction):
    sort_columns = {
        "date": "r.ReceivedAt", "reference": "r.ReceiptNumber",
        "category": "p.ProductType", "description": "p.ProductName", "supplier": "s.SupplierName",
        "amount": "i.ReceivedQuantity*i.UnitCost", "status": "r.ReceivedAt",
    }
    clauses = ["r.CompanyID=?", "r.ReceivedAt>=?", "r.ReceivedAt<?"]
    params = [company_id, start, end]
    if search:
        clauses.append("(r.ReceiptNumber LIKE ? OR s.SupplierName LIKE ? OR p.ProductName LIKE ? OR p.SKU LIKE ?)")
        params.extend([f"%{search}%"] * 4)
    return cursor.execute(
        f"""SELECT r.ReceivedAt,r.ReceiptNumber,p.ProductType,p.ProductName,p.SKU,
                   s.SupplierName,i.ReceivedQuantity,u.UnitCode,
                   CASE WHEN i.UnitCost IS NULL THEN NULL ELSE i.ReceivedQuantity*i.UnitCost END AS Amount
              FROM dbo.GoodsReceiptItems i
              JOIN dbo.GoodsReceipts r ON r.CompanyID=i.CompanyID AND r.GoodsReceiptID=i.GoodsReceiptID
              JOIN dbo.Suppliers s ON s.CompanyID=r.CompanyID AND s.SupplierID=r.SupplierID
              JOIN dbo.Products p ON p.CompanyID=i.CompanyID AND p.ProductID=i.ProductID
              JOIN dbo.UnitsOfMeasure u ON u.UnitID=p.UnitID
             WHERE {' AND '.join(clauses)}
             ORDER BY {sort_columns[sort_by]} {direction},r.GoodsReceiptID DESC,i.GoodsReceiptItemID DESC""",
        *params,
    )


def trends(cursor, company_id, start, end, monthly):
    bucket = "DATEFROMPARTS(YEAR(r.ReceivedAt),MONTH(r.ReceivedAt),1)" if monthly else "CONVERT(date,r.ReceivedAt)"
    return cursor.execute(
        f"""SELECT {bucket} AS PeriodStart,
                   SUM(CASE WHEN i.UnitCost IS NOT NULL THEN i.ReceivedQuantity*i.UnitCost ELSE 0 END) AS Amount,
                   SUM(CASE WHEN i.UnitCost IS NULL THEN 1 ELSE 0 END) AS MissingCostItems
              FROM dbo.GoodsReceiptItems i
              JOIN dbo.GoodsReceipts r ON r.CompanyID=i.CompanyID AND r.GoodsReceiptID=i.GoodsReceiptID
             WHERE r.CompanyID=? AND r.ReceivedAt>=? AND r.ReceivedAt<?
             GROUP BY {bucket} ORDER BY {bucket}""",
        company_id, start, end,
    ).fetchall()
