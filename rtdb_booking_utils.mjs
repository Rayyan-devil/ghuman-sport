export function parseBookingTime(value) {
  if (typeof value !== "string") return null;
  const match = /^([1-9]|1[0-2]):([0-5][0-9]) (AM|PM)$/.exec(value);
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

export function countActiveReservations(slot, now = Date.now()) {
  const reservations = slot && slot.reservations;
  if (!reservations || typeof reservations !== "object" || Array.isArray(reservations)) return 0;
  return Object.values(reservations).filter(reservation => {
    return Boolean(
      reservation
      && (reservation.status === "confirmed"
        || (reservation.status === "pending"
          && typeof reservation.expiresAt === "number"
          && reservation.expiresAt > now))
    );
  }).length;
}

export function getSlotCounts(slot, defaultCapacity) {
  const capacity = Number.isInteger(slot && slot.capacity) ? slot.capacity : defaultCapacity;
  const booked = countActiveReservations(slot);
  return { capacity, booked, remaining: Math.max(0, capacity - booked) };
}

export function getPublicSlotCounts(summary, defaultCapacity) {
  const capacity = Number.isInteger(summary && summary.capacity) ? summary.capacity : defaultCapacity;
  const booked = Number.isInteger(summary && summary.booked) ? summary.booked : 0;
  return { capacity, booked, remaining: Math.max(0, capacity - booked) };
}

export function isFutureBooking(date, time, now = new Date()) {
  const parsedTime = parseBookingTime(time);
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(date || "");
  if (!parsedTime || !match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const bookingDate = new Date(year, month - 1, day, parsedTime.hour24, parsedTime.minute);
  if (
    bookingDate.getFullYear() !== year
    || bookingDate.getMonth() !== month - 1
    || bookingDate.getDate() !== day
  ) {
    return false;
  }
  return bookingDate.getTime() > now.getTime();
}
