-- POS orders are owned directly by the staff member who created them.
-- Shift scheduling/timekeeping is no longer part of the system.
ALTER TABLE "pos_orders" DROP CONSTRAINT IF EXISTS "pos_orders_shift_id_fkey";
DROP INDEX IF EXISTS "idx_pos_orders_shift";
ALTER TABLE "pos_orders" DROP COLUMN IF EXISTS "shift_id";

DROP TABLE IF EXISTS "shift_staffs";
DROP TABLE IF EXISTS "shifts";
DROP TYPE IF EXISTS "ShiftStatus";
