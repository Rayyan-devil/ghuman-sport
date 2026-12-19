const { HttpsError } = require("firebase-functions/v2/https");
const { parseBookingTime } = require("./booking-utils");

const MAX_CAPACITY = 500;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
const THEME_COLORS = new Set(["lime", "ocean", "sky", "coral", "violet"]);
const HOME_TEXT_FIELDS = [
  "brandName", "heroEyebrow", "heroLineOne", "heroLineTwo", "heroCopy",
  "heroBadgeText", "photoCaption", "courtsEyebrow", "courtsHeading",
  "courtsCopy", "howEyebrow", "howHeading", "howCopy", "howStepOneTitle",
  "howStepOneCopy", "howStepTwoTitle", "howStepTwoCopy", "howStepThreeTitle",
  "howStepThreeCopy", "footerMessage"
];
const PAGE_COPY_FIELDS = {
  signIn: [
    "visualEyebrow", "visualHeading", "visualCopy", "visualLabel",
    "panelEyebrow", "panelHeading", "panelCopy", "demoNote",
    "backLabel", "switchPrefix", "switchLink"
  ],
  signUp: [
    "visualEyebrow", "visualHeading", "visualCopy", "visualLabel",
    "panelEyebrow", "panelHeading", "panelCopy", "fieldHint",
    "demoNote", "backLabel", "switchPrefix", "switchLink"
  ],
  dashboard: [
    "eyebrow", "welcomeCopy", "balanceLabel", "balanceCaption",
    "upcomingLabel", "upcomingCaption", "totalLabel", "totalCaption",
    "sectionEyebrow", "sectionHeading", "emptyHeading", "emptyCopy"
  ],
  bookings: [
    "eyebrow", "heading", "copy", "sectionEyebrow", "sectionHeading",
    "filterAll", "filterUpcoming", "filterPlayed", "emptyHeading",
    "emptyCopy", "noResultsCopy"
  ],
  bookingReview: [
    "eyebrow", "heading", "copy", "courtLabel", "dateLabel", "timeLabel",
    "summaryEyebrow", "summaryHeading", "priceLabel", "balanceLabel",
    "whenLabel", "remainingLabel", "demoNote"
  ]
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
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

function requireImageUrl(value, field) {
  const imageUrl = requireString(value, field, 1000);
  let parsed;
  try {
    parsed = new URL(imageUrl);
  } catch {
    throw new HttpsError("invalid-argument", `${field} must be an HTTPS image URL from images.unsplash.com.`);
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "images.unsplash.com") {
    throw new HttpsError("invalid-argument", `${field} must be an HTTPS image URL from images.unsplash.com.`);
  }
  return parsed.href;
}

function validateRecordMap(records, field) {
  if (!isRecord(records) || Object.keys(records).length < 1 || Object.keys(records).length > 100) {
    throw new HttpsError("invalid-argument", `${field} must contain between 1 and 100 records.`);
  }
}

function validatePageCopy(value) {
  if (!isRecord(value)) {
    throw new HttpsError("invalid-argument", "Copy for all website pages is required.");
  }
  const pages = {};
  Object.entries(PAGE_COPY_FIELDS).forEach(([page, fields]) => {
    if (!isRecord(value[page])) {
      throw new HttpsError("invalid-argument", `Copy for the ${page} page is required.`);
    }
    pages[page] = {};
    fields.forEach(field => {
      pages[page][field] = requireString(value[page][field], `${page} page ${field}`, 500);
    });
  });
  return pages;
}

function validateSiteConfig(config) {
  if (!isRecord(config) || !isRecord(config.home)) {
    throw new HttpsError("invalid-argument", "The site configuration is incomplete.");
  }

  const home = {};
  HOME_TEXT_FIELDS.forEach(field => {
    home[field] = requireString(config.home[field], `Home page ${field}`, 500);
  });
  home.heroImageUrl = requireImageUrl(config.home.heroImageUrl, "Hero image");
  home.themeColor = requireString(config.home.themeColor, "Theme color", 20);
  if (!THEME_COLORS.has(home.themeColor)) {
    throw new HttpsError("invalid-argument", "Choose one of the available theme colors.");
  }
  const pages = validatePageCopy(config.pages);

  validateRecordMap(config.cities, "Cities");
  const cities = {};
  Object.entries(config.cities).forEach(([key, city]) => {
    const id = requireId(key, "City ID");
    if (!isRecord(city) || typeof city.active !== "boolean") {
      throw new HttpsError("invalid-argument", `City ${id} has invalid data.`);
    }
    cities[id] = { name: requireString(city.name, `City ${id} name`, 80), active: city.active };
  });
  if (!Object.values(cities).some(city => city.active)) {
    throw new HttpsError("invalid-argument", "At least one city must be active.");
  }

  validateRecordMap(config.sports, "Sports");
  const sports = {};
  Object.entries(config.sports).forEach(([key, sport]) => {
    const id = requireId(key, "Sport ID");
    if (!isRecord(sport) || typeof sport.active !== "boolean") {
      throw new HttpsError("invalid-argument", `Sport ${id} has invalid data.`);
    }
    sports[id] = {
      name: requireString(sport.name, `Sport ${id} name`, 80),
      category: requireString(sport.category, `Sport ${id} category`, 80),
      active: sport.active
    };
  });
  if (!Object.values(sports).some(sport => sport.active)) {
    throw new HttpsError("invalid-argument", "At least one sport must be active.");
  }

  validateRecordMap(config.courts, "Courts");
  const courts = {};
  Object.entries(config.courts).forEach(([key, court]) => {
    const id = requireId(key, "Court ID");
    if (!isRecord(court) || typeof court.active !== "boolean") {
      throw new HttpsError("invalid-argument", `Court ${id} has invalid data.`);
    }
    const cityId = requireId(court.cityId, `Court ${id} city ID`);
    const sportId = requireId(court.sportId, `Court ${id} sport ID`);
    if (!cities[cityId] || !cities[cityId].active || !sports[sportId] || !sports[sportId].active) {
      if (court.active) {
        throw new HttpsError("invalid-argument", `Active court ${id} must use an active city and sport.`);
      }
    }
    const pricePerHour = Number(court.pricePerHour);
    const capacityPerSlot = Number(court.capacityPerSlot);
    const rating = Number(court.rating);
    if (!Number.isInteger(pricePerHour) || pricePerHour < 0 || pricePerHour > 10000000) {
      throw new HttpsError("invalid-argument", `Court ${id} price must be a whole number from 0 to 10,000,000.`);
    }
    if (!Number.isInteger(capacityPerSlot) || capacityPerSlot < 1 || capacityPerSlot > MAX_CAPACITY) {
      throw new HttpsError("invalid-argument", `Court ${id} capacity must be from 1 to ${MAX_CAPACITY}.`);
    }
    if (!Number.isFinite(rating) || rating < 0 || rating > 5) {
      throw new HttpsError("invalid-argument", `Court ${id} rating must be from 0 to 5.`);
    }
    courts[id] = {
      name: requireString(court.name, `Court ${id} name`, 100),
      cityId,
      sportId,
      address: requireString(court.address, `Court ${id} address`, 180),
      description: requireString(court.description, `Court ${id} description`, 500),
      pricePerHour,
      capacityPerSlot,
      imageUrl: requireImageUrl(court.imageUrl, `Court ${id} image`),
      tag: requireString(court.tag, `Court ${id} tag`, 40),
      rating,
      active: court.active
    };
  });
  if (!Object.values(courts).some(court => court.active)) {
    throw new HttpsError("invalid-argument", "At least one court must be active.");
  }

  if (!Array.isArray(config.bookingTimes) || config.bookingTimes.length < 1 || config.bookingTimes.length > 24) {
    throw new HttpsError("invalid-argument", "Choose between 1 and 24 booking times.");
  }
  const bookingTimes = [];
  const timeKeys = new Set();
  config.bookingTimes.forEach(value => {
    const time = requireString(value, "Booking time", 12);
    const parsed = parseBookingTime(time);
    if (!parsed || timeKeys.has(parsed.key)) {
      throw new HttpsError("invalid-argument", `Booking time "${time}" is invalid or duplicated. Use 5:00 PM through 5:00 AM.`);
    }
    timeKeys.add(parsed.key);
    bookingTimes.push(time);
  });

  return { home, pages, cities, sports, courts, bookingTimes };
}

module.exports = { validateSiteConfig };
