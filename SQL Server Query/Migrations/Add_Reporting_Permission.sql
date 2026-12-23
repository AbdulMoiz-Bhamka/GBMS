USE [GBMS_Database];
GO

IF OBJECT_ID(N'dbo.PermissionCatalog', N'U') IS NULL
    THROW 50001, 'dbo.PermissionCatalog does not exist in GBMS_Database.', 1;
GO

IF NOT EXISTS (
    SELECT 1 FROM dbo.PermissionCatalog WHERE PermissionCode = N'reports.view'
)
    INSERT INTO dbo.PermissionCatalog (PermissionCode, PermissionName)
    VALUES (N'reports.view', N'View company reports');
GO

SELECT PermissionCode, PermissionName
FROM dbo.PermissionCatalog
WHERE PermissionCode = N'reports.view';
GO
