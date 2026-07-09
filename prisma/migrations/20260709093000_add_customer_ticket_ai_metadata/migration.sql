ALTER TABLE `customer_tickets`
  ADD COLUMN `source` VARCHAR(100) NULL,
  ADD COLUMN `metadata` JSON NULL;
