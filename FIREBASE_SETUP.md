# Firebase Setup Guide — Hello 2027

Out of the box, **Hello 2027** runs safely in **Demo Mode** (`localStorage` only, zero Firebase needed). Follow these 5 simple steps to enable **real mode** (email-only passwordless login + shared Firestore greeting card wall):

## 1. Create a Firebase Project
1. Go to [Firebase Console](https://console.firebase.google.com/) and click **Add project**.
2. Name it `hello-2027` (Analytics optional) and finish creation.

## 2. Enable Email-Only Sign-In (No Password)
1. Open **Build → Authentication → Sign-in method**.
2. Click **Email/Password**.
3. Turn **ON** both **Email/Password** and **Email link (passwordless sign-in)**, then click **Save**.
4. Under **Settings → Authorized domains**, make sure your hosting domain (and `localhost` for testing) is listed.

## 3. Create Cloud Firestore & Deploy Rules + Indexes
1. Open **Build → Firestore Database → Create database**.
2. Choose a nearby region and start in **production mode**.
3. Deploy the included security rules and indexes from this folder:
   ```bash
   npx firebase-tools login
   npx firebase-tools use --add
   npx firebase-tools deploy --only firestore:rules,firestore:indexes
   ```
   *(Or copy the contents of `firestore.rules` into **Firestore → Rules** and click **Publish**.)*

## 4. Paste Your Web Config into `js/config.js`
1. Open **Project Settings → Your apps → Web (`</>`)** and register your app.
2. Copy the `firebaseConfig` values into `FIREBASE_CONFIG` inside `js/config.js`.
3. Once the `YOUR_...` placeholders are replaced, the app automatically switches from Demo Mode to **Real Firebase Mode** (while `?demo=1` or the **Demo** button always lets you test locally without writing to Firestore).

## 5. Make Yourself an Admin (to Hide Reported Cards)
1. Sign in once with your email so Firebase creates your Auth user **UID** (copy it from **Authentication → Users**).
2. In **Firestore Database**, create a collection named `admins`.
3. Add a document whose **Document ID** is your Auth **UID** (e.g., field `enabled: true`).
4. Now when you open any card in the Post Box, the **`Hide card` / `Unhide card`** admin button appears automatically!

## 6. Optional: Host on Firebase Hosting
```bash
npx firebase-tools deploy --only hosting
```
