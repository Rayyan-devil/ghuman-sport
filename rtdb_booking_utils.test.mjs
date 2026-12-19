import assert from "node:assert/strict";
import test from "node:test";
import {
  countActiveReservations,
  getPublicSlotCounts,
  getSlotCounts,
  isFutureBooking,
  parseBookingTime
} from "./rtdb_booking_utils.mjs";

test("booking times map to stable keys within the allowed 5 PM to 5 AM window", () => {
  assert.equal(parseBookingTime("5:00 PM").key, "17-00");
  assert.equal(parseBookingTime("12:30 AM").key, "00-30");
  assert.equal(parseBookingTime("5:15 AM"), null);
  assert.equal(parseBookingTime("6:00 AM"), null);
});

test("slot counts use the override and exclude rejected or expired reservations", () => {
  const slot = {
    capacity: 3,
    reservations: {
      confirmed: { status: "confirmed" },
      rejected: { status: "rejected" },
      expired: { status: "pending", expiresAt: 10 }
    }
  };
  assert.equal(countActiveReservations(slot, 20), 1);
  assert.deepEqual(getSlotCounts(slot, 1), { capacity: 3, booked: 1, remaining: 2 });
});

test("public availability reads only the aggregate count values", () => {
  assert.deepEqual(
    getPublicSlotCounts({ capacity: 4, booked: 2, privateReservationData: "ignored" }, 1),
    { capacity: 4, booked: 2, remaining: 2 }
  );
});

test("future booking validation rejects invalid dates and times", () => {
  const now = new Date(2026, 11, 19, 16, 0);
  assert.equal(isFutureBooking("2026-12-19", "5:00 PM", now), true);
  assert.equal(isFutureBooking("2026-12-19", "4:00 PM", now), false);
  assert.equal(isFutureBooking("2026-02-30", "5:00 PM", now), false);
});
