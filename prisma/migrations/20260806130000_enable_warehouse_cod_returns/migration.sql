-- Warehouse must be able to see and advance COD orders that are being
-- returned. Domain-level role checks still restrict the allowed transitions.
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT role_row."id", permission_row."id"
FROM "roles" AS role_row
CROSS JOIN "permissions" AS permission_row
WHERE role_row."name" = 'WAREHOUSE_STAFF'
  AND permission_row."key" IN ('online_order.read', 'online_order.update')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
