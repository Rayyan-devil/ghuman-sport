const assert = require("node:assert/strict");
const test = require("node:test");
const {
  getSlotCounts,
  parseBookingTime,
  reserveOneSpot
} = require("./booking-utils");

test("booking times stay inside the 5 PM to 5 AM window", () => {
  assert.equal(parseBookingTime("5:00 PM").key, "17-00");
  assert.equal(parseBookingTime("12:00 AM").key, "00-00");
  assert.equal(parseBookingTime("5:00 AM").key, "05-00");
  assert.equal(parseBookingTime("5:30 AM"), null);
  assert.equal(parseBookingTime("6:00 AM"), null);
  assert.equal(parseBookingTime("4:00 PM"), null);
});

test("a full slot rejects another reservation while counting live bookings", () => {
  const now = 1000;
  const firstReservation = {
    uid: "user-1",
    bookingId: "booking-000000000001",
    status: "pending",
    expiresAt: 2000
  };
  const slot = reserveOneSpot(null, firstReservation, 1, now);
  const retriedSlot = reserveOneSpot(slot, firstReservation, 1, now);
  const secondSlot = reserveOneSpot(slot, {
    uid: "user-2",
    bookingId: "booking-000000000002",
    status: "pending",
    expiresAt: 2000
  }, 1, now);

  assert.deepEqual(retriedSlot, slot);
  assert.equal(secondSlot, undefined);
  assert.deepEqual(getSlotCounts(slot, 1, now), { capacity: 1, booked: 1, remaining: 0 });
});

test("a court with two spots admits two bookings and rejects a third", () => {
  const now = 1000;
  const first = reserveOneSpot(null, {
    uid: "user-1",
    bookingId: "booking-000000000001",
    status: "confirmed"
  }, 2, now);
  const second = reserveOneSpot(first, {
    uid: "user-2",
    bookingId: "booking-000000000002",
    status: "confirmed"
  }, 2, now);
  const third = reserveOneSpot(second, {
    uid: "user-3",
    bookingId: "booking-000000000003",
    status: "confirmed"
  }, 2, now);

  assert.equal(third, undefined);
  assert.deepEqual(getSlotCounts(second, 2, now), { capacity: 2, booked: 2, remaining: 0 });
});

test("expired pending reservations stop consuming a spot", () => {
  const slot = {
    capacity: 2,
    reservations: {
      confirmed: { status: "confirmed" },
      active: { status: "pending", expiresAt: 2000 },
      expired: { status: "pending", expiresAt: 900 }
    }
  };
  assert.deepEqual(getSlotCounts(slot, 1, 1000), { capacity: 2, booked: 2, remaining: 0 });
});
