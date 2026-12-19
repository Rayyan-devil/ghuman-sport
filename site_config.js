import { db, firebaseErrorMessage, onValue, ref } from "./firebase.js";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasActiveRecords(records, requiredFields) {
  return isRecord(records) && Object.values(records).some(record =>
    isRecord(record)
      && record.active === true
      && requiredFields.every(field => typeof record[field] === "string" && record[field].trim())
  );
}

export function isPublicSiteConfig(config) {
  return isRecord(config)
    && isRecord(config.home)
    && isRecord(config.cities)
    && isRecord(config.sports)
    && isRecord(config.courts)
    && Array.isArray(config.bookingTimes)
    && config.bookingTimes.length > 0
    && hasActiveRecords(config.cities, ["name"])
    && hasActiveRecords(config.sports, ["name", "category"])
    && hasActiveRecords(config.courts, ["name", "cityId", "sportId"]);
}

export function watchPublicSiteConfig(onConfig, onError) {
  return onValue(ref(db, "siteConfig/public"), snapshot => {
    const config = snapshot.val();
    if (!isPublicSiteConfig(config)) {
      onError(new Error("The server catalog is missing or incomplete. Ask the administrator to import site-config.seed.json."));
      return;
    }
    onConfig(config);
  }, error => onError(new Error(firebaseErrorMessage(error))));
}

export function activeEntries(records) {
  if (!isRecord(records)) return [];
  return Object.entries(records)
    .filter(([, record]) => isRecord(record) && record.active === true)
    .map(([id, record]) => ({ id, ...record }));
}

export function safeImageUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value, window.location.origin);
    return url.protocol === "https:" && url.hostname === "images.unsplash.com" ? url.href : "";
  } catch {
    return "";
  }
}
