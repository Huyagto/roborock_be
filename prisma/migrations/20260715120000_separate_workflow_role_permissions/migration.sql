DELETE FROM "role_permissions" AS rp
USING "roles" AS r, "permissions" AS p
WHERE rp."role_id" = r."id"
  AND rp."permission_id" = p."id"
  AND (
    (r."name" = 'OPERATIONS_MANAGER' AND p."key" IN ('purchase_order.send', 'purchase_order.confirm'))
    OR (r."name" = 'BOD' AND p."key" = 'supplier_return.settle')
  );
