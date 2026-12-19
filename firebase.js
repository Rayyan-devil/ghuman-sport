import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAnalytics, isSupported } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-analytics.js";
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  connectDatabaseEmulator,
  get,
  getDatabase,
  onValue,
  push,
  ref,
  runTransaction,
  serverTimestamp,
  set
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyBDkan-eDchXBPUfsnLWkDhXl7HUiRZQ0o",
  authDomain: "ghuman-sport.firebaseapp.com",
  projectId: "ghuman-sport",
  databaseURL: "https://ghuman-sport-default-rtdb.asia-southeast1.firebasedatabase.app",
  storageBucket: "ghuman-sport.firebasestorage.app",
  messagingSenderId: "1096854300216",
  appId: "1:1096854300216:web:d217fb06afba52cd70a8cd",
  measurementId: "G-134HSEGEPP"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const useEmulators = ["localhost", "127.0.0.1"].includes(window.location.hostname) && window.location.port === "5000";

if (useEmulators) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectDatabaseEmulator(db, "127.0.0.1", 9000);
} else {
  isSupported()
    .then(supported => {
      if (supported) getAnalytics(app);
    })
    .catch(error => console.error("Firebase Analytics could not initialize:", error));
}

function firebaseErrorMessage(error) {
  const messages = {
    "auth/email-already-in-use": "That email already has an account. Try signing in instead.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/invalid-credential": "The email or password is incorrect.",
    "auth/operation-not-allowed": "Email/password sign-in is disabled. Enable it in Firebase Authentication settings.",
    "auth/unauthorized-domain": "Add this website's domain to Firebase Authentication's authorized domains.",
    "auth/weak-password": "Choose a stronger password with at least 8 characters.",
    "auth/network-request-failed": "Firebase could not be reached. Check your internet connection.",
    "auth/too-many-requests": "Too many attempts. Wait a little and try again.",
    "database/permission-denied": "Realtime Database denied this read or write. Deploy database.rules.json and confirm this path is allowed by its security rules.",
    "PERMISSION_DENIED": "Realtime Database denied this read or write. Deploy database.rules.json and confirm this path is allowed by its security rules.",
    "database/network-error": "Realtime Database could not be reached. Check your connection and database URL.",
    "unavailable": "Firebase is temporarily unavailable. Check your connection and try again."
  };
  if (error && error.code && messages[error.code]) return messages[error.code];
  if (error instanceof Error && error.message) return error.message;
  return "Firebase could not complete the request. Check the project setup and try again.";
}

export {
  auth,
  createUserWithEmailAndPassword,
  db,
  firebaseErrorMessage,
  get,
  onAuthStateChanged,
  onValue,
  push,
  ref,
  runTransaction,
  serverTimestamp,
  set,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
};
