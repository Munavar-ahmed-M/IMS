-- Track partial receipts against purchase order lines and returns against bill lines.
ALTER TABLE "document_items"
ADD COLUMN "received_qty" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN "returned_qty" DECIMAL(12,3) NOT NULL DEFAULT 0;
