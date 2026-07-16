CREATE TABLE "customer_ticket_histories" (
    "id" SERIAL NOT NULL,
    "ticket_id" INTEGER NOT NULL,
    "from_status" "TicketStatus",
    "to_status" "TicketStatus" NOT NULL,
    "changed_by" INTEGER NOT NULL,
    "note" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_ticket_histories_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_customer_ticket_history" ON "customer_ticket_histories"("ticket_id", "created_at");

ALTER TABLE "customer_ticket_histories"
ADD CONSTRAINT "customer_ticket_histories_ticket_id_fkey"
FOREIGN KEY ("ticket_id") REFERENCES "customer_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "customer_ticket_histories"
ADD CONSTRAINT "customer_ticket_histories_changed_by_fkey"
FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
