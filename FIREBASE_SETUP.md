# Firebase Setup Guide — Hello 2027

**Hello 2027** runs directly on **Firebase Authentication** and **Cloud Firestore**. Follow these steps to connect your own Firebase project.

## 1. Create a Firebase Project
1. Go to the [Firebase Console](https://console.firebase.google.com/) and click **Add project**.
2. Name your project (e.g., `hello-2027`) and finish creation.

## 2. Enable Authentication Providers
1. Open **Build → Authentication → Sign-in method**.
2. Enable **Email/Password** (used behind the scenes with a deterministic SHA-256 credential so each email keeps a permanent Firebase UID and shareable `NY27-XXXXX` ID across sign-outs).
3. Under **Settings → Authorized domains**, add your production domain (plus `localhost` for local testing).

## 3. Provision Cloud Firestore & Deploy Rules + Indexes
1. Open **Build → Firestore Database → Create database**.
2. Select your region and start in **production mode**.
3. Deploy the included security rules and composite indexes:
   ```bash
   npx firebase-tools login
   npx firebase-tools use --add
   npx firebase-tools deploy --only firestore:rules,firestore:indexes
   ```

## 4. Configure `js/config.js`
1. Open **Project Settings → Your apps → Web (`</>`)** and register your app.
2. Copy your `firebaseConfig` object into `FIREBASE_CONFIG` inside `js/config.js`.

## 5. Grant Admin Access (Optional Moderation)
1. Sign in once with your email so Firebase creates your Auth user **UID**.
2. In **Firestore Database**, create a collection named `admins`.
3. Add a document with **Document ID = your Auth UID** (e.g., `{ enabled: true }`).
4. When you open any card in the Card Wall, the admin **`Hide card` / `Unhide card`** button appears automatically.

## 6. Deployment
- **Vercel (recommended):** Connect the repo; `vercel.json` is preconfigured for immutable `/audio/*` caching and instant CSS/JS revalidation.
- **Firebase Hosting (optional):**
  ```bash
  npx firebase-tools deploy --only hosting
  ```
