const { initializeApp } = require("firebase-admin/app");
const { getDatabase } = require("firebase-admin/database");
const { HttpsError, onCall } = require("firebase-functions/v2/https");
const {
  activeReservations,
  getSlotCounts,
  reserveOneSpot,
  sameRequest
} = require("./booking-utils");
const { validateSiteConfig } = require("./catalog-utils");

initializeApp({
  databaseURL: "https://ghuman-sport-default-rtdb.asia-southeast1.firebasedatabase.app"
});

const database = getDatabase();
const REGION = "asia-southeast1";
const CALLABLE_CORS_ORIGINS = [
  "https://rayyan-devil.github.io",
  "https://ghuman-sport.web.app",
  "https://ghuman-sport.firebaseapp.com",
  "http://127.0.0.1:5500",
  "http://localhost:5500",
  "http://127.0.0.1:5000",
  "http://localhost:5000"
];
const RESERVATION_LEASE_MS = 15 * 60 * 1000;
const MAX_CAPACITY = 500;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
const LEGACY_TIMES = [
  "5:00 PM", "6:00 PM", "7:00 PM", "8:00 PM", "9:00 PM", "10:00 PM",
  "11:00 PM", "12:00 AM", "1:00 AM", "2:00 AM", "3:00 AM", "4:00 AM",
  "5:00 AM"
];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function callableOptions(options = {}) {
  return { region: REGION, cors: CALLABLE_CORS_ORIGINS, ...options };
}

function requireString(value, field, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpsError("invalid-argument", `${field} is required and must be at most ${maxLength} characters.`);
  }
  return value.trim();
}

function requireId(value, field) {
  const id = requireString(value, field, 40);
  if (!ID_PATTERN.test(id)) {
    throw new HttpsError("invalid-argument", `${field} must use lowercase letters, numbers, and hyphens.`);
  }
  return id;
}

async function requireAdmin(request) {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in with an administrator account.");
  }
  const snapshot = await database.ref(`siteConfig/adminUids/${request.auth.uid}`).get();
  if (snapshot.val() !== true) {
    throw new HttpsError("permission-denied", "This account is not authorized to manage the site.");
  }
  return request.auth.uid;
}

async function loadSiteConfig() {
  const snapshot = await database.ref("siteConfig/public").get();
  const config = snapshot.val();
  if (!isRecord(config)) {
    throw new HttpsError(
      "failed-precondition",
      "The site catalog is not initialized. Import site-config.seed.json into Realtime Database at siteConfig/public."
    );
  }
  return config;
}

async function getBookingDetails(data, configOverride, { allowPast = false } = {}) {
  if (!isRecord(data)) {
    throw new HttpsError("invalid-argument", "Choose a court, date, and time.");
  }
  const courtId = requireId(data.courtId, "Court ID");
  const date = typeof data.date === "string" ? data.date : "";
  const time = typeof data.time === "string" ? data.time : "";
  const dateMatch = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(date);
  const config = configOverride || await loadSiteConfig();
  const court = isRecord(config.courts) ? config.courts[courtId] : null;
  const timeIndex = Array.isArray(config.bookingTimes) ? config.bookingTimes.indexOf(time) : -1;
  const parsedTime = parseBookingTime(time);

  if (!court || court.active !== true || timeIndex < 0 || !parsedTime) {
    throw new HttpsError("invalid-argument", "Choose a valid active court and booking time.");
  }
  if (!dateMatch) throw new HttpsError("invalid-argument", "Choose a valid booking date.");

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1000
    || parsedDate.getUTCFullYear() !== year
    || parsedDate.getUTCMonth() !== month - 1
    || parsedDate.getUTCDate() !== day
  ) {
    throw new HttpsError("invalid-argument", "Choose a valid booking date.");
  }

  const city = config.cities && config.cities[court.cityId];
  const sport = config.sports && config.sports[court.sportId];
  if (!city || city.active !== true || !sport || sport.active !== true) {
    throw new HttpsError("failed-precondition", "This court's city or sport is unavailable.");
  }
  const bookingInstant = Date.UTC(year, month - 1, day, parsedTime.hour24, parsedTime.minute) - (5 * 60 * 60 * 1000);
  const past = bookingInstant <= Date.now();
  if (past && !allowPast) {
    throw new HttpsError("invalid-argument", "That time has passed. Choose a future time.");
  }
  if (!Number.isInteger(court.pricePerHour) || !Number.isInteger(court.capacityPerSlot)) {
    throw new HttpsError("failed-precondition", "This court is missing valid pricing or capacity settings.");
  }

  return {
    config,
    courtId,
    courtName: court.name,
    court: {
      ...court,
      city: city.name,
      sport: sport.name
    },
    date,
    time,
    past,
    timeKey: parsedTime.key,
    legacyTimeIndex: LEGACY_TIMES.indexOf(time)
  };
}

function isMatchingBooking(booking, details) {
  return Boolean(
    booking
    && booking.courtId === details.courtId
    && booking.court === details.courtName
    && booking.cityId === details.court.cityId
    && booking.city === details.court.city
    && booking.sportId === details.court.sportId
    && booking.sport === details.court.sport
    && booking.date === details.date
    && booking.time === details.time
    && booking.price === details.court.pricePerHour
  );
}

function isMatchingReservationBooking(booking, reservation) {
  if (reservation && reservation.legacy) {
    return Boolean(
      booking
      && booking.court === reservation.court
      && booking.cityId === reservation.cityId
      && booking.city === reservation.city
      && booking.sport === reservation.sport
      && booking.date === reservation.date
      && booking.time === reservation.time
      && booking.price === reservation.price
    );
  }
  return Boolean(
    booking
    && booking.courtId === reservation.courtId
    && booking.court === reservation.court
    && booking.cityId === reservation.cityId
    && booking.city === reservation.city
    && booking.sportId === reservation.sportId
    && booking.sport === reservation.sport
    && booking.date === reservation.date
    && booking.time === reservation.time
    && booking.price === reservation.price
  );
}

function slotRefFor(details) {
  return database.ref(`availability/${details.courtId}/${details.date}/${details.timeKey}`);
}

async function migrateLegacySlot(details) {
  if (details.legacyTimeIndex < 0) return;
  const legacyRef = database.ref(
    `availability/${details.courtId}/${details.date}/${String(details.legacyTimeIndex).padStart(2, "0")}`
  );
  const legacySnapshot = await legacyRef.get();
  const legacy = legacySnapshot.val();
  if (
    !isRecord(legacy)
    || !/^[A-Za-z0-9_-]{20,128}$/.test(legacy.bookingId || "")
    || typeof legacy.uid !== "string"
    || !["pending", "confirmed"].includes(legacy.status)
  ) {
    return;
  }

  const legacyReservation = {
    ...legacy,
    courtId: details.courtId,
    sportId: legacy.sportId || details.court.sportId,
    date: details.date,
    time: details.time,
    price: Number.isFinite(legacy.price) ? legacy.price : details.court.pricePerHour,
    legacy: true
  };
  const newRef = slotRefFor(details);
  const result = await newRef.transaction(current => {
    const slot = isRecord(current) ? current : {
      capacity: details.court.capacityPerSlot,
      reservations: {}
    };
    const reservations = isRecord(slot.reservations) ? slot.reservations : {};
    const existing = reservations[legacy.bookingId];
    if (existing) {
      if (sameRequest(existing, legacy.uid, legacy.bookingId)) return slot;
      return;
    }
    return {
      ...slot,
      reservations: { ...reservations, [legacy.bookingId]: legacyReservation }
    };
  }, undefined, false);

  const migratedReservation = result.snapshot.val() && result.snapshot.val().reservations
    ? result.snapshot.val().reservations[legacy.bookingId]
    : null;
  if (!sameRequest(migratedReservation, legacy.uid, legacy.bookingId)) return;
  await legacyRef.transaction(current => {
    if (!sameRequest(current, legacy.uid, legacy.bookingId)) return;
    return null;
  }, undefined, false);
}

async function reconcileExpiredReservations(slotRef) {
  const initialSnapshot = await slotRef.get();
  const initialSlot = initialSnapshot.val();
  const reservations = isRecord(initialSlot && initialSlot.reservations) ? initialSlot.reservations : {};
  const expired = Object.entries(reservations).filter(([, reservation]) =>
    isRecord(reservation)
      && reservation.status === "pending"
      && typeof reservation.expiresAt === "number"
      && reservation.expiresAt <= Date.now()
      && typeof reservation.uid === "string"
      && typeof reservation.bookingId === "string"
  );
  if (!expired.length) return initialSlot;

  const decisions = {};
  await Promise.all(expired.map(async ([bookingId, reservation]) => {
    const bookingSnapshot = await database
      .ref(`users/${reservation.uid}/bookings/${bookingId}`)
      .get();
    const booking = bookingSnapshot.val();
    decisions[bookingId] = {
      uid: reservation.uid,
      confirmed: isMatchingReservationBooking(booking, reservation)
    };
  }));

  const result = await slotRef.transaction(current => {
    if (!current || !isRecord(current.reservations)) return;
    const nextReservations = { ...current.reservations };
    Object.entries(decisions).forEach(([bookingId, decision]) => {
      const reservation = nextReservations[bookingId];
      if (
        !reservation
        || reservation.uid !== decision.uid
        || reservation.status !== "pending"
        || typeof reservation.expiresAt !== "number"
        || reservation.expiresAt > Date.now()
      ) {
        return;
      }
      if (decision.confirmed) {
        nextReservations[bookingId] = {
          ...reservation,
          status: "confirmed",
          confirmedAt: Date.now(),
          expiresAt: null
        };
      } else {
        delete nextReservations[bookingId];
      }
    });
    return { ...current, reservations: nextReservations };
  }, undefined, false);
  return result.snapshot.val();
}

async function releaseReservation(slotRef, uid, bookingId) {
  await slotRef.transaction(current => {
    if (!current || !isRecord(current.reservations)) return;
    const reservation = current.reservations[bookingId];
    if (!sameRequest(reservation, uid, bookingId) || reservation.status !== "pending") return;
    const reservations = { ...current.reservations };
    delete reservations[bookingId];
    return { ...current, reservations };
  }, undefined, false);
}

exports.getAdminStatus = onCall(callableOptions(), async request => {
  if (!request.auth) return { isAdmin: false };
  const snapshot = await database.ref(`siteConfig/adminUids/${request.auth.uid}`).get();
  return { isAdmin: snapshot.val() === true };
});

exports.saveSiteConfig = onCall(callableOptions(), async request => {
  await requireAdmin(request);
  const config = validateSiteConfig(request.data && request.data.config);
  await database.ref("siteConfig/public").set(config);
  return { success: true };
});

exports.getAdminSlotAvailability = onCall(callableOptions(), async request => {
  await requireAdmin(request);
  const details = await getBookingDetails(request.data);
  const slotRef = slotRefFor(details);
  await migrateLegacySlot(details);
  const slot = await reconcileExpiredReservations(slotRef);
  return getSlotCounts(slot, details.court.capacityPerSlot);
});

exports.setSlotCapacity = onCall(callableOptions(), async request => {
  await requireAdmin(request);
  const details = await getBookingDetails(request.data);
  const capacity = Number(request.data.capacity);
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > MAX_CAPACITY) {
    throw new HttpsError("invalid-argument", `Capacity must be a whole number from 0 to ${MAX_CAPACITY}.`);
  }

  const slotRef = slotRefFor(details);
  await migrateLegacySlot(details);
  await reconcileExpiredReservations(slotRef);
  const result = await slotRef.transaction(current => {
    const slot = isRecord(current) ? current : {};
    const booked = activeReservations(slot).length;
    if (capacity < booked) return;
    return { ...slot, capacity, reservations: isRecord(slot.reservations) ? slot.reservations : {} };
  }, undefined, false);
  if (!result.committed) {
    const counts = getSlotCounts(result.snapshot.val(), details.court.capacityPerSlot);
    throw new HttpsError("failed-precondition", `Capacity cannot be lower than the ${counts.booked} existing booking(s).`);
  }
  return getSlotCounts(result.snapshot.val(), details.court.capacityPerSlot);
});

exports.checkBookingAvailability = onCall(callableOptions(), async request => {
  const details = await getBookingDetails(request.data);
  const slotRef = slotRefFor(details);
  await migrateLegacySlot(details);
  const slot = await reconcileExpiredReservations(slotRef);
  const bookingId = request.data && typeof request.data.bookingId === "string"
    ? request.data.bookingId
    : "";
  const uid = request.auth ? request.auth.uid : "";
  const reservations = isRecord(slot && slot.reservations) ? slot.reservations : {};
  if (uid && bookingId && sameRequest(reservations[bookingId], uid, bookingId)) {
    return { available: true, resumable: true, ...getSlotCounts(slot, details.court.capacityPerSlot) };
  }
  const counts = getSlotCounts(slot, details.court.capacityPerSlot);
  return { available: counts.remaining > 0, ...counts };
});

exports.getPublicSlotAvailability = onCall(
  callableOptions({ timeoutSeconds: 120 }),
  async request => {
    const data = request.data;
    if (!isRecord(data) || !Array.isArray(data.courtIds) || data.courtIds.length < 1 || data.courtIds.length > 25) {
      throw new HttpsError("invalid-argument", "Choose between 1 and 25 courts to check.");
    }
    const courtIds = data.courtIds.map((id, index) => requireId(id, `Court ${index + 1} ID`));
    if (new Set(courtIds).size !== courtIds.length) {
      throw new HttpsError("invalid-argument", "Court IDs must not be duplicated.");
    }

    const config = await loadSiteConfig();
    const details = await Promise.all(courtIds.map(courtId => getBookingDetails({
      courtId,
      date: data.date,
      time: data.time
    }, config, { allowPast: true })));
    const availability = {};
    await Promise.all(details.map(async detail => {
      if (detail.past) {
        availability[detail.courtId] = {
          past: true,
          capacity: detail.court.capacityPerSlot,
          booked: 0,
          remaining: 0
        };
        return;
      }
      const slotRef = slotRefFor(detail);
      await migrateLegacySlot(detail);
      const slot = await reconcileExpiredReservations(slotRef);
      availability[detail.courtId] = {
        past: false,
        ...getSlotCounts(slot, detail.court.capacityPerSlot)
      };
    }));
    return { availability };
  }
);

exports.confirmBooking = onCall(
  callableOptions({ timeoutSeconds: 120 }),
  async request => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in before confirming your booking.");
    }

    const details = await getBookingDetails(request.data);
    const bookingId = request.data && typeof request.data.bookingId === "string"
      ? request.data.bookingId
      : "";
    if (!/^[A-Za-z0-9_-]{20,128}$/.test(bookingId)) {
      throw new HttpsError("invalid-argument", "Your booking request is invalid. Please try again.");
    }

    const uid = request.auth.uid;
    const slotRef = slotRefFor(details);
    await migrateLegacySlot(details);
    await reconcileExpiredReservations(slotRef);
    const reservation = {
      uid,
      bookingId,
      courtId: details.courtId,
      court: details.courtName,
      cityId: details.court.cityId,
      city: details.court.city,
      sportId: details.court.sportId,
      sport: details.court.sport,
      date: details.date,
      time: details.time,
      price: details.court.pricePerHour,
      status: "pending",
      expiresAt: Date.now() + RESERVATION_LEASE_MS
    };
    const slotTransaction = await slotRef.transaction(current => {
      return reserveOneSpot(current, reservation, details.court.capacityPerSlot);
    }, undefined, false);
    const slot = slotTransaction.snapshot.val();
    const slotReservations = isRecord(slot && slot.reservations) ? slot.reservations : {};

    if (!slotTransaction.committed && !sameRequest(slotReservations[bookingId], uid, bookingId)) {
      throw new HttpsError(
        "already-exists",
        "No spots are left at this time. No balance was deducted; choose another time or day."
      );
    }
    if (!sameRequest(slotReservations[bookingId], uid, bookingId)) {
      throw new HttpsError("aborted", "The slot could not be reserved. Please try again.");
    }
    const savedBookingSnapshot = await database.ref(`users/${uid}/bookings/${bookingId}`).get();
    if (isMatchingReservationBooking(savedBookingSnapshot.val(), slotReservations[bookingId])) {
      await slotRef.transaction(current => {
        if (!current || !isRecord(current.reservations)) return;
        const currentReservation = current.reservations[bookingId];
        if (!sameRequest(currentReservation, uid, bookingId)) return;
        return {
          ...current,
          reservations: {
            ...current.reservations,
            [bookingId]: { ...currentReservation, status: "confirmed", confirmedAt: Date.now(), expiresAt: null }
          }
        };
      }, undefined, false);
      return { success: true, bookingId };
    }

    const booking = {
      courtId: details.courtId,
      court: details.courtName,
      cityId: details.court.cityId,
      city: details.court.city,
      sportId: details.court.sportId,
      sport: details.court.sport,
      date: details.date,
      time: details.time,
      price: details.court.pricePerHour,
      createdAt: Date.now()
    };
    const userRef = database.ref(`users/${uid}`);
    const userTransaction = await userRef.transaction(current => {
      if (!current || !current.profile) return;
      if (current.bookings && current.bookings[bookingId]) return;

      const balance = current.profile.balance;
      if (typeof balance !== "number" || !Number.isFinite(balance) || balance < details.court.pricePerHour) {
        return;
      }
      return {
        ...current,
        profile: {
          ...current.profile,
          balance: balance - details.court.pricePerHour,
          lastBookingId: bookingId
        },
        bookings: {
          ...(current.bookings || {}),
          [bookingId]: booking
        }
      };
    }, undefined, false);

    const savedUser = userTransaction.snapshot.val();
    const savedBooking = savedUser && savedUser.bookings ? savedUser.bookings[bookingId] : null;
    if (!isMatchingBooking(savedBooking, details)) {
      await releaseReservation(slotRef, uid, bookingId);
      if (!savedUser || !savedUser.profile) {
        throw new HttpsError("failed-precondition", "Your account profile is unavailable.");
      }
      if (
        typeof savedUser.profile.balance === "number"
        && savedUser.profile.balance < details.court.pricePerHour
      ) {
        throw new HttpsError("failed-precondition", "Your demo balance is too low. No payment was taken.");
      }
      if (savedBooking) {
        throw new HttpsError("already-exists", "This booking request conflicts with an existing booking.");
      }
      throw new HttpsError("internal", "The booking could not be saved. No payment was taken.");
    }

    await slotRef.transaction(current => {
      if (!current || !isRecord(current.reservations)) return;
      const currentReservation = current.reservations[bookingId];
      if (!sameRequest(currentReservation, uid, bookingId)) return;
      return {
        ...current,
        reservations: {
          ...current.reservations,
          [bookingId]: { ...currentReservation, status: "confirmed", confirmedAt: Date.now(), expiresAt: null }
        }
      };
    }, undefined, false);

    return { success: true, bookingId };
  }
);
