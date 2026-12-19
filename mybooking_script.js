import {
  auth,
  db,
  firebaseErrorMessage,
  onAuthStateChanged,
  onValue,
  ref,
  signOut
} from "./firebase.js";
import { watchCityCatalog } from "./city_catalog.js";

const toast = document.getElementById("toast");
const bookingList = document.getElementById("booking-list");
const loadingStatus = document.getElementById("booking-load-status");
const emptyBookings = document.getElementById("empty-bookings");
const noResults = document.getElementById("booking-no-results");
let toastTimer;
let currentBookings = [];
let activeFilter = "all";
let stopWatchingRequests = null;
let stopWatchingDecisions = null;
let requestsLoaded = false;
let decisionsLoaded = false;
let decisions = {};
let cityNames = new Map();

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

function makeBookingItem(booking) {
  const item = document.createElement("article");
  item.className = "booking-item";

  const date = new Date(`${booking.date}T12:00:00`);
  const dateBox = document.createElement("div");
  dateBox.className = "booking-date";
  const month = document.createElement("span");
  month.textContent = date.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
  const day = document.createElement("span");
  day.textContent = String(date.getDate()).padStart(2, "0");
  dateBox.append(month, day);

  const nameColumn = document.createElement("div");
  const name = document.createElement("p");
  name.className = "booking-name";
  name.textContent = booking.court;
  const location = document.createElement("p");
  location.className = "booking-location";
  location.textContent = `${booking.sport} · ${cityNames.get(booking.cityId) || booking.city}`;
  nameColumn.append(name, location);

  const meta = document.createElement("div");
  meta.className = "booking-meta";
  meta.textContent = `${date.toLocaleDateString("en-US", { weekday: "long" })} · ${booking.time} · 1 hour${booking.decision === "pending" ? " · Awaiting approval; not reserved" : ""}`;

  const price = document.createElement("div");
  price.className = "booking-price";
  const amount = document.createElement("strong");
  amount.textContent = formatMoney(booking.price);
  const status = document.createElement("span");
  const isUpcoming = booking.date >= localDateString(new Date());
  const label = booking.decision === "approved"
    ? (isUpcoming ? "APPROVED" : "PLAYED")
    : booking.decision === "rejected" ? "DECLINED" : "PENDING";
  status.className = isUpcoming ? "booking-status" : "booking-status booking-status-played";
  status.textContent = label;
  price.append(amount, status);
  item.append(dateBox, nameColumn, meta, price);
  return item;
}

function renderBookings() {
  if (!requestsLoaded || !decisionsLoaded) return;
  const today = localDateString(new Date());
  const filteredBookings = currentBookings.filter(booking => {
    if (activeFilter === "upcoming") return booking.date >= today;
    if (activeFilter === "played") return booking.date < today;
    return true;
  });

  document.getElementById("booking-count").textContent = String(currentBookings.length);
  bookingList.replaceChildren(...filteredBookings.map(makeBookingItem));
  bookingList.hidden = filteredBookings.length === 0;
  emptyBookings.hidden = currentBookings.length !== 0;
  noResults.hidden = currentBookings.length === 0 || filteredBookings.length !== 0;
}

function updateBookingList(requests) {
  currentBookings = Object.entries(requests || {})
    .filter(([, booking]) => booking && typeof booking.date === "string")
    .map(([id, booking]) => ({ ...booking, id, decision: decisions[id] || "pending" }))
    .sort((first, second) => first.date.localeCompare(second.date));
  if (requestsLoaded && decisionsLoaded) {
    loadingStatus.hidden = true;
    renderBookings();
  }
}

function renderAccount(user) {
  const displayName = user.displayName || user.email || "player";
  const firstName = displayName.trim().split(/\s+/)[0] || "player";
  document.getElementById("profile-avatar").textContent = firstName.charAt(0).toUpperCase();
  document.getElementById("profile-short-name").textContent = firstName;
  document.getElementById("member-name").textContent = firstName.toUpperCase();
}

document.querySelectorAll(".booking-filter").forEach(button => {
  button.addEventListener("click", () => {
    activeFilter = button.dataset.filter;
    document.querySelectorAll(".booking-filter").forEach(filter => {
      const selected = filter === button;
      filter.classList.toggle("is-active", selected);
      filter.setAttribute("aria-pressed", String(selected));
    });
    renderBookings();
  });
});

document.getElementById("logout-button").addEventListener("click", async () => {
  try {
    await signOut(auth);
    window.location.href = "signin_index.html";
  } catch (error) {
    showToast(firebaseErrorMessage(error));
  }
});

document.getElementById("profile-button").addEventListener("click", () => {
  showToast(`Signed in as ${auth.currentUser.email}.`);
});

onAuthStateChanged(auth, user => {
  if (!user) {
    window.location.replace("signin_index.html");
    return;
  }

  renderAccount(user);
  if (stopWatchingRequests) stopWatchingRequests();
  if (stopWatchingDecisions) stopWatchingDecisions();
  requestsLoaded = false;
  decisionsLoaded = false;
  currentBookings = [];
  decisions = {};
  stopWatchingRequests = onValue(ref(db, `bookingRequests/${user.uid}`), snapshot => {
    requestsLoaded = true;
    updateBookingList(snapshot.val());
  }, error => {
    loadingStatus.textContent = `Could not load your booking requests. ${firebaseErrorMessage(error)}`;
    loadingStatus.hidden = false;
    bookingList.hidden = true;
    emptyBookings.hidden = true;
    noResults.hidden = true;
  });
  stopWatchingDecisions = onValue(ref(db, `bookingDecisions/${user.uid}`), snapshot => {
    decisions = snapshot.val() || {};
    decisionsLoaded = true;
    updateBookingList(currentBookings.reduce((records, booking) => {
      records[booking.id] = booking;
      return records;
    }, {}));
  }, error => {
    loadingStatus.textContent = `Could not load booking decisions. ${firebaseErrorMessage(error)}`;
    loadingStatus.hidden = false;
  });
});

watchCityCatalog(cities => {
  cityNames = new Map(cities.map(city => [city.id, city.name]));
  renderBookings();
}, error => showToast(`Could not load cities from Firebase. ${firebaseErrorMessage(error)}`));
