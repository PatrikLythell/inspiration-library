# PPP Inspiration Bank – browser extension

Chrome / Edge / Arc / Brave (Manifest V3).

- **Right-click an image → Save to Inspiration Bank.** Also on links to image files.
- **Right-click the page → Save images from this page…** (or the toolbar button, or Alt+Shift+S):
  an Eagle-style Batch Save panel lists every image on the page (full-size files behind thumbnails,
  srcset, CSS backgrounds, og:image) with title and size / format, a thumbnail-size slider, search,
  Resolution / Format / Domain filters with counts, shift-click ranges, a board picker (or a new
  board) and Save. Three saves run at a time, with status on each tile.
- Each save goes to `POST /api/references/add` (tagged, embedded, duplicate-checked at 0.96 like
  every other image), with the page as source and the page title as tagger context.
- The toolbar popup sets a default board for right-click saves.

## Sign-in

1. **Silent (Chrome):** `chrome.identity.getAuthToken` with the Google account the Chrome profile is
   signed in with. The server checks the token with Google (`/api/auth/extension/google`): it must be
   issued to our extension client (`GOOGLE_EXTENSION_CLIENT_ID`), and the email must be verified and
   in `GOOGLE_ALLOWED_DOMAINS`. At most one consent click the first time.
2. **Fallback (Edge, Arc, Brave, or a profile without a work account):** a sign-in window
   (`launchWebAuthFlow` → `/api/auth/extension/start`) that reuses the library session in the browser,
   or runs the normal Google / password sign-in. Guests with a password can use this.

Both return a 90-day token (`Authorization: Bearer ilx.…`, HMAC with `PAYLOAD_SECRET`), checked by
an auth strategy on Users, so the extension has the same rights as the person on the website.
New accounts from a Google sign-in are members; only emails in `GOOGLE_ADMIN_EMAILS` become admins.

## Server environment (Vercel)

| Variable | Value |
|---|---|
| `GOOGLE_ALLOWED_DOMAINS` | `ppp.group,spoon.se,ohmy.se,rodolfostudios.se` |
| `GOOGLE_ADMIN_EMAILS` | your own email (everyone else becomes a member) |
| `GOOGLE_EXTENSION_CLIENT_ID` | client id of the "Chrome extension" OAuth client |
| `EXTENSION_IDS` | the Web Store item id (only that extension may receive tokens) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | web OAuth client (website Google button, optional for the extension) |

## Build and publish

```sh
GOOGLE_EXTENSION_CLIENT_ID=… node scripts/pack-extension.mjs   # → extension-dist/inspiration-bank-<version>.zip
```

1. Chrome Web Store developer dashboard (signed in with a PPP account, one-time $5): new item →
   upload the zip → visibility **Unlisted** (Private only works inside one Workspace, and
   ohmy.se / rodolfostudios.se / spoon.se may be outside it). Note the item id.
2. Google Cloud console → APIs & Services → Credentials → OAuth client → type **Chrome extension**,
   item id from step 1. OAuth consent screen: **External**, scope `userinfo.email` only.
3. Rebuild with that client id, bump `version`, upload again. Set the Vercel variables above.
4. Google Admin → Devices → Chrome → Apps & extensions → Users & browsers → pick the OU (or group)
   → + → Add Chrome app or extension by ID → item id → **Force install** (+ pin to toolbar).
   Optional policy for the extension: `{"serverUrl": {"Value": "https://…"}}`.
5. People outside PPP's Workspace install from the unlisted Web Store link.

Safari needs the same code wrapped with `xcrun safari-web-extension-converter` and an Apple
developer account; not done yet.
