import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

const firebaseConfig = {
    apiKey: "AIzaSyDacciKgUQtjTMenlhGNrI28piIUmNr8TU",
    authDomain: "email-355ad.firebaseapp.com",
    projectId: "email-355ad",
    storageBucket: "email-355ad.firebasestorage.app",
    messagingSenderId: "226302234016",
    appId: "1:226302234016:web:70dd2059c43008cb7628c5",
    measurementId: "G-2NXPFG41DV"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Sign-in is identity only. Gmail access is granted separately (server-side OAuth),
// so the server gets a refresh token and the browser never holds a Gmail token.
