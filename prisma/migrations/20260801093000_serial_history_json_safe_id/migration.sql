-- The service-history identifier is returned through JSON APIs. Keep it as an
-- integer so it serializes consistently with the rest of the application IDs.
ALTER TABLE "product_serial_service_history"
  ALTER COLUMN "id" TYPE INTEGER;
