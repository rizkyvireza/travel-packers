# Travel Packers

Reusable packing lists, synced between phone and computer, with reminders before you leave home (12 hours and 1 hour by default, changeable in Settings).

## What is in here

- `site` is the app people open, on your `pages.dev` link (Cloudflare Pages).
- `engine` stores accounts and lists and sends reminders (a small Cloudflare Worker with no public link). Pages cannot do this part by itself.

## Put it online (no terminal)

**A. GitHub**
1. Create a new, empty, private repository called `travel-packers`.
2. Choose "uploading an existing file" and drag in `engine`, `site` and `README.md`. Commit.

**B. The engine (do this first)**
1. In Cloudflare, open Workers & Pages, select Create application, then import the repository.
2. Project name: `travel-packers-engine`
3. Build command: empty. Deploy command: `npx wrangler deploy`
4. Root directory (may be under advanced settings): `engine`
5. Deploy and wait until it succeeds. It has no link to open, which is correct.

**C. The Pages site**
1. Select Create application again. At the bottom of the page choose the link to continue to Pages, then Import an existing Git repository.
2. Pick the same repository and select Begin setup.
3. Project name: `travel-packers`. Framework preset: None. Build command: empty.
4. Root directory (advanced): `site`. Build output directory: `public`
5. Save and Deploy.
6. Open your `pages.dev` link **straight away** and create your account. Whoever opens it first becomes the owner.

## Reminders on iPhone (iOS 16.4 or newer)

1. Open the link in Safari, tap Share, then Add to Home Screen.
2. Open Travel Packers from the new icon and sign in again. iPhone keeps it separate from Safari.
3. Tap the settings icon, then Turn on reminders, then Allow. A test notification arrives right away.

## Share it with friends and family

1. In the app, open Settings and tap Send invite link. Send it to people you trust.
2. Each person makes their own account. In the app, nobody sees anyone else's lists, the owner included. Up to 50 people.
3. If the link spreads too far, tap Replace link. The old one stops working and existing accounts are not affected.
4. If someone forgets their password, tap the dots next to their name and send them a reset link.

You run the Cloudflare account that stores everyone's lists, so ask people not to put passwords or card numbers in them.

## If you, the owner, forget your password

In Cloudflare, open `travel-packers-engine`, go to Settings, then Variables and Secrets. Add a secret named `RESET_CODE` with a long code of your choice. Sign in with your name and that code, change your password in the app, then delete `RESET_CODE`.

## Changing the app later

- After changing any file in `site/public`, also change `VERSION` in `site/public/sw.js` (for example `tp-3` to `tp-4`). Otherwise devices keep showing the old copy.
- Do not rename `Packer` or edit `migrations` in `engine/wrangler.jsonc`. Your saved lists live there.

## Credits

- Icons: Lucide (lucide.dev), ISC License, Copyright (c) Lucide Icons and Contributors. Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies. The software is provided "as is" without warranty of any kind.
- Font: Urbanist, Copyright The Urbanist Project Authors, SIL Open Font License 1.1 (openfontlicense.org).
- No third-party code packages are used.
