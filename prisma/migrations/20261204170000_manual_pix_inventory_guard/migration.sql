CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Payment"
  ADD COLUMN IF NOT EXISTS "pixPayload" TEXT;

ALTER TABLE "Payment"
  ALTER COLUMN "provider" SET DEFAULT 'MANUAL_PIX';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Reservation_no_overlapping_active_room_stays'
  ) THEN
    ALTER TABLE "Reservation"
      ADD CONSTRAINT "Reservation_no_overlapping_active_room_stays"
      EXCLUDE USING gist (
        "roomId" WITH =,
        tsrange("checkinAt", "checkoutAt", '[)') WITH &&
      )
      WHERE ("status" IN ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN'));
  END IF;
END
$$;
