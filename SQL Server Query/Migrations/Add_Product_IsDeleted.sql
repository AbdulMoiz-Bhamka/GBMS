/* Apply this migration to the SQL Server database used by the Render API. */
IF OBJECT_ID(N'dbo.Products', N'U') IS NULL
BEGIN
    ;THROW 50001, 'dbo.Products does not exist in the current database.', 1;
END;
GO

IF COL_LENGTH(N'dbo.Products', N'IsDeleted') IS NULL
BEGIN
    ALTER TABLE dbo.Products
        ADD IsDeleted BIT NOT NULL
            CONSTRAINT DF_Products_IsDeleted DEFAULT (0) WITH VALUES;
END;
GO

SELECT DB_NAME() AS DatabaseName,
       COL_LENGTH(N'dbo.Products', N'IsDeleted') AS IsDeletedColumnLength;
GO
