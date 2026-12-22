/*
   Adds the GBMS material barcode request workflow to an existing SQL Server DB.
   Safe to rerun. Execute this in the database configured for the GBMS API.
*/
IF OBJECT_ID(N'dbo.Products', N'U') IS NULL
BEGIN
    ;THROW 50001, 'dbo.Products does not exist in the current database.', 1;
END;
IF OBJECT_ID(N'dbo.MaterialLots', N'U') IS NULL
BEGIN
    ;THROW 50002, 'dbo.MaterialLots does not exist in the current database.', 1;
END;
GO

IF COL_LENGTH(N'dbo.Products', N'IsDeleted') IS NULL
BEGIN
    ALTER TABLE dbo.Products ADD IsDeleted BIT NOT NULL
        CONSTRAINT DF_Products_IsDeleted DEFAULT (0) WITH VALUES;
END;
GO

IF OBJECT_ID(N'dbo.MaterialHandlingUnits', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MaterialHandlingUnits
    (
        HandlingUnitID BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MaterialHandlingUnits PRIMARY KEY,
        CompanyID INT NOT NULL,
        MaterialLotID BIGINT NOT NULL,
        ProductID INT NOT NULL,
        HandlingUnitType NVARCHAR(24) NOT NULL,
        ParentHandlingUnitID BIGINT NULL,
        OriginalQuantity DECIMAL(18,3) NOT NULL,
        Quantity DECIMAL(18,3) NOT NULL,
        UnitCode NVARCHAR(16) NOT NULL,
        Status NVARCHAR(16) NOT NULL CONSTRAINT DF_MaterialHandlingUnits_Status DEFAULT N'ACTIVE',
        CreatedByUserID INT NOT NULL,
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_MaterialHandlingUnits_CreatedAt DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_MaterialHandlingUnits_UpdatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_MaterialHandlingUnits_Lot FOREIGN KEY (CompanyID,MaterialLotID) REFERENCES dbo.MaterialLots(CompanyID,MaterialLotID),
        CONSTRAINT FK_MaterialHandlingUnits_Product FOREIGN KEY (CompanyID,ProductID) REFERENCES dbo.Products(CompanyID,ProductID),
        CONSTRAINT FK_MaterialHandlingUnits_Parent FOREIGN KEY (CompanyID,ParentHandlingUnitID) REFERENCES dbo.MaterialHandlingUnits(CompanyID,HandlingUnitID),
        CONSTRAINT FK_MaterialHandlingUnits_User FOREIGN KEY (CreatedByUserID) REFERENCES dbo.Users(UserID),
        CONSTRAINT CK_MaterialHandlingUnits_Type CHECK (HandlingUnitType IN (N'ORIGINAL',N'REMAINDER',N'CUTTING_OUTPUT')),
        CONSTRAINT CK_MaterialHandlingUnits_Status CHECK (Status IN (N'ACTIVE',N'SPLIT',N'CONSUMED')),
        CONSTRAINT CK_MaterialHandlingUnits_Quantity CHECK (OriginalQuantity > 0 AND Quantity >= 0 AND Quantity <= OriginalQuantity),
        CONSTRAINT UQ_MaterialHandlingUnits_Company_ID UNIQUE (CompanyID,HandlingUnitID)
    );
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.MaterialHandlingUnits') AND name=N'IX_MaterialHandlingUnits_Lot')
    CREATE INDEX IX_MaterialHandlingUnits_Lot ON dbo.MaterialHandlingUnits(CompanyID,MaterialLotID,CreatedAt DESC);
GO

IF COL_LENGTH(N'dbo.BarcodeRegistry', N'HandlingUnitID') IS NULL
    ALTER TABLE dbo.BarcodeRegistry ADD HandlingUnitID BIGINT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE parent_object_id=OBJECT_ID(N'dbo.BarcodeRegistry') AND name=N'FK_BarcodeRegistry_HandlingUnit')
    ALTER TABLE dbo.BarcodeRegistry ADD CONSTRAINT FK_BarcodeRegistry_HandlingUnit
        FOREIGN KEY (CompanyID,HandlingUnitID) REFERENCES dbo.MaterialHandlingUnits(CompanyID,HandlingUnitID);
GO
IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE parent_object_id=OBJECT_ID(N'dbo.BarcodeRegistry')
      AND name=N'CK_BarcodeRegistry_Entity'
      AND definition NOT LIKE N'%MATERIAL_HANDLING_UNIT%'
)
    ALTER TABLE dbo.BarcodeRegistry DROP CONSTRAINT CK_BarcodeRegistry_Entity;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID(N'dbo.BarcodeRegistry') AND name=N'CK_BarcodeRegistry_Entity')
    ALTER TABLE dbo.BarcodeRegistry ADD CONSTRAINT CK_BarcodeRegistry_Entity CHECK
      ((EntityType=N'PRODUCT_VARIANT' AND ProductID IS NOT NULL AND MaterialLotID IS NULL AND HandlingUnitID IS NULL AND ProductionBatchID IS NULL AND BundleID IS NULL) OR
       (EntityType=N'MATERIAL_LOT' AND ProductID IS NULL AND MaterialLotID IS NOT NULL AND HandlingUnitID IS NULL AND ProductionBatchID IS NULL AND BundleID IS NULL) OR
       (EntityType=N'MATERIAL_HANDLING_UNIT' AND ProductID IS NULL AND MaterialLotID IS NULL AND HandlingUnitID IS NOT NULL AND ProductionBatchID IS NULL AND BundleID IS NULL) OR
       (EntityType=N'PRODUCTION_BATCH' AND ProductID IS NULL AND MaterialLotID IS NULL AND HandlingUnitID IS NULL AND ProductionBatchID IS NOT NULL AND BundleID IS NULL) OR
       (EntityType=N'WIP_BUNDLE' AND ProductID IS NULL AND MaterialLotID IS NULL AND HandlingUnitID IS NULL AND ProductionBatchID IS NULL AND BundleID IS NOT NULL));
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.BarcodeRegistry') AND name=N'IX_BarcodeRegistry_HandlingUnit')
    CREATE INDEX IX_BarcodeRegistry_HandlingUnit ON dbo.BarcodeRegistry(CompanyID,HandlingUnitID) WHERE HandlingUnitID IS NOT NULL;
GO

IF OBJECT_ID(N'dbo.MaterialBarcodeRequests', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MaterialBarcodeRequests
    (
        RequestID BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MaterialBarcodeRequests PRIMARY KEY,
        CompanyID INT NOT NULL,
        RequestedByUserID INT NOT NULL,
        SourceHandlingUnitID BIGINT NOT NULL,
        RequestType NVARCHAR(20) NOT NULL,
        RequestedQuantity DECIMAL(18,3) NOT NULL,
        SourceQuantityAtRequest DECIMAL(18,3) NOT NULL,
        Note NVARCHAR(500) NULL,
        Status NVARCHAR(16) NOT NULL CONSTRAINT DF_MaterialBarcodeRequests_Status DEFAULT N'PENDING',
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_MaterialBarcodeRequests_CreatedAt DEFAULT SYSUTCDATETIME(),
        ReviewedByUserID INT NULL,
        ReviewedAt DATETIME2(0) NULL,
        DecisionNote NVARCHAR(500) NULL,
        GeneratedHandlingUnitID BIGINT NULL,
        IdempotencyKey UNIQUEIDENTIFIER NOT NULL,
        CONSTRAINT FK_MaterialBarcodeRequests_Requester FOREIGN KEY (RequestedByUserID) REFERENCES dbo.Users(UserID),
        CONSTRAINT FK_MaterialBarcodeRequests_Reviewer FOREIGN KEY (ReviewedByUserID) REFERENCES dbo.Users(UserID),
        CONSTRAINT FK_MaterialBarcodeRequests_SourceUnit FOREIGN KEY (CompanyID,SourceHandlingUnitID) REFERENCES dbo.MaterialHandlingUnits(CompanyID,HandlingUnitID),
        CONSTRAINT FK_MaterialBarcodeRequests_GeneratedUnit FOREIGN KEY (CompanyID,GeneratedHandlingUnitID) REFERENCES dbo.MaterialHandlingUnits(CompanyID,HandlingUnitID),
        CONSTRAINT CK_MaterialBarcodeRequests_Type CHECK (RequestType IN (N'REMAINDER',N'CUTTING_OUTPUT',N'REPRINT')),
        CONSTRAINT CK_MaterialBarcodeRequests_Status CHECK (Status IN (N'PENDING',N'APPROVED',N'REJECTED')),
        CONSTRAINT CK_MaterialBarcodeRequests_Quantity CHECK (RequestedQuantity > 0 AND SourceQuantityAtRequest > 0),
        CONSTRAINT UQ_MaterialBarcodeRequests_Company_ID UNIQUE (CompanyID,RequestID),
        CONSTRAINT UQ_MaterialBarcodeRequests_Idempotency UNIQUE (CompanyID,RequestedByUserID,IdempotencyKey)
    );
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.MaterialBarcodeRequests') AND name=N'IX_MaterialBarcodeRequests_Company_Status')
    CREATE INDEX IX_MaterialBarcodeRequests_Company_Status ON dbo.MaterialBarcodeRequests(CompanyID,Status,CreatedAt DESC);
GO

IF OBJECT_ID(N'dbo.MaterialHandlingUnitMovements', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.MaterialHandlingUnitMovements
    (
        MovementID BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_MaterialHandlingUnitMovements PRIMARY KEY,
        CompanyID INT NOT NULL,
        FromHandlingUnitID BIGINT NULL,
        ToHandlingUnitID BIGINT NULL,
        RequestID BIGINT NULL,
        MovementType NVARCHAR(32) NOT NULL,
        Quantity DECIMAL(18,3) NOT NULL,
        PerformedByUserID INT NOT NULL,
        Note NVARCHAR(500) NULL,
        CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_MaterialHandlingUnitMovements_CreatedAt DEFAULT SYSUTCDATETIME(),
        CONSTRAINT FK_MaterialHandlingUnitMovements_From FOREIGN KEY (CompanyID,FromHandlingUnitID) REFERENCES dbo.MaterialHandlingUnits(CompanyID,HandlingUnitID),
        CONSTRAINT FK_MaterialHandlingUnitMovements_To FOREIGN KEY (CompanyID,ToHandlingUnitID) REFERENCES dbo.MaterialHandlingUnits(CompanyID,HandlingUnitID),
        CONSTRAINT FK_MaterialHandlingUnitMovements_Request FOREIGN KEY (CompanyID,RequestID) REFERENCES dbo.MaterialBarcodeRequests(CompanyID,RequestID),
        CONSTRAINT FK_MaterialHandlingUnitMovements_User FOREIGN KEY (PerformedByUserID) REFERENCES dbo.Users(UserID),
        CONSTRAINT CK_MaterialHandlingUnitMovements_Type CHECK (MovementType IN (N'CONSUME_AND_REMAINDER',N'CUTTING_OUTPUT')),
        CONSTRAINT CK_MaterialHandlingUnitMovements_Quantity CHECK (Quantity > 0)
    );
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id=OBJECT_ID(N'dbo.MaterialHandlingUnitMovements') AND name=N'IX_MaterialHandlingUnitMovements_Company_Unit')
    CREATE INDEX IX_MaterialHandlingUnitMovements_Company_Unit ON dbo.MaterialHandlingUnitMovements(CompanyID,FromHandlingUnitID,CreatedAt DESC);
GO

IF OBJECT_ID(N'dbo.PermissionCatalog', N'U') IS NOT NULL
BEGIN
    INSERT INTO dbo.PermissionCatalog (PermissionCode, PermissionName)
    SELECT seed.PermissionCode, seed.PermissionName
    FROM (VALUES
        (N'inventory.material.scan', N'Scan raw material labels'),
        (N'inventory.material.request', N'Request a remaining-material label'),
        (N'inventory.cutting_box.request', N'Request a cutting output box label'),
        (N'inventory.material_request.review', N'Review material barcode requests and print labels')
    ) AS seed(PermissionCode, PermissionName)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.PermissionCatalog p WHERE p.PermissionCode = seed.PermissionCode);
END;
GO

SELECT N'MaterialHandlingUnits' AS TableName, OBJECT_ID(N'dbo.MaterialHandlingUnits') AS ObjectID
UNION ALL SELECT N'MaterialBarcodeRequests', OBJECT_ID(N'dbo.MaterialBarcodeRequests')
UNION ALL SELECT N'MaterialHandlingUnitMovements', OBJECT_ID(N'dbo.MaterialHandlingUnitMovements');
GO
SELECT N'Products.IsDeleted' AS SchemaItem, COL_LENGTH(N'dbo.Products', N'IsDeleted') AS ColumnLength
UNION ALL SELECT N'BarcodeRegistry.HandlingUnitID', COL_LENGTH(N'dbo.BarcodeRegistry', N'HandlingUnitID');
GO
