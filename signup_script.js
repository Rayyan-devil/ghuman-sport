import {
  auth,
  createUserWithEmailAndPassword,
  db,
  firebaseErrorMessage,
  ref,
  serverTimestamp,
  set,
  signOut,
  updateProfile
} from "./firebase.js";

const signupForm = document.getElementById("signup-form");
const signupError = document.getElementById("signup-error");
const submitButton = signupForm.querySelector('button[type="submit"]');
const passwordInput = document.getElementById("signup-password");
const passwordToggle = document.getElementById("signup-password-toggle");

passwordToggle.addEventListener("click", () => {
  const isVisible = passwordInput.type === "password";
  passwordInput.type = isVisible ? "text" : "password";
  passwordToggle.setAttribute("aria-label", `${isVisible ? "Hide" : "Show"} password`);
  passwordToggle.setAttribute("aria-pressed", String(isVisible));
});

signupForm.addEventListener("submit", async event => {
  event.preventDefault();
  signupError.textContent = "";

  if (window.location.protocol === "file:") {
    signupError.textContent = "Open Ghuman Sport through a web server or Firebase Hosting before creating an account.";
    return;
  }

  const formData = new FormData(signupForm);
  const name = String(formData.get("name") || "").trim();
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");

  if (name.length < 2) {
    signupError.textContent = "Please enter your name (at least 2 characters).";
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    signupError.textContent = "Please enter a valid email address.";
    return;
  }
  if (password.length < 8) {
    signupError.textContent = "Your password needs at least 8 characters.";
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Creating your account…";

  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    try {
      await set(ref(db, `users/${credential.user.uid}`), {
        profile: {
          displayName: name,
          email: credential.user.email,
          balance: 10000,
          createdAt: serverTimestamp()
        }
      });
    } catch (error) {
      await signOut(auth);
      throw new Error(`Your Firebase account was created, but its profile could not be saved. ${firebaseErrorMessage(error)}`);
    }

    await updateProfile(credential.user, { displayName: name });
    window.location.href = "city_index.html";
  } catch (error) {
    signupError.textContent = firebaseErrorMessage(error);
    submitButton.disabled = false;
    submitButton.innerHTML = 'Create account <span>→</span>';
  }
});
