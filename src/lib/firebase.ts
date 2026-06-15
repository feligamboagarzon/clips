import { initializeApp, getApps } from "firebase/app";
import { getAuth, GoogleAuthProvider, setPersistence, browserLocalPersistence } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyD6j6DrhIQZ1SxvWNZNDwfiwsxTgbjHyx4",
  authDomain: "clipload-app-1234.firebaseapp.com",
  projectId: "clipload-app-1234",
  storageBucket: "clipload-app-1234.firebasestorage.app",
  messagingSenderId: "73326439355",
  appId: "1:73326439355:web:fa25f938d1be36b878729e"
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);
const googleProvider = new GoogleAuthProvider();

// Keep the session persisted across browser restarts (stored in IndexedDB),
// so the user stays logged in once they sign in.
if (typeof window !== "undefined") {
  setPersistence(auth, browserLocalPersistence).catch((error) => {
    console.error("Error setting auth persistence:", error);
  });
}

// Base URL for the Cloud Functions backend (YouTube OAuth + uploads).
export const FUNCTIONS_BASE_URL = "https://us-central1-clipload-app-1234.cloudfunctions.net";

// Cloud Run "clip-splitter" service that auto-splits compilations into clips.
// TODO: set this to the deployed service URL after `gcloud run deploy`
// (e.g. https://clip-splitter-xxxxxxxxxx-uc.a.run.app). See services/splitter/README.md.
export const SPLITTER_URL = "";

export { app, auth, db, storage, googleProvider };
