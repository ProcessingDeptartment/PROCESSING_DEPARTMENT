# Device Setup Flow — "Set Up This Device"

## What it does

The `#deviceSetupBtn` button on the home page (shown only when nobody is signed in) opens a modal with browser setup steps, then sends the user on to the existing device sign-in page.

**Modal steps (`public/index.html`, "Set Up This Device modal" script):**

1. Open **Chrome** on this device
2. Navigate to `processing-department.onrender.com`
3. Bookmark the page — press **Ctrl+D** (or tap the star in the address bar)
4. Keep this tab open during your shift

Buttons:

- **Continue** (primary) — goes to `pages/device-signin.html`
- **Close** (secondary) — closes the modal; clicking the backdrop also closes it

## Enrolment (already built — no new API work)

| Piece | File |
|------|------|
| Passkey entry page | `public/pages/device-signin.html` |
| Endpoint | `src/device-enroll.js` — `POST /api/auth/device-enroll` `{ passkey, deviceId, label }` → `{ ok, key, displayName }` |
| Key storage / sending | `public/lib/api-backend.js` — `FacilityApi.setKey()` stores it; every API request sends it |
| Admin list of enrolled devices | `public/pages/devices.html` |

Flow: the user enters their passkey on Device Sign-in → the server checks it and returns the access key → the page stores it with `FacilityApi.setKey()` → status shows "Authorised". A wrong passkey shows the server's error and nothing is stored.

### Rules

- **The access key is never displayed** to the user at any point.
- Do **not** call `AccessControl.unlockForSession()` here — that is for a personal session unlock, not device enrolment.
- Device enrolment is once per device (persistent); personal login is per session.

History: commit `8238c79` (23 Nov 2026) replaced the old `#deviceLink` anchor with an instructions-only modal, which left no way to enrol from the home page. Fixed 8 Dec 2026 by adding Continue.
