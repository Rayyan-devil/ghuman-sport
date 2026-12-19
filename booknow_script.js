import {
  auth,
  db,
  firebaseErrorMessage,
  onAuthStateChanged,
  onValue,
  push,
  ref,
  serverTimestamp,
  set,
  signOut
} from "./firebase.js";
import { activeEntries, watchPublicSiteConfig } from "./site_config.js";
import { getPublicSlotCounts, isFutureBooking, parseBookingTime } from "./rtdb_booking_utils.mjs";

const params = new URLSearchParams(window.location.search);
let courtId = params.get("courtId") || "";
const legacyCourtName = params.get("court") || "";
let siteConfig = null;
let court = null;
const dateInput = document.getElementById("booking-date");
const timeSelect = document.getElementById("booking-time");
const selectionError = document.getElementById("selection-error");
const confirmButton = document.getElementById("confirm-booking");
const signInLink = document.getElementById("signin-link");
const logoutButton = document.getElementById("logout-button");
const availabilityStatus = document.getElementById("availability-status");
const capacityStatus = document.getElementById("capacity-status");
const availabilityRetry = document.getElementById("availability-retry");
const toast = document.getElementById("toast");
let toastTimer;
let currentUser = null;
let currentProfile = null;
let profileLoadError = false;
let authReady = false;
let isSaving = false;
let availabilityChecking = false;
let availabilityAvailable = null;
let availabilityError = false;
let availabilityRequestId = 0;
let stopWatchingProfile = null;
let stopWatchingAvailability = null;

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatMoney(amount) {
  return `Rs ${Number(amount).toLocaleString("en-US")}`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3500);
}

function bookingTimes() {
  return siteConfig && Array.isArray(siteConfig.bookingTimes) ? siteConfig.bookingTimes : [];
}

function returnToBookingUrl() {
  const returnParams = new URLSearchParams({
    courtId: courtId || "",
    date: dateInput.value || params.get("date") || "",
    time: timeSelect.value || params.get("time") || ""
  });
  return `booknow_index.html?${returnParams.toString()}`;
}

function getSelectionError() {
  if (!siteConfig) return "The server catalog is loading. Try again shortly.";
  if (!court) return "This court link is invalid or the court is no longer available.";
  if (!isFutureBooking(dateInput.value, timeSelect.value)) return "Choose a future date and a start time from 5 PM to 5 AM.";
  if (!bookingTimes().includes(timeSelect.value)) return "Choose a start time from the available schedule.";
  return "";
}

function updateConfirmButton() {
  const error = getSelectionError();
  selectionError.textContent = error;
  selectionError.hidden = !error;
  if (isSaving) {
    confirmButton.disabled = true;
    confirmButton.firstChild.textContent = "Sending request… ";
    return;
  }
  if (error) {
    confirmButton.disabled = true;
    confirmButton.firstChild.textContent = "Request booking ";
    return;
  }
  if (!authReady) {
    confirmButton.disabled = true;
    confirmButton.firstChild.textContent = "Checking sign-in… ";
    return;
  }
  if (!currentUser) {
    confirmButton.disabled = false;
    confirmButton.firstChild.textContent = "Sign in to request ";
    return;
  }
  if (profileLoadError) {
    confirmButton.disabled = true;
    confirmButton.firstChild.textContent = "Profile unavailable ";
    return;
  }
  if (!currentProfile) {
    confirmButton.disabled = true;
    confirmButton.firstChild.textContent = "Loading profile… ";
    return;
  }
  if (availabilityChecking) {
    confirmButton.disabled = true;
    confirmButton.firstChild.textContent = "Checking availability… ";
    return;
  }
  if (availabilityAvailable === false) {
    confirmButton.disabled = true;
    confirmButton.firstChild.textContent = "Choose another time ";
    return;
  }
  if (availabilityError || availabilityAvailable !== true) {
    confirmButton.disabled = true;
    confirmButton.firstChild.textContent = "Check availability ";
    return;
  }
  confirmButton.disabled = false;
  confirmButton.firstChild.textContent = "Send booking request ";
}

function setAvailabilityMessage(message, state, canRetry) {
  availabilityStatus.textContent = message;
  availabilityStatus.hidden = !message;
  availabilityStatus.classList.toggle("is-unavailable", state === "unavailable");
  availabilityStatus.classList.toggle("is-error", state === "error");
  availabilityRetry.hidden = !canRetry;
}

function setCapacityMessage(message) {
  capacityStatus.textContent = message;
  capacityStatus.hidden = !message;
}

function refreshAvailability() {
  const requestId = ++availabilityRequestId;
  if (stopWatchingAvailability) {
    stopWatchingAvailability();
    stopWatchingAvailability = null;
  }
  if (getSelectionError()) {
    availabilityChecking = false;
    availabilityAvailable = null;
    availabilityError = false;
    setAvailabilityMessage("", "", false);
    setCapacityMessage("");
    updateConfirmButton();
    return;
  }

  const parsedTime = parseBookingTime(timeSelect.value);
  if (!parsedTime) return;
  availabilityChecking = true;
  availabilityAvailable = null;
  availabilityError = false;
  setAvailabilityMessage("Checking live availability…", "", false);
  setCapacityMessage("");
  updateConfirmButton();

  stopWatchingAvailability = onValue(ref(db, `availabilitySummary/${courtId}/${dateInput.value}/${parsedTime.key}`), snapshot => {
    if (requestId !== availabilityRequestId) return;
    const { capacity, remaining } = getPublicSlotCounts(snapshot.val(), Number(court.capacityPerSlot));
    availabilityChecking = false;
    availabilityAvailable = remaining > 0;
    availabilityError = false;
    setCapacityMessage(`${remaining} of ${capacity} spots currently available. Requests do not reserve a spot.`);
    setAvailabilityMessage(
      remaining > 0
        ? "Availability can change before approval. Your request is not a reservation."
        : "No spots are currently available. Choose another time or day.",
      remaining > 0 ? "" : "unavailable",
      false
    );
    updateConfirmButton();
  }, error => {
    if (requestId !== availabilityRequestId) return;
    availabilityChecking = false;
    availabilityAvailable = null;
    availabilityError = true;
    setAvailabilityMessage(`Could not check availability. ${firebaseErrorMessage(error)}`, "error", true);
    updateConfirmButton();
  });
}

function updateSummary() {
  const bookingDate = dateInput.value;
  const dateSummary = document.getElementById("booking-datetime");
  if (isFutureBooking(bookingDate, timeSelect.value) && bookingTimes().includes(timeSelect.value)) {
    const date = new Date(`${bookingDate}T12:00:00`);
    dateSummary.textContent =
      `${date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · ${timeSelect.value}`;
  } else {
    dateSummary.textContent = "Choose a date and time";
  }
  document.getElementById("booking-price").textContent = court ? formatMoney(court.pricePerHour) : "—";
  updateConfirmButton();
}

function renderCourtDetails() {
  const name = document.getElementById("court-name");
  const category = document.getElementById("court-category");
  const pageError = document.getElementById("booking-page-error");
  if (!siteConfig) {
    name.textContent = "Loading court…";
    return;
  }
  court = siteConfig.courts && siteConfig.courts[courtId];
  if (!court || court.active !== true) {
    name.textContent = "Court unavailable";
    category.textContent = "";
    pageError.textContent = "This court is no longer available. Return to Explore Courts and select another court.";
    pageError.hidden = false;
    updateSummary();
    return;
  }

  const city = siteConfig.cities && siteConfig.cities[court.cityId];
  const sport = siteConfig.sports && siteConfig.sports[court.sportId];
  if (!city || !sport || city.active !== true || sport.active !== true) {
    court = null;
    name.textContent = "Court unavailable";
    category.textContent = "";
    pageError.textContent = "This court's city or sport is unavailable. Contact the site administrator.";
    pageError.hidden = false;
    updateSummary();
    return;
  }
  name.textContent = court.name;
  category.textContent = `${sport.name} · ${city.name}`;
  pageError.hidden = true;
  updateSummary();
}

function renderBookingTimes() {
  const selectedTime = params.get("time") || timeSelect.value;
  timeSelect.replaceChildren(new Option("Choose a time", ""));
  bookingTimes().forEach(time => timeSelect.add(new Option(time, time)));
  timeSelect.value = bookingTimes().includes(selectedTime) ? selectedTime : "";
}

function applySiteConfig(config) {
  siteConfig = config;
  if (!courtId && legacyCourtName) {
    const match = activeEntries(config.courts).find(item => item.name === legacyCourtName);
    courtId = match ? match.id : "";
  }
  signInLink.href = bookingSignInHref();
  renderBookingTimes();
  renderCourtDetails();
  refreshAvailability();
}

function showCatalogError(error) {
  const pageError = document.getElementById("booking-page-error");
  pageError.textContent = `The booking catalog is unavailable. ${error.message}`;
  pageError.hidden = false;
  setAvailabilityMessage("The server catalog could not be loaded.", "error", false);
  updateSummary();
}

function bookingSignInHref() {
  const signInParams = new URLSearchParams({ return: returnToBookingUrl() });
  return `signin_index.html?${signInParams.toString()}`;
}

dateInput.min = localDateString(new Date());
dateInput.value = params.get("date") || "";
signInLink.href = bookingSignInHref();
updateSummary();

dateInput.addEventListener("input", () => {
  signInLink.href = bookingSignInHref();
  updateSummary();
  refreshAvailability();
});
timeSelect.addEventListener("change", () => {
  signInLink.href = bookingSignInHref();
  updateSummary();
  refreshAvailability();
});
availabilityRetry.addEventListener("click", refreshAvailability);
watchPublicSiteConfig(applySiteConfig, showCatalogError);

logoutButton.addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    showToast(firebaseErrorMessage(error));
  }
});

document.getElementById("booking-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (window.location.protocol === "file:") {
    showToast("Open Ghuman Sport through a web server or Firebase Hosting before booking.");
    return;
  }
  if (getSelectionError()) {
    updateConfirmButton();
    return;
  }
  if (!authReady) {
    showToast("Checking your sign-in. Please try again in a moment.");
    return;
  }
  if (!currentUser) {
    window.location.href = bookingSignInHref();
    return;
  }
  if (availabilityChecking || availabilityAvailable !== true || availabilityError) {
    showToast("Check availability before sending your request.");
    if (availabilityError || availabilityAvailable !== true) refreshAvailability();
    return;
  }
  if (!currentProfile) {
    showToast("Your profile is still loading. Please try again.");
    return;
  }

  const bookingRef = push(ref(db, `bookingRequests/${currentUser.uid}`));
  if (!bookingRef.key) {
    showToast("Could not prepare your request. Please try again.");
    return;
  }
  const city = siteConfig.cities[court.cityId];
  const sport = siteConfig.sports[court.sportId];
  isSaving = true;
  updateConfirmButton();
  try {
    await set(bookingRef, {
      courtId,
      court: court.name,
      cityId: court.cityId,
      city: city.name,
      sportId: court.sportId,
      sport: sport.name,
      date: dateInput.value,
      time: timeSelect.value,
      timeIndex: String(bookingTimes().indexOf(timeSelect.value)),
      price: Number(court.pricePerHour),
      playerName: currentProfile.displayName,
      status: "requested",
      requestedAt: serverTimestamp()
    });
    window.location.href = "mybooking_index.html";
  } catch (error) {
    isSaving = false;
    updateSummary();
    showToast(`Could not send booking request. ${firebaseErrorMessage(error)}`);
    refreshAvailability();
  }
});

onAuthStateChanged(auth, user => {
  authReady = true;
  currentUser = user;
  currentProfile = null;
  profileLoadError = false;
  signInLink.hidden = Boolean(user);
  logoutButton.hidden = !user;

  if (stopWatchingProfile) {
    stopWatchingProfile();
    stopWatchingProfile = null;
  }
  if (user) {
    stopWatchingProfile = onValue(ref(db, `users/${user.uid}/profile`), snapshot => {
      currentProfile = snapshot.val();
      profileLoadError = !currentProfile;
      if (profileLoadError) showToast("Your profile is missing. Complete signup or contact support.");
      updateSummary();
    }, error => {
      currentProfile = null;
      profileLoadError = true;
      showToast(`Could not load your profile. ${firebaseErrorMessage(error)}`);
      updateSummary();
    });
  }
  updateSummary();
});
