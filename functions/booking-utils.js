function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseBookingTime(time) {
  if (typeof time !== "string") return null;
  const match = /^([1-9]|1[0-2]):([0-5][0-9]) (AM|PM)$/.exec(time);
  if (!match) return null;
  const hour12 = Number(match[1]);
  const minute = Number(match[2]);
  const hour24 = (hour12 % 12) + (match[3] === "PM" ? 12 : 0);
  if ((hour24 < 17 && hour24 > 5) || (hour24 === 5 && minute > 0)) return null;
  return {
    hour24,
    minute,
    key: `${String(hour24).padStart(2, "0")}-${String(minute).padStart(2, "0")}`
  };
}

function activeReservations(slot, now = Date.now()) {
  const reservations = isRecord(slot && slot.reservations) ? slot.reservations : {};
  return Object.values(reservations).filter(reservation =>
    isRecord(reservation)
      && (reservation.status === "confirmed"
        || (reservation.status === "pending"
          && typeof reservation.expiresAt === "number"
          && reservation.expiresAt > now))
  );
}

function getSlotCounts(slot, defaultCapacity, now = Date.now()) {
  const capacity = Number.isInteger(slot && slot.capacity) ? slot.capacity : defaultCapacity;
  const booked = activeReservations(slot, now).length;
  return { capacity, booked, remaining: Math.max(0, capacity - booked) };
}

function sameRequest(reservation, uid, bookingId) {
  return Boolean(reservation && reservation.uid === uid && reservation.bookingId === bookingId);
}

function reserveOneSpot(current, reservation, defaultCapacity, now = Date.now()) {
  const slot = isRecord(current) ? current : {
    capacity: defaultCapacity,
    reservations: {}
  };
  const reservations = isRecord(slot.reservations) ? slot.reservations : {};
  if (sameRequest(reservations[reservation.bookingId], reservation.uid, reservation.bookingId)) {
    return slot;
  }
  const capacity = Number.isInteger(slot.capacity) ? slot.capacity : defaultCapacity;
  if (activeReservations(slot, now).length >= capacity) return;
  return {
    ...slot,
    reservations: { ...reservations, [reservation.bookingId]: reservation }
  };
}

module.exports = {
  activeReservations,
  getSlotCounts,
  parseBookingTime,
  reserveOneSpot,
  sameRequest
};
