import { auth, firebaseErrorMessage, signInWithEmailAndPassword } from "./firebase.js";

const signinForm = document.getElementById("signin-form");
const signinError = document.getElementById("signin-error");
const submitButton = signinForm.querySelector('button[type="submit"]');
const passwordInput = document.getElementById("signin-password");
const passwordToggle = document.getElementById("signin-password-toggle");

function postLoginDestination() {
  const returnTo = new URLSearchParams(window.location.search).get("return");
  return returnTo === "booknow_index.html" || (returnTo && returnTo.startsWith("booknow_index.html?"))
    ? returnTo
    : "city_index.html";
}

passwordToggle.addEventListener("click", () => {
  const isVisible = passwordInput.type === "password";
  passwordInput.type = isVisible ? "text" : "password";
  passwordToggle.setAttribute("aria-label", `${isVisible ? "Hide" : "Show"} password`);
  passwordToggle.setAttribute("aria-pressed", String(isVisible));
});

signinForm.addEventListener("submit", async event => {
  event.preventDefault();
  signinError.textContent = "";

  if (window.location.protocol === "file:") {
    signinError.textContent = "Open Ghuman Sport through a web server or Firebase Hosting before signing in.";
    return;
  }

  const formData = new FormData(signinForm);
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || !password) {
    signinError.textContent = "Enter your email and password to continue.";
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Signing in…";

  try {
    await signInWithEmailAndPassword(auth, email, password);
    window.location.href = postLoginDestination();
  } catch (error) {
    signinError.textContent = firebaseErrorMessage(error);
    submitButton.disabled = false;
    submitButton.innerHTML = "Sign in <span>→</span>";
  }
});
