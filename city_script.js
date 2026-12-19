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
import { watchCityCatalog } from "./city_catalog.js";

const toast = document.getElementById("toast");
const adminLink = document.getElementById("admin-link");
let toastTimer;
let currentUser = null;
let currentBookings = [];
let stopWatchingUser = null;
let stopWatchingRequests = null;
let stopWatchingDecisions = null;
let bookingRequests = {};
let bookingDecisions = {};
let cityNames = new Map();

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 3500);
}

function formatMoney(amount) {
  return `Rs ${Number(amount).toLocaleString("en-US")}`;
}

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function makeBookingItem(booking) {
  const item = document.createElement("article");
  item.className = "booking-item";

  const bookingDate = new Date(`${booking.date}T12:00:00`);
  const dateBox = document.createElement("div");
  dateBox.className = "booking-date";
  const month = document.createElement("span");
  month.textContent = bookingDate.toLocaleDateString("en-US", { month: "short" }).toUpperCase();
  const day = document.createElement("span");
  day.textContent = String(bookingDate.getDate()).padStart(2, "0");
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
  meta.textContent = `${bookingDate.toLocaleDateString("en-US", { weekday: "long" })} · ${booking.time} · 1 hour${booking.decision === "pending" ? " · Awaiting approval; not reserved" : ""}`;

  const price = document.createElement("div");
  price.className = "booking-price";
  const amount = document.createElement("strong");
  amount.textContent = formatMoney(booking.price);
  const status = document.createElement("span");
  status.className = "booking-status";
  status.textContent = booking.decision === "approved"
    ? (booking.date >= localDateString(new Date()) ? "APPROVED" : "PLAYED")
    : booking.decision === "rejected" ? "DECLINED" : "PENDING";
  price.append(amount, status);
  item.append(dateBox, nameColumn, meta, price);
  return item;
}

function renderBookings() {
  const today = localDateString(new Date());
  const upcoming = currentBookings.filter(booking => booking.date >= today && booking.decision === "approved").length;
  const bookingList = document.getElementById("booking-list");
  bookingList.replaceChildren(...currentBookings.map(makeBookingItem));
  document.getElementById("upcoming-count").textContent = String(upcoming);
  document.getElementById("total-count").textContent = String(currentBookings.length);
  document.getElementById("empty-bookings").hidden = currentBookings.length !== 0;
}

function renderProfile(profile) {
  const displayName = profile.displayName || currentUser.displayName || "player";
  const firstName = displayName.trim().split(/\s+/)[0] || "player";
  document.getElementById("profile-name").textContent = firstName;
  document.getElementById("profile-short-name").textContent = firstName;
  document.getElementById("profile-avatar").textContent = firstName.charAt(0).toUpperCase();
  document.getElementById("wallet-balance").textContent = formatMoney(profile.balance);
  const createdAt = Number(profile.createdAt);
  document.getElementById("member-since").textContent = Number.isFinite(createdAt)
    ? new Date(createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" }).toUpperCase()
    : "TODAY";
}

function startDashboard(user) {
  currentUser = user;
  if (stopWatchingUser) stopWatchingUser();
  if (stopWatchingRequests) stopWatchingRequests();
  if (stopWatchingDecisions) stopWatchingDecisions();
  stopWatchingUser = onValue(ref(db, `users/${user.uid}/profile`), snapshot => {
    const profile = snapshot.val();
    if (!profile) {
      showToast("Your Ghuman Sport profile is missing. Check Firebase setup and security rules.");
      return;
    }
    renderProfile(profile);
  }, error => showToast(firebaseErrorMessage(error)));
  stopWatchingRequests = onValue(ref(db, `bookingRequests/${user.uid}`), snapshot => {
    bookingRequests = snapshot.val() || {};
    updateDashboardBookings();
  }, error => showToast(`Could not load booking requests. ${firebaseErrorMessage(error)}`));
  stopWatchingDecisions = onValue(ref(db, `bookingDecisions/${user.uid}`), snapshot => {
    bookingDecisions = snapshot.val() || {};
    updateDashboardBookings();
  }, error => showToast(`Could not load booking decisions. ${firebaseErrorMessage(error)}`));

  document.getElementById("logout-button").addEventListener("click", async () => {
    try {
      await signOut(auth);
      window.location.href = "signin_index.html";
    } catch (error) {
      showToast(firebaseErrorMessage(error));
    }
  });

  document.getElementById("profile-button").addEventListener("click", () => {
    showToast(`Signed in as ${user.email}.`);
  });
}

function updateDashboardBookings() {
  currentBookings = Object.entries(bookingRequests)
    .filter(([, booking]) => booking && typeof booking.date === "string")
    .map(([id, booking]) => ({ ...booking, id, decision: bookingDecisions[id] || "pending" }))
    .sort((first, second) => first.date.localeCompare(second.date));
  renderBookings();
}

function checkAdminAccess(user) {
  get(ref(db, `siteConfig/adminUids/${user.uid}`)).then(snapshot => {
    if (!currentUser || currentUser.uid !== user.uid) return;
    adminLink.hidden = snapshot.val() !== true;
  }).catch(error => {
    if (currentUser && currentUser.uid === user.uid) {
      showToast(`Could not check administrator access. ${firebaseErrorMessage(error)}`);
    }
  });
}

onAuthStateChanged(auth, user => {
  if (!user) {
    adminLink.hidden = true;
    window.location.replace("signin_index.html");
    return;
  }
  startDashboard(user);
  checkAdminAccess(user);
});

watchCityCatalog(cities => {
  cityNames = new Map(cities.map(city => [city.id, city.name]));
  renderBookings();
}, error => showToast(`Could not load cities from Firebase. ${firebaseErrorMessage(error)}`));
