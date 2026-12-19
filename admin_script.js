import {
  auth,
  db,
  firebaseErrorMessage,
  get,
  onAuthStateChanged,
  onValue,
  ref,
  runTransaction,
  set,
  signOut
} from "./firebase.js";
import { watchPublicSiteConfig } from "./site_config.js";
import { getSlotCounts, parseBookingTime } from "./rtdb_booking_utils.mjs";

const adminStatus = document.getElementById("admin-status");
const accessCard = document.getElementById("access-card");
const accessMessage = document.getElementById("access-message");
const uidRow = document.getElementById("uid-row");
const signInLink = document.getElementById("signin-link");
const signOutButton = document.getElementById("signout-button");
const adminForm = document.getElementById("admin-form");
const availabilityEditor = document.getElementById("availability-editor");
const toast = document.getElementById("toast");
let toastTimer;
let currentConfig = null;
let currentUser = null;
let stopWatchingConfig = null;
let stopWatchingRequests = null;
let stopWatchingDecisions = null;
let bookingRequests = {};
let bookingDecisions = {};
let recordSequence = 0;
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

const recordContainers = {
  cities: document.getElementById("city-list"),
  sports: document.getElementById("sport-list"),
  courts: document.getElementById("court-list")
};

function setStatus(message, state) {
  adminStatus.textContent = message;
  adminStatus.classList.toggle("is-error", state === "error");
  adminStatus.classList.toggle("is-success", state === "success");
  adminStatus.classList.toggle("is-warning", state === "warning");
}

function setSlotStatus(message, state) {
  const status = document.getElementById("slot-status");
  status.textContent = message;
  status.classList.toggle("is-error", state === "error");
  status.classList.toggle("is-success", state === "success");
}

async function publishAvailabilitySummary(courtId, date, timeKey, slot, defaultCapacity) {
  const counts = getSlotCounts(slot, defaultCapacity);
  const revision = Number.isInteger(slot && slot.revision) ? slot.revision : 0;
  await runTransaction(ref(db, `availabilitySummary/${courtId}/${date}/${timeKey}`), current => {
    if (Number.isInteger(current && current.revision) && current.revision >= revision) return;
    return { capacity: counts.capacity, booked: counts.booked, revision };
  }, { applyLocally: false });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 4000);
}

function createField(card, field, value, options) {
  const wrapper = document.createElement("label");
  wrapper.className = `record-field${field.type === "checkbox" ? " is-check" : ""}`;
  if (field.type === "checkbox") {
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = value === true;
    checkbox.dataset.field = field.name;
    wrapper.append(checkbox, document.createTextNode(field.label));
    card.append(wrapper);
    return;
  }

  const labelText = document.createElement("span");
  labelText.textContent = field.label;
  let input;
  if (field.type === "select") {
    input = document.createElement("select");
    (options || []).forEach(option => {
      const item = new Option(option.name, option.id);
      input.add(item);
    });
    if (value) input.value = value;
  } else {
    input = document.createElement("input");
    input.type = field.type || "text";
    if (field.type === "number") {
      input.min = field.min ?? "0";
      input.max = field.max ?? "10000000";
      input.step = field.step ?? "1";
    }
    if (field.type === "url") input.placeholder = "https://images.unsplash.com/…";
    input.value = value === undefined || value === null ? "" : String(value);
  }
  input.dataset.field = field.name;
  input.required = field.required !== false;
  if (field.maxLength) input.maxLength = field.maxLength;
  wrapper.append(labelText, input);
  card.append(wrapper);
}

function recordFields(kind, record) {
  const idField = { name: "id", label: "Record ID", type: "text", required: true, maxLength: 40 };
  if (kind === "cities") {
    return [idField, { name: "name", label: "City name", required: true, maxLength: 80 }, { name: "active", label: "Active", type: "checkbox" }];
  }
  if (kind === "sports") {
    return [
      idField,
      { name: "name", label: "Sport name", required: true, maxLength: 80 },
      { name: "category", label: "Category label", required: true, maxLength: 80 },
      { name: "active", label: "Active", type: "checkbox" }
    ];
  }
  return [
    idField,
    { name: "name", label: "Court name", required: true, maxLength: 100 },
    { name: "cityId", label: "City", type: "select" },
    { name: "sportId", label: "Sport", type: "select" },
    { name: "address", label: "Address", required: true, maxLength: 180 },
    { name: "description", label: "Description", required: true, maxLength: 500 },
    { name: "pricePerHour", label: "Price per hour (Rs)", type: "number", min: "0", max: "10000000" },
    { name: "capacityPerSlot", label: "Default spots per time", type: "number", min: "1", max: "500" },
    { name: "imageUrl", label: "Image URL", type: "url", required: true },
    { name: "tag", label: "Card tag", required: true, maxLength: 40 },
    { name: "rating", label: "Rating", type: "number", min: "0", max: "5", step: "0.1" },
    { name: "active", label: "Active", type: "checkbox" }
  ];
}

function addRecordCard(kind, id, record) {
  const card = document.createElement("article");
  card.className = "record-card";
  card.dataset.kind = kind;
  const head = document.createElement("div");
  head.className = "record-card-head";
  const title = document.createElement("strong");
  title.textContent = record.name || id;
  const remove = document.createElement("button");
  remove.className = "remove-button";
  remove.type = "button";
  remove.textContent = "Remove";
  remove.addEventListener("click", () => card.remove());
  head.append(title, remove);

  const fields = document.createElement("div");
  fields.className = "record-fields";
  const cityOptions = Object.entries(currentConfig.cities || {}).map(([key, city]) => ({ id: key, name: city.name || key }));
  const sportOptions = Object.entries(currentConfig.sports || {}).map(([key, sport]) => ({ id: key, name: sport.name || key }));
  recordFields(kind, record).forEach(field => {
    let value = field.name === "id" ? id : record[field.name];
    if (kind === "courts" && field.name === "cityId" && !value) value = cityOptions[0] && cityOptions[0].id;
    if (kind === "courts" && field.name === "sportId" && !value) value = sportOptions[0] && sportOptions[0].id;
    const options = field.name === "cityId" ? cityOptions : field.name === "sportId" ? sportOptions : [];
    createField(fields, field, value, options);
  });
  card.append(head, fields);
  return card;
}

function renderCollection(kind) {
  const container = recordContainers[kind];
  container.replaceChildren();
  const records = currentConfig[kind] || {};
  Object.entries(records).forEach(([id, record]) => {
    container.append(addRecordCard(kind, id, record));
  });
}

function updateSlotOptions() {
  const courtSelect = document.getElementById("slot-court");
  const timeSelect = document.getElementById("slot-time");
  const courts = Object.entries(currentConfig.courts || {})
    .filter(([, court]) => court.active === true)
    .map(([id, court]) => new Option(court.name, id));
  const times = (currentConfig.bookingTimes || []).map(time => new Option(time, time));
  courtSelect.replaceChildren(...courts);
  timeSelect.replaceChildren(...times);
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  document.getElementById("slot-date").min = date;
  if (!document.getElementById("slot-date").value) document.getElementById("slot-date").value = date;
}

function renderConfig(config, usingSeed) {
  currentConfig = JSON.parse(JSON.stringify(config));
  document.getElementById("brand-name").textContent = config.home.brandName;
  document.querySelectorAll("[data-home-field]").forEach(input => {
    const key = input.dataset.homeField;
    input.value = config.home[key] || "";
  });
  renderPageCopy(config.pages);
  document.getElementById("booking-times").value = config.bookingTimes.join("\n");
  renderCollection("cities");
  renderCollection("sports");
  renderCollection("courts");
  updateSlotOptions();
  adminForm.hidden = false;
  availabilityEditor.hidden = false;
  document.getElementById("booking-request-section").hidden = false;
  startBookingRequestQueue();
  setStatus(
    usingSeed
      ? "The server catalog is not initialized yet. Review these starter settings and save them to publish the catalog."
      : "Catalog loaded. Save your changes to publish them.",
    usingSeed ? "warning" : ""
  );
}

function hasCompletePageCopy(pages) {
  return Object.entries(PAGE_COPY_FIELDS).every(([page, fields]) =>
    pages && pages[page] && fields.every(field =>
      typeof pages[page][field] === "string" && pages[page][field].trim()
    )
  );
}

function renderPageCopy(pages) {
  const container = document.getElementById("page-copy-fields");
  container.replaceChildren();
  Object.entries(PAGE_COPY_FIELDS).forEach(([page, fields]) => {
    fields.forEach(field => {
      const label = document.createElement("label");
      const title = document.createElement("span");
      title.textContent = `${page.replace(/([A-Z])/g, " $1")} · ${field.replace(/([A-Z])/g, " $1")}`;
      const input = document.createElement("textarea");
      input.dataset.page = page;
      input.dataset.pageField = field;
      input.maxLength = 500;
      input.required = true;
      input.rows = 2;
      input.value = pages[page][field] || "";
      label.append(title, input);
      container.append(label);
    });
  });
}

function fetchSeedConfig() {
  return fetch("site-config.seed.json", { cache: "no-store" }).then(response => {
    if (!response.ok) throw new Error("Could not load the starter catalog.");
    return response.json();
  });
}

function startCatalogRead() {
  if (stopWatchingConfig) stopWatchingConfig();
  let receivedConfig = false;
  stopWatchingConfig = watchPublicSiteConfig(async config => {
    if (receivedConfig) return;
    receivedConfig = true;
    let resolvedConfig = config;
    let copyMigrationNeeded = false;
    if (!hasCompletePageCopy(config.pages)) {
      try {
        const seed = await fetchSeedConfig();
        resolvedConfig = { ...config, pages: seed.pages };
        copyMigrationNeeded = true;
      } catch (error) {
        setStatus(error.message, "error");
        return;
      }
    }
    renderConfig(resolvedConfig, false);
    if (copyMigrationNeeded) {
      setStatus("Existing catalog loaded. Default copy is ready to customize; save to publish the new page content.", "warning");
    }
    if (stopWatchingConfig) {
      stopWatchingConfig();
      stopWatchingConfig = null;
    }
  }, async error => {
    if (receivedConfig) return;
    if (error.message.includes("catalog is missing or incomplete")) {
      try {
        const seed = await fetchSeedConfig();
        renderConfig(seed, true);
      } catch (seedError) {
        setStatus(seedError.message, "error");
      }
      return;
    }
    setStatus(error.message, "error");
  });
}

function collectCollection(kind) {
  const records = {};
  recordContainers[kind].querySelectorAll(".record-card").forEach(card => {
    const record = {};
    card.querySelectorAll("[data-field]").forEach(input => {
      const name = input.dataset.field;
      if (name === "id") return;
      if (input.type === "checkbox") {
        record[name] = input.checked;
      } else if (input.type === "number") {
        record[name] = Number(input.value);
      } else {
        record[name] = input.value.trim();
      }
    });
    const id = card.querySelector('[data-field="id"]').value.trim();
    if (!id) throw new Error("Every record needs an ID.");
    if (Object.prototype.hasOwnProperty.call(records, id)) {
      throw new Error(`The ID "${id}" is used more than once in ${kind}.`);
    }
    records[id] = record;
  });
  return records;
}

function collectConfig() {
  const config = {
    home: {},
    pages: {},
    cities: collectCollection("cities"),
    sports: collectCollection("sports"),
    courts: collectCollection("courts"),
    bookingTimes: document.getElementById("booking-times").value
      .split(/\r?\n/)
      .map(time => time.trim())
      .filter(Boolean)
  };
  document.querySelectorAll("[data-home-field]").forEach(input => {
    config.home[input.dataset.homeField] = input.value.trim();
  });
  document.querySelectorAll("[data-page][data-page-field]").forEach(input => {
    const { page, pageField } = input.dataset;
    if (!config.pages[page]) config.pages[page] = {};
    config.pages[page][pageField] = input.value.trim();
  });
  return config;
}

function renderBookingRequests() {
  const container = document.getElementById("booking-request-list");
  if (!container) return;
  const requests = Object.entries(bookingRequests || {}).flatMap(([uid, records]) =>
    Object.entries(records || {}).map(([id, request]) => ({
      uid,
      id,
      request,
      decision: bookingDecisions[uid] && bookingDecisions[uid][id]
    }))
  ).filter(item => item.request && typeof item.request.date === "string")
    .sort((first, second) => first.request.date.localeCompare(second.request.date));

  container.replaceChildren();
  if (!requests.length) {
    const empty = document.createElement("p");
    empty.className = "section-help";
    empty.textContent = "No booking requests yet.";
    container.append(empty);
    return;
  }

  requests.forEach(({ uid, id, request, decision }) => {
    const card = document.createElement("article");
    card.className = "booking-request-card";
    const heading = document.createElement("h3");
    heading.textContent = `${request.court} · ${request.city}`;
    const details = document.createElement("p");
    details.textContent = `${request.playerName || "Player"} · ${request.date} · ${request.time} · ${Number(request.price).toLocaleString("en-US")} Rs`;
    const user = document.createElement("p");
    user.className = "booking-request-uid";
    user.textContent = `User UID: ${uid}`;
    const state = document.createElement("p");
    state.className = "booking-request-state";
    state.textContent = decision
      ? decision.toUpperCase()
      : "PENDING · no spot reserved";
    card.append(heading, details, user, state);

    if (!decision) {
      const actions = document.createElement("div");
      actions.className = "booking-request-actions";
      ["approved", "rejected"].forEach(value => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = value === "approved" ? "primary-button" : "secondary-button";
        button.textContent = value === "approved" ? "Approve" : "Reject";
        button.addEventListener("click", () => decideBooking(uid, id, request, value, button));
        actions.append(button);
      });
      card.append(actions);
    }
    container.append(card);
  });
}

function startBookingRequestQueue() {
  if (stopWatchingRequests) stopWatchingRequests();
  if (stopWatchingDecisions) stopWatchingDecisions();
  stopWatchingRequests = onValue(ref(db, "bookingRequests"), snapshot => {
    document.getElementById("booking-request-status").textContent = "";
    bookingRequests = snapshot.val() || {};
    renderBookingRequests();
  }, error => {
    document.getElementById("booking-request-status").textContent =
      `Could not load booking requests. ${firebaseErrorMessage(error)}`;
  });
  stopWatchingDecisions = onValue(ref(db, "bookingDecisions"), snapshot => {
    document.getElementById("booking-request-status").textContent = "";
    bookingDecisions = snapshot.val() || {};
    renderBookingRequests();
  }, error => {
    document.getElementById("booking-request-status").textContent =
      `Could not load booking decisions. ${firebaseErrorMessage(error)}`;
  });
}

async function decideBooking(uid, id, request, decision, button) {
  button.disabled = true;
  const decisionRef = ref(db, `bookingDecisions/${uid}/${id}`);
  const parsedTime = parseBookingTime(request.time);
  const court = currentConfig && currentConfig.courts && currentConfig.courts[request.courtId];
  const city = currentConfig && currentConfig.cities && currentConfig.cities[request.cityId];
  const sport = currentConfig && currentConfig.sports && currentConfig.sports[request.sportId];
  const catalogMatchesRequest = Boolean(
    court && city && sport
    && court.active === true && city.active === true && sport.active === true
    && request.court === court.name
    && request.city === city.name
    && request.sport === sport.name
    && Number(request.price) === Number(court.pricePerHour)
    && currentConfig.bookingTimes.includes(request.time)
  );
  if (decision === "approved" && (!parsedTime || !catalogMatchesRequest)) {
    button.disabled = false;
    showToast("This request no longer matches an active court or time.");
    return;
  }

  let slotRef = null;
  try {
    if (decision === "approved") {
      slotRef = ref(db, `availability/${request.courtId}/${request.date}/${parsedTime.key}`);
      const result = await runTransaction(slotRef, current => {
        const slot = current && typeof current === "object"
          ? current
          : { capacity: Number(court.capacityPerSlot), reservations: {} };
        const reservations = slot.reservations && typeof slot.reservations === "object"
          ? slot.reservations
          : {};
        const existing = reservations[id];
        if (existing) {
          return existing.bookingId === id && existing.status === "confirmed"
            ? slot
            : undefined;
        }
        if (getSlotCounts(slot, Number(court.capacityPerSlot)).remaining < 1) return;
        return {
          ...slot,
          revision: Number.isInteger(slot.revision) ? slot.revision + 1 : 1,
          reservations: {
            ...reservations,
            [id]: {
              bookingId: id,
              status: "confirmed",
              approvedAt: Date.now()
            }
          }
        };
      }, { applyLocally: false });
      if (!result.committed) throw new Error("No spots remain at this time. The request was not approved.");
      await publishAvailabilitySummary(
        request.courtId,
        request.date,
        parsedTime.key,
        result.snapshot.val(),
        Number(court.capacityPerSlot)
      );
    }

    await set(decisionRef, decision);
    showToast(decision === "approved" ? "Booking approved." : "Booking request rejected.");
  } catch (error) {
    if (decision === "approved" && slotRef) {
      try {
        const savedDecision = await get(decisionRef);
        if (savedDecision.val() !== "approved") {
          const rollback = await runTransaction(slotRef, current => {
            const reservations = current && current.reservations;
            const reservation = reservations && reservations[id];
            if (!reservation || reservation.bookingId !== id) return;
            const remainingReservations = { ...reservations };
            delete remainingReservations[id];
            return {
              ...current,
              revision: Number.isInteger(current.revision) ? current.revision + 1 : 1,
              reservations: remainingReservations
            };
          }, { applyLocally: false });
          if (rollback.committed) {
            await publishAvailabilitySummary(
              request.courtId,
              request.date,
              parsedTime.key,
              rollback.snapshot.val(),
              Number(court.capacityPerSlot)
            );
          }
        }
      } catch (rollbackError) {
        showToast(`Could not save the decision and could not release the reserved spot. ${firebaseErrorMessage(rollbackError)}`);
        return;
      }
    }
    showToast(firebaseErrorMessage(error));
  } finally {
    button.disabled = false;
  }
}

function attachAddButton(buttonId, kind) {
  document.getElementById(buttonId).addEventListener("click", () => {
    recordSequence += 1;
    const id = `new-${kind.slice(0, -1)}-${recordSequence}`;
    const record = { active: true };
    if (kind === "cities") record.name = "";
    if (kind === "sports") Object.assign(record, { name: "", category: "" });
    if (kind === "courts") {
      Object.assign(record, {
        name: "",
        cityId: Object.keys(currentConfig.cities || {})[0] || "",
        sportId: Object.keys(currentConfig.sports || {})[0] || "",
        address: "",
        description: "",
        pricePerHour: 0,
        capacityPerSlot: 1,
        imageUrl: "",
        tag: "",
        rating: 0
      });
    }
    recordContainers[kind].append(addRecordCard(kind, id, record));
    recordContainers[kind].lastElementChild.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

function getSelectedSlotRequest() {
  const courtId = document.getElementById("slot-court").value;
  const date = document.getElementById("slot-date").value;
  const time = document.getElementById("slot-time").value;
  if (!courtId || !date || !time) throw new Error("Choose a court, date, and start time.");
  const parsedTime = parseBookingTime(time);
  if (!parsedTime) throw new Error("Choose a valid start time.");
  return { courtId, date, time, timeKey: parsedTime.key };
}

async function loadSlotAvailability() {
  setSlotStatus("Loading current capacity…");
  try {
    const slot = await getSelectedSlotRequest();
    const snapshot = await get(ref(db, `availability/${slot.courtId}/${slot.date}/${slot.timeKey}`));
    const court = currentConfig.courts[slot.courtId];
    const counts = getSlotCounts(snapshot.val(), Number(court.capacityPerSlot));
    document.getElementById("slot-capacity").value = counts.capacity;
    setSlotStatus(`${counts.booked} approved · ${counts.remaining} available.`);
  } catch (error) {
    setSlotStatus(firebaseErrorMessage(error), "error");
  }
}

document.getElementById("admin-form").addEventListener("submit", async event => {
  event.preventDefault();
  const saveButton = adminForm.querySelector('button[type="submit"]');
  saveButton.disabled = true;
  setStatus("Saving and validating settings…");
  try {
    const config = collectConfig();
    await set(ref(db, "siteConfig/public"), config);
    currentConfig = config;
    document.getElementById("brand-name").textContent = config.home.brandName;
    updateSlotOptions();
    setStatus("Saved. Public pages are now using the updated catalog.", "success");
    showToast("Website settings saved.");
  } catch (error) {
    setStatus(firebaseErrorMessage(error), "error");
    showToast(firebaseErrorMessage(error));
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById("load-slot").addEventListener("click", loadSlotAvailability);
document.getElementById("save-slot").addEventListener("click", async () => {
  const saveButton = document.getElementById("save-slot");
  saveButton.disabled = true;
  try {
    const slot = await getSelectedSlotRequest();
    const capacity = Number(document.getElementById("slot-capacity").value);
    if (!Number.isInteger(capacity) || capacity < 0 || capacity > 500) {
      throw new Error("Capacity must be a whole number from 0 to 500.");
    }
    const court = currentConfig.courts[slot.courtId];
    const result = await runTransaction(ref(db, `availability/${slot.courtId}/${slot.date}/${slot.timeKey}`), current => {
      const counts = getSlotCounts(current, Number(court.capacityPerSlot));
      if (capacity < counts.booked) return;
      return {
        ...(current && typeof current === "object" ? current : {}),
        revision: Number.isInteger(current && current.revision) ? current.revision + 1 : 1,
        capacity,
        reservations: current && current.reservations && typeof current.reservations === "object"
          ? current.reservations
          : {}
      };
    }, { applyLocally: false });
    if (!result.committed) throw new Error("Capacity cannot be lower than the number of approved bookings.");
    await publishAvailabilitySummary(
      slot.courtId,
      slot.date,
      slot.timeKey,
      result.snapshot.val(),
      Number(court.capacityPerSlot)
    );
    const counts = getSlotCounts(result.snapshot.val(), Number(court.capacityPerSlot));
    setSlotStatus(`${counts.booked} approved · ${counts.remaining} available. Capacity saved.`, "success");
    showToast("Slot capacity saved.");
  } catch (error) {
    setSlotStatus(firebaseErrorMessage(error), "error");
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById("copy-uid").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(currentUser.uid);
    showToast("Account UID copied.");
  } catch {
    showToast("Select and copy the UID shown on the page.");
  }
});

signOutButton.addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    showToast(firebaseErrorMessage(error));
  }
});

attachAddButton("add-city", "cities");
attachAddButton("add-sport", "sports");
attachAddButton("add-court", "courts");

onAuthStateChanged(auth, async user => {
  currentUser = user;
  accessCard.hidden = false;
  signInLink.hidden = Boolean(user);
  signOutButton.hidden = !user;
  adminForm.hidden = true;
  availabilityEditor.hidden = true;
  document.getElementById("booking-request-section").hidden = true;
  uidRow.hidden = !user;
  if (!user) {
    if (stopWatchingRequests) {
      stopWatchingRequests();
      stopWatchingRequests = null;
    }
    if (stopWatchingDecisions) {
      stopWatchingDecisions();
      stopWatchingDecisions = null;
    }
    if (stopWatchingConfig) {
      stopWatchingConfig();
      stopWatchingConfig = null;
    }
    setStatus("Sign in to check administrator access.", "");
    accessMessage.textContent = "Only accounts explicitly authorized in Firebase can edit this website.";
    document.getElementById("access-signin").hidden = false;
    return;
  }

  document.getElementById("access-signin").hidden = true;
  document.getElementById("account-uid").textContent = user.uid;
  accessMessage.textContent = `Signed in as ${user.email || user.uid}. Checking Realtime Database access…`;
  setStatus("Verifying administrator permissions…");
  try {
    const result = await get(ref(db, `siteConfig/adminUids/${user.uid}`));
    if (!currentUser || currentUser.uid !== user.uid) return;
    if (result.val() !== true) {
      accessMessage.textContent = "This account is signed in but is not an authorized administrator.";
      setStatus("Administrator access is not enabled for this account.", "error");
      return;
    }
    accessMessage.textContent = "Administrator access verified by Realtime Database security rules.";
    accessCard.hidden = false;
    startCatalogRead();
  } catch (error) {
    accessMessage.textContent = firebaseErrorMessage(error);
    setStatus(firebaseErrorMessage(error), "error");
  }
});
