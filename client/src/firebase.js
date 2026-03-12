import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

const firebaseConfig = {
    apiKey: "AIzaSyDacciKgUQtjTMenlhGNrI28piIUmNr8TU",
    authDomain: "email-355ad.firebaseapp.com",
    projectId: "email-355ad",
    storageBucket: "email-355ad.firebasestorage.app",
    messagingSenderId: "226302234016",
    appId: "1:226302234016:web:5d3282d0c0bb9db87628c5",
    measurementId: "G-4YE6MNKPJY"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

// Essential scope for sending emails
googleProvider.addScope('https://www.googleapis.com/auth/gmail.send');
