# Ghuman Sport

Static sports-court booking pages using Firebase Authentication and Realtime Database. The project works on Firebase Spark without Cloud Functions or a Blaze billing upgrade.

The site is installable as a Progressive Web App. Open the HTTPS site and use **Install** or the browser menu. On iPhone/iPad, use Safari's **Share** → **Add to Home Screen**. Sign-in, availability, and booking requests require an internet connection.

## Firebase setup

1. Open the `ghuman-sport` project in Firebase.
2. Enable **Email/Password** under Authentication sign-in providers.
3. Create the default Realtime Database in `asia-southeast1`.
4. Add each website host to Authentication → Settings → Authorized domains. For GitHub Pages, add `rayyan-devil.github.io` without the scheme or path.
5. Deploy `database.rules.json` before enabling signup, booking, or admin use.

The Firebase web configuration in `firebase.js` is public client configuration. Realtime Database rules restrict catalog writes, capacity changes, decisions, and booking requests by UID. `/availability` is admin-only; `/availabilitySummary` exposes aggregate counts without reservation records or customer identifiers.

## Run locally

Install dependencies:

```sh
npm install
```

Install a Java runtime supported by Firebase Emulator Suite, then start the Hosting, Authentication, and Realtime Database emulators:

```sh
npm run dev
```

Open `http://127.0.0.1:5000`. Local accounts and requests do not affect production data.

## Deploy

Authenticate Firebase CLI with an account that can access `ghuman-sport`, then deploy Hosting and Realtime Database rules:

```sh
npx firebase login
npm run deploy -- --project ghuman-sport
```

This deploy command intentionally excludes Cloud Functions, which are not used in Spark mode. If hosting on GitHub Pages, publish the updated static files there after deploying the database rules.

## Admin and catalog

1. Create and sign in to a user account on the hosted website.
2. Open `admin_index.html`; it displays the account UID.
3. In Realtime Database, add `/siteConfig/adminUids/<UID>` with the boolean value `true`.
4. Reload the admin page. If no catalog exists, review the starter values from `site-config.seed.json` and save them.

Users can read only their own admin-role value, and no account can grant roles through the website. Admins can edit catalog content, booking times, capacity overrides, and review requests. Approval uses an RTDB transaction so concurrent admin approvals cannot exceed the slot capacity.

## Booking requests

Signup profiles remain under `users/{uid}/profile`. New requests are saved at `bookingRequests/{uid}/{requestId}` and only that user and administrators can read them. A request is not a reservation and does not deduct the displayed profile balance. An administrator may approve it if capacity remains or reject it. Customers can see their pending, approved, and rejected requests in real time.

Booking times are managed in the admin panel and restricted to 5:00 PM–5:00 AM. No online payment is connected, and venue availability outside this app is not synchronized. Hosting also applies a restrictive Content Security Policy and standard security headers.

## Tests

```sh
npm test
```
