# Hello 2027

A mobile-only New Year 2027 countdown and greeting card wall built with pure HTML, CSS, and vanilla JavaScript.

**Live site:** [https://rxsnippet.github.io/hello-2027/](https://rxsnippet.github.io/hello-2027/)  
**Demo mode:** [https://rxsnippet.github.io/hello-2027/?demo=1](https://rxsnippet.github.io/hello-2027/?demo=1)

> Designed exclusively for mobile screens (`360–430px`). On desktop widths, it shows `"Please open on your phone."`

## Features

- **Countdown Clock:** Live local-time countdown to January 1, 2027 (`00:00`) with frosted-glass flip tiles and a dramatic last-10-seconds overlay.
- **Midnight Celebration:** Ambient aurora mesh, shooting stars, fireworks, confetti, balloons, and a frosted-glass celebration popup with a personal note signed **by Rupam Sadhukhan**.
- **Email-Only Login:** Passwordless sign-in (Firebase Email Link auth in real mode; instant local demo login in Demo Mode). Emails are never shown publicly.
- **Realistic 3D Post Box & Card Wall:** Crimson-lacquered & brushed-brass 3D pillar post box, folded rectangle cardstock covers, infinite-scroll wall, and a slot-clipped wax-seal envelope drop animation.
- **Left-Spine Book-Flip Opening:** Tapping any card swings the cover open along its left spine to reveal the warm cream-yellow ruled note paper inside.
- **4-Step Greeting Card Creator:**
  1. Write inside note (max 250 chars) & `by Name` (max 30 chars)
  2. Choose cover colour (default Simple White + 8 curated colours) & 1 of 4 fonts (`Editorial`, `Modern`, `Rounded`, `Script`)
  3. Place up to 20 minimal vector stickers (drag, pinch/slide scale, rotate, remove)
  4. Preview (Cover ↔ Inside flip) & Confirm and Post
- **Sound Effects:** Procedural Web Audio API SFX (tap, tick, fireworks, card open, whoosh, thud + brass latch clink, success) with a persistent mute button.
- **Safety:** Plain-text rendering (`textContent`), bad-word filter, max 3 cards per email, Report button, and Admin Hide moderation.

## Firebase Setup (Optional Real Mode)

Out of the box, the site runs cleanly in **Demo Mode** (`localStorage` only). To switch to live shared Firebase mode (Auth + Firestore), follow [FIREBASE_SETUP.md](./FIREBASE_SETUP.md).
