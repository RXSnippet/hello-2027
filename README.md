<div align="center">

<img src="./docs/banner.png" alt="Hello 2027 — Mobile-First New Year Greeting Card Wall" width="100%" />

# Hello 2027

**A mobile-only New Year celebration & greeting card wall** built with zero-framework HTML, CSS, and vanilla ES Modules — powered by **Firebase Auth & Cloud Firestore** and deployed on **Vercel**.

[![Live App](https://img.shields.io/badge/LIVE_APP-hello2027--wall.vercel.app-1F1FC4?style=for-the-badge&logo=vercel&logoColor=FDF0D2)](https://hello2027-wall.vercel.app/)
[![Firebase](https://img.shields.io/badge/BACKEND-Firebase_Auth_%26_Firestore-FF5A2C?style=for-the-badge&logo=firebase&logoColor=FDF0D2)](./FIREBASE_SETUP.md)
[![Stack](https://img.shields.io/badge/STACK-HTML5_•_CSS3_•_Vanilla_JS-2FD0B5?style=for-the-badge&labelColor=1B1B24)](./index.html)
[![Mobile First](https://img.shields.io/badge/VIEWPORT-Mobile_Only_(360–430px)-FFD23F?style=for-the-badge&labelColor=1B1B24)](https://hello2027-wall.vercel.app/)

[Open Live App](https://hello2027-wall.vercel.app/) &nbsp;·&nbsp; [Screenshots](#-live-screenshots) &nbsp;·&nbsp; [Features](#-features) &nbsp;·&nbsp; [Architecture](#-architecture) &nbsp;·&nbsp; [Security](#-security--performance) &nbsp;·&nbsp; [Setup](#-local-setup)

</div>

---

## 📱 Live Screenshots

<div align="center">
  <img src="./docs/showcase.png" alt="Hello 2027 live mobile screenshots showing the spinning CD player, live card wall with likes, and envelope reveal mail" width="100%" />
</div>

> **Note:** Hello 2027 is crafted exclusively for mobile screens (`360–430px`). Opening it on a desktop viewport displays `"Please open on your phone."`

---

## ✨ Features

| Feature | Description |
| :--- | :--- |
| **0ms 10-Second Intro** | Every visit opens instantaneously with a full-screen 10-second poster countdown and a **Skip →** button, revealing the **Happy New Year 2027** celebration note popup signed **by Rupam Sadhukhan**. |
| **Live 2028 Countdown** | Server-synced **IST** clock (`2028-01-01 00:00:00 IST`) rendered on the Home screen with NTP-style multi-sample edge syncing and monotonic `performance.now()` drift protection. |
| **Spinning CD Player** | Loops **3 instrumental MP3 tracks** from a tactile top-right spinning disc. Tapping the disc switches tracks and reveals the adjacent **Mute/Unmute** button plus the current track popup. |
| **Permanent `NY27` IDs** | Email-based instant login with a deterministic, permanent Firebase Auth UID and shareable **`NY27-XXXXX`** friend ID per email. Emails are never exposed publicly. |
| **Public Card Wall** | Flat screen-printed risograph poster UI, **unlimited card sending**, real-time ranked sorting by atomic **Heart Likes**, top-left **Home** shortcut, and bottom dock (**Card Wall**, **Create**, **Inbox**). |
| **Big Red Post Box Inbox** | Interactive red post box with dynamic shaking and popping letter animations, a **4-stage envelope-to-card reveal**, auto-saved **Drafts** wall, **Sent Letters** view under your Unique ID, and one-tap **PNG Save** download. |
| **4-Step Card Creator** | Write a note (`250` chars) & dedication, choose from **15 cover colours** and **4 fonts** (`Editorial`, `Modern`, `Rounded`, `Script`), drag/scale/rotate up to **20 vector stickers**, preview the Cover ↔ Inside flip, and post. |

---

## 🏗 Architecture

```mermaid
flowchart LR
    U["Mobile Browser (360-430px)"] --> V["Vercel Edge CDN"]
    V --> APP["Vanilla ES Modules (index.html + js/app.js)"]
    V --> MP3["/audio/*.mp3 (Immutable 1yr Cache)"]
    APP --> TIME["NTP-Style HEAD Date Sync (IST)"]
    APP --> AUTH["Firebase Auth (Permanent UID / Email)"]
    APP --> DB["Cloud Firestore (Strict Security Rules)"]
    DB --> C["cards/ (Public Wall & Private Mail)"]
    DB --> L["cardLikes/ (Atomic Heart Likes)"]
    DB --> D["userDirectory/ (NY27-XXXXX Lookup)"]
    DB --> R["users/ (Private Quota & Public ID)"]
```

---

## 📂 Project Structure

```text
hello-2027/
├── index.html                  # App shell, 0ms 10s intro, poster screens & modals
├── vercel.json                 # Immutable /audio cache + instant CSS/JS revalidation
├── firebase.json               # Firebase Auth, Firestore & Hosting configuration
├── firestore.rules             # Strict ownership, atomic likes & schema allowlists
├── firestore.indexes.json      # Composite indexes for wall & inbox queries
├── FIREBASE_SETUP.md           # Step-by-step Firebase provisioning guide
├── docs/
│   ├── banner.png              # Flat-poster repository header banner
│   └── showcase.png            # Framed live mobile UI showcase strip
├── css/
│   └── styles.css              # Screen-printed poster design system & animations
├── js/
│   ├── app.js                  # App controller, clock sync, CD player & navigation
│   ├── data-service.js         # Firebase Auth + Cloud Firestore batched data layer
│   ├── card-renderer.js        # Folded cover & ruled inside card DOM renderer
│   ├── config.js               # Firebase web config, 15 cover palettes & 4 fonts
│   ├── fx.js                   # Visibility-aware stars, confetti & fireworks engine
│   ├── sfx.js                  # Procedural Web Audio API sound effects
│   ├── stickers.js             # Crisp inline SVG vector sticker pack
│   └── safety.js               # Plain-text sanitization & validation helpers
└── audio/
    ├── As It Was (Instrumental).mp3
    ├── The Weeknd - Blinding Lights (Official Instrumental).mp3
    └── Justice - Flower In A Hurricane (Instrumental).mp3
```

---

## 🛡 Security & Performance

- **Strict Firestore Security Rules ([`firestore.rules`](./firestore.rules)):**
  - Strict field allowlists, immutable creation timestamps (`request.time`), and zero PII stored on cards.
  - Private mail is readable **only** by the sender, the matching `NY27-XXXXX` recipient, or verified admins.
  - Atomic **`cardLikes`** toggle enforced via batched writes (`likeCount ±1`) with exact suffix verification (`isOwnLikeId`) preventing unauthorized reads or spoofed likes.
  - Server-side `cardCount` tracking without arbitrary low sending caps.
- **Speed Optimizations:**
  - **Zero-delay intro:** The 10-second countdown renders directly in initial HTML while Firebase SDKs and clock sync load in parallel behind the scenes.
  - **Lazy audio loading:** `<audio preload="none">` keeps initial page loads light; `/audio/*` uses `Cache-Control: public, max-age=31536000, immutable`.
  - **Instant deploys:** `/css/*` and `/js/*` use `max-age=0, must-revalidate` with explicit version query busting (`?v=...`).
  - **Battery-friendly FX:** Starfield animation loop pauses automatically when the browser tab is hidden and respects `prefers-reduced-motion`.

---

## 🚀 Local Setup

1. **Clone the repository:**
   ```bash
   git clone https://github.com/RXSnippet/hello-2027.git
   cd hello-2027
   ```
2. **Run a static server** (ES Modules require HTTP, not `file://`):
   ```bash
   python -m http.server 8080
   ```
3. **Open in mobile view:** Visit `http://localhost:8080` and toggle DevTools device mode (`390×844`).
4. **Optional — connect your own Firebase project:** See [FIREBASE_SETUP.md](./FIREBASE_SETUP.md).

---

<div align="center">

Made by **Rupam Bhai** (Rupam Sadhukhan)

[![Instagram](https://img.shields.io/badge/Instagram-@rupambhai.ai-FF3D9A?style=for-the-badge&logo=instagram&logoColor=FDF0D2)](https://www.instagram.com/rupambhai.ai/)
[![GitHub](https://img.shields.io/badge/GitHub-RXSnippet-1B1B24?style=for-the-badge&logo=github&logoColor=FDF0D2)](https://github.com/RXSnippet)

</div>
