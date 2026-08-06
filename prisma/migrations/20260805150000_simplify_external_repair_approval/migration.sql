UPDATE "after_sales_cases"
SET "status" = 'WAITING_TECH_HANDOVER_TO_WAREHOUSE'
WHERE "status" IN (
  'WAITING_OPERATIONS_REPAIR_APPROVAL',
  'OPERATIONS_REPAIR_REVIEW_REQUIRED',
  'WAITING_BOD_REPAIR_APPROVAL'
)
AND EXISTS (
  SELECT 1
  FROM "external_repair_records" err
  WHERE err."case_id" = "after_sales_cases"."id"
    AND err."supervisor_decision" = 'APPROVED'
);
