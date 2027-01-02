# Hello 2027

A mobile-only New Year celebration and greeting card wall built with pure HTML, CSS, and vanilla JavaScript, powered by Firebase (Auth + Cloud Firestore) and deployed on Vercel.

**Live site:** [https://hello2027-wall.vercel.app/](https://hello2027-wall.vercel.app/)

> Designed exclusively for mobile screens (`360–430px`). On desktop widths, it shows `"Please open on your phone."`

## Features

- **10-Second Intro & Celebration Note:** Every visit opens instantly with a 10-second countdown (with a **Skip →** button) leading to the **Happy New Year 2027** celebration note popup signed **by Rupam Sadhukhan**.
- **Countdown to 2028:** Live server-synced IST countdown clock on the Home screen targeting January 1, 2028 (`00:00 IST`).
- **Spinning CD Music Player:** Loops 3 instrumental tracks via a tactile top-right spinning disc; tapping the disc switches tracks and reveals the adjacent Mute/Unmute button and song name popup.
- **Unique `NY27-XXXXX` IDs & Instant Login:** Fixed permanent Firebase UID and shareable `NY27` ID per email address. Emails are never shown publicly.
- **Public Card Wall (Ranked by Likes):** Flat screen-printed poster design, heart Likes synced atomically in Cloud Firestore, top-left **Home** shortcut, bottom dock navigation (**Card Wall**, **Create**, **Inbox**), and unlimited card sending.
- **Big Red Post Box Inbox, Sent Letters & Drafts:** Animated red post box with shaking/popping letters, 4-stage envelope-to-card reveal, auto-saved **Drafts** wall, **Sent Letters** view below your Unique ID, and a **Save** button to download any note as a PNG image.
- **4-Step Greeting Card Creator:**
  1. Write inside note (max 250 chars), `by Name` (max 30 chars), and choose Public Wall or send privately to a friend's `NY27` ID with a custom dedication.
  2. Choose from 15 cover colours & 4 fonts (`Editorial`, `Modern`, `Rounded`, `Script`).
  3. Place up to 20 vector stickers (drag, scale, rotate, remove).
  4. Preview (Cover ↔ Inside flip) & Confirm and Post.

## Made by

**Rupam Bhai** (Rupam Sadhukhan) — [@rupambhai.ai](https://www.instagram.com/rupambhai.ai/)
