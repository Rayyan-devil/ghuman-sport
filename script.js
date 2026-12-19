import {
  auth,
  db,
  firebaseErrorMessage,
  get,
  onAuthStateChanged,
  onValue,
  ref,
  signOut
} from "./firebase.js";
import { activeEntries, safeImageUrl, watchPublicSiteConfig } from "./site_config.js";
import { getPublicSlotCounts, isFutureBooking, parseBookingTime } from "./rtdb_booking_utils.mjs";

const toast = document.getElementById("toast");
const citySelect = document.getElementById("search-city");
const sportSelect = document.getElementById("search-sport");
const timeSelect = document.getElementById("search-time");
const courtGrid = document.getElementById("court-grid");
const filterRow = document.getElementById("sport-filters");
let toastTimer;
let currentUser = null;
let activeCity = "all";
let activeSport = "all";
let siteConfig = null;
let availabilityRequestId = 0;
let stopAvailabilityWatchers = [];

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3500);
}

function filterCourts() {
  const cards = [...document.querySelectorAll(".court-card")];
  let visibleCount = 0;
  cards.forEach(card => {
    const matchesCity = activeCity === "all" || card.dataset.cityId === activeCity;
    const matchesSport = activeSport === "all" || card.dataset.sportId === activeSport;
    const visible = matchesCity && matchesSport;
    card.hidden = !visible;
    if (visible) visibleCount += 1;
  });
  document.getElementById("empty-message").hidden = visibleCount > 0;
  document.getElementById("results-message").textContent =
    activeCity === "all" && activeSport === "all"
      ? `${visibleCount} active court${visibleCount === 1 ? "" : "s"}`
      : `${visibleCount} court${visibleCount === 1 ? "" : "s"} found`;
}

function renderCities(config) {
  const cities = activeEntries(config.cities).sort((a, b) => a.name.localeCompare(b.name));
  const selectedCity = citySelect.value;
  citySelect.replaceChildren(new Option("All cities", "all"));
  cities.forEach(city => citySelect.add(new Option(city.name, city.id)));
  citySelect.disabled = cities.length === 0;
  citySelect.value = cities.some(city => city.id === selectedCity) ? selectedCity : "all";
  activeCity = citySelect.value;
}

function renderSports(config) {
  const sports = activeEntries(config.sports).sort((a, b) => a.name.localeCompare(b.name));
  const selectedSport = sportSelect.value;
  sportSelect.replaceChildren(new Option("Any sport", "all"));
  sports.forEach(sport => sportSelect.add(new Option(sport.category, sport.id)));
  sportSelect.disabled = sports.length === 0;
  sportSelect.value = sports.some(sport => sport.id === selectedSport) ? selectedSport : "all";

  const allChip = filterRow.querySelector('[data-filter="all"]');
  filterRow.replaceChildren(allChip);
  sports.forEach(sport => {
    const chip = document.createElement("button");
    chip.className = "filter-chip";
    chip.dataset.filter = sport.id;
    chip.type = "button";
    chip.textContent = sport.category;
    filterRow.append(chip);
  });
  activeSport = sportSelect.value;
}

function createCourtCard(court) {
  const city = siteConfig.cities[court.cityId];
  const sport = siteConfig.sports[court.sportId];
  if (!city || !sport || city.active !== true || sport.active !== true) return null;

  const card = document.createElement("article");
  card.className = "court-card";
  card.dataset.courtId = court.id;
  card.dataset.cityId = court.cityId;
  card.dataset.sportId = court.sportId;

  const image = document.createElement("div");
  image.className = "court-image";
  const photo = document.createElement("img");
  photo.className = "court-photo";
  photo.alt = `${court.name} court`;
  photo.loading = "lazy";
  photo.src = safeImageUrl(court.imageUrl);
  image.append(photo);
  if (court.tag) {
    const tag = document.createElement("span");
    tag.className = "court-tag";
    tag.textContent = court.tag;
    image.append(tag);
  }
  const favorite = document.createElement("button");
  favorite.className = "favorite-button";
  favorite.type = "button";
  favorite.setAttribute("aria-label", `Save ${court.name}`);
  favorite.setAttribute("aria-pressed", "false");
  favorite.textContent = "♡";
  favorite.addEventListener("click", () => {
    const saved = favorite.classList.toggle("is-favorite");
    favorite.textContent = saved ? "♥" : "♡";
    favorite.setAttribute("aria-pressed", String(saved));
  });
  image.append(favorite);

  const info = document.createElement("div");
  info.className = "court-info";
  const titleGroup = document.createElement("div");
  const sportLabel = document.createElement("p");
  sportLabel.className = "court-sport";
  sportLabel.textContent = `${sport.category} · ${city.name}`.toUpperCase();
  const name = document.createElement("h3");
  name.textContent = court.name;
  titleGroup.append(sportLabel, name);
  const rating = document.createElement("div");
  rating.className = "rating";
  rating.textContent = `★ ${Number(court.rating).toFixed(1)}`;
  info.append(titleGroup, rating);

  const address = document.createElement("p");
  address.className = "court-address";
  address.textContent = court.address;

  const availability = document.createElement("p");
  availability.className = "court-availability";
  availability.setAttribute("role", "status");
  availability.setAttribute("aria-live", "polite");
  availability.textContent = "Checking spots…";

  const bottom = document.createElement("div");
  bottom.className = "court-bottom";
  const price = document.createElement("p");
  const amount = document.createElement("strong");
  amount.textContent = `Rs ${Number(court.pricePerHour).toLocaleString("en-US")}`;
  const perHour = document.createElement("span");
  perHour.textContent = " / hour";
  price.append(amount, perHour);
  const bookButton = document.createElement("button");
  bookButton.className = "book-button";
  bookButton.type = "button";
  bookButton.dataset.courtId = court.id;
  bookButton.textContent = "Book now ↗";
  bottom.append(price, bookButton);

  card.append(image, info, address, availability, bottom);
  return card;
}

function renderCourts(config) {
  const courts = activeEntries(config.courts)
    .filter(court => config.cities[court.cityId] && config.cities[court.cityId].active
      && config.sports[court.sportId] && config.sports[court.sportId].active)
    .sort((a, b) => a.name.localeCompare(b.name));
  const cards = courts.map(createCourtCard).filter(Boolean);
  courtGrid.replaceChildren(...cards);
  document.getElementById("active-court-count").textContent = String(cards.length);
  filterCourts();
  refreshCourtAvailability();
}

async function refreshCourtAvailability() {
  if (!siteConfig) return;
  const requestId = ++availabilityRequestId;
  stopAvailabilityWatchers.forEach(stopWatching => stopWatching());
  stopAvailabilityWatchers = [];
  const courtIds = activeEntries(siteConfig.courts)
    .filter(court => siteConfig.cities[court.cityId] && siteConfig.cities[court.cityId].active
      && siteConfig.sports[court.sportId] && siteConfig.sports[court.sportId].active)
    .map(court => court.id);
  const date = document.getElementById("search-date").value;
  const time = timeSelect.value;
  courtGrid.querySelectorAll(".court-availability").forEach(status => {
    status.textContent = "Checking spots…";
  });
  courtGrid.querySelectorAll(".book-button").forEach(button => {
    button.disabled = false;
  });
  if (!date || !time) {
    courtGrid.querySelectorAll(".court-availability").forEach(status => {
      status.textContent = "Choose a date and time";
    });
    return;
  }
  const parsedTime = parseBookingTime(time);
  const future = isFutureBooking(date, time);
  courtIds.forEach(courtId => {
    const card = courtGrid.querySelector(`[data-court-id="${courtId}"]`);
    const court = siteConfig.courts[courtId];
    if (!card || !court || !parsedTime) return;
    const status = card.querySelector(".court-availability");
    const bookingButton = card.querySelector(".book-button");
    if (!future) {
      status.textContent = "This time has passed";
      bookingButton.disabled = true;
      return;
    }

    const slotRef = ref(db, `availabilitySummary/${courtId}/${date}/${parsedTime.key}`);
    const stopWatching = onValue(slotRef, snapshot => {
      if (requestId !== availabilityRequestId) return;
      const { remaining } = getPublicSlotCounts(snapshot.val(), Number(court.capacityPerSlot));
      status.textContent = `${remaining} spot${remaining === 1 ? "" : "s"} left · admin approval required`;
      bookingButton.disabled = remaining < 1;
    }, error => {
      if (requestId !== availabilityRequestId) return;
      status.textContent = `Availability unavailable. ${firebaseErrorMessage(error)}`;
      bookingButton.disabled = false;
    });
    stopAvailabilityWatchers.push(stopWatching);
  });
}

function renderTimes(times) {
  const selectedTime = timeSelect.value;
  timeSelect.replaceChildren(...times.map(time => new Option(time, time)));
  timeSelect.disabled = times.length === 0;
  timeSelect.value = times.includes(selectedTime) ? selectedTime : (times[0] || "");
}

function setHeadingText(id, value) {
  document.getElementById(id).textContent = value;
}

function renderHomeContent(home) {
  setHeadingText("hero-eyebrow", home.heroEyebrow);
  setHeadingText("hero-line-one", home.heroLineOne);
  setHeadingText("hero-line-two", home.heroLineTwo);
  setHeadingText("hero-copy", home.heroCopy);
  setHeadingText("hero-brand-name", home.brandName.toUpperCase());
  setHeadingText("hero-badge-text", home.heroBadgeText);
  setHeadingText("photo-caption-text", home.photoCaption);
  setHeadingText("courts-eyebrow", home.courtsEyebrow);
  setHeadingText("courts-heading", home.courtsHeading);
  setHeadingText("courts-copy", home.courtsCopy);
  setHeadingText("how-eyebrow", home.howEyebrow);
  setHeadingText("how-heading", home.howHeading);
  setHeadingText("how-copy", home.howCopy);
  setHeadingText("how-step-one-title", home.howStepOneTitle);
  setHeadingText("how-step-one-copy", home.howStepOneCopy);
  setHeadingText("how-step-two-title", home.howStepTwoTitle);
  setHeadingText("how-step-two-copy", home.howStepTwoCopy);
  setHeadingText("how-step-three-title", home.howStepThreeTitle);
  setHeadingText("how-step-three-copy", home.howStepThreeCopy);
  setHeadingText("footer-message", home.footerMessage);
  setHeadingText("footer-legal", `© ${new Date().getFullYear()} ${home.brandName} · Demo booking experience`);
  document.getElementById("hero-image").src = safeImageUrl(home.heroImageUrl);
  document.getElementById("hero-photo").setAttribute("aria-label", home.photoCaption);
  document.title = `${home.brandName} — Find your game`;
}

function renderSiteConfig(config) {
  siteConfig = config;
  renderHomeContent(config.home);
  renderCities(config);
  renderSports(config);
  renderTimes(config.bookingTimes);
  renderCourts(config);
}

function showSiteConfigError(error) {
  citySelect.replaceChildren(new Option("Catalog unavailable", ""));
  citySelect.disabled = true;
  sportSelect.replaceChildren(new Option("Any sport", "all"));
  sportSelect.disabled = true;
  timeSelect.replaceChildren(new Option("Times unavailable", ""));
  timeSelect.disabled = true;
  document.getElementById("results-message").textContent =
    `The server catalog is unavailable. ${error.message}`;
  showToast(`Could not load the website catalog. ${error.message}`);
}

function renderHeader() {
  const actions = document.getElementById("header-actions");
  if (!currentUser) return;

  const dashboardLink = document.createElement("a");
  dashboardLink.className = "header-link";
  dashboardLink.href = "city_index.html";
  dashboardLink.textContent = `Hi, ${(currentUser.displayName || currentUser.email).trim().split(/\s+/)[0]}`;
  const signOutButton = document.createElement("button");
  signOutButton.className = "button button-dark button-small";
  signOutButton.type = "button";
  signOutButton.textContent = "Sign out";
  signOutButton.addEventListener("click", async () => {
    try {
      await signOut(auth);
      window.location.reload();
    } catch (error) {
      showToast(firebaseErrorMessage(error));
    }
  });
  actions.replaceChildren(dashboardLink, signOutButton);

  const uid = currentUser.uid;
  get(ref(db, `siteConfig/adminUids/${uid}`)).then(snapshot => {
    if (snapshot.val() !== true || !currentUser || currentUser.uid !== uid) return;
    const adminLink = document.createElement("a");
    adminLink.className = "header-link";
    adminLink.href = "admin_index.html";
    adminLink.textContent = "Manage site";
    actions.insertBefore(adminLink, signOutButton);
  }).catch(error => {
    if (currentUser && currentUser.uid === uid) {
      showToast(`Could not check administrator access. ${firebaseErrorMessage(error)}`);
    }
  });
}

function openBooking(button) {
  const bookingDate = document.getElementById("search-date").value || localDateString(new Date());
  if (!isFutureBooking(bookingDate, timeSelect.value)) {
    showToast("Choose today or a future date for your booking.");
    return;
  }
  const params = new URLSearchParams({
    courtId: button.dataset.courtId,
    date: bookingDate,
    time: timeSelect.value
  });
  window.location.href = `booknow_index.html?${params.toString()}`;
}

const today = localDateString(new Date());
document.getElementById("search-date").min = today;
document.getElementById("search-date").value = today;

document.getElementById("search-form").addEventListener("submit", event => {
  event.preventDefault();
  activeCity = citySelect.value || "all";
  activeSport = sportSelect.value || "all";
  filterRow.querySelectorAll(".filter-chip").forEach(chip => {
    chip.classList.toggle("is-active", chip.dataset.filter === activeSport);
  });
  filterCourts();
  document.getElementById("courts").scrollIntoView({ behavior: "smooth" });
});

citySelect.addEventListener("change", () => {
  activeCity = citySelect.value;
  filterCourts();
});
document.getElementById("search-date").addEventListener("change", refreshCourtAvailability);
timeSelect.addEventListener("change", refreshCourtAvailability);
sportSelect.addEventListener("change", () => {
  activeSport = sportSelect.value;
  filterRow.querySelectorAll(".filter-chip").forEach(chip => {
    chip.classList.toggle("is-active", chip.dataset.filter === activeSport);
  });
  filterCourts();
});
filterRow.addEventListener("click", event => {
  const chip = event.target.closest(".filter-chip");
  if (!chip) return;
  activeSport = chip.dataset.filter;
  sportSelect.value = activeSport;
  filterRow.querySelectorAll(".filter-chip").forEach(item => item.classList.toggle("is-active", item === chip));
  filterCourts();
});
courtGrid.addEventListener("click", event => {
  const button = event.target.closest(".book-button");
  if (button) openBooking(button);
});

onAuthStateChanged(auth, user => {
  currentUser = user;
  renderHeader();
});

watchPublicSiteConfig(renderSiteConfig, showSiteConfigError);
