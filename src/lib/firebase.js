// หน้าที่: ล็อกอินด้วย Google
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup } from "firebase/auth";

// Your web app's Firebase configuration
import { firebaseConfig } from './firebaseConfig';
import i18n from '../i18n';

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();

// ฟังก์ชันสำหรับเรียกหน้าต่างล็อกอิน Google ของจริง
export const signInWithGoogle = async () => {
  try {
    const result = await signInWithPopup(auth, provider);
    const user = result.user;
    
    return {
      data: {
        idToken: await user.getIdToken(),

        id: user.uid,
        username: user.displayName,
        email: user.email,
        avatar_url: user.photoURL

      },
      error: null
    };
  } catch (err) {
    console.error(err);
    const key = err.code === 'auth/popup-blocked' ? 'apiMessages.popupBlocked'
      : err.code === 'auth/popup-closed-by-user' ? 'apiMessages.popupClosed'
        : err.code === 'auth/network-request-failed' ? 'errors.serverUnreachable' : 'apiMessages.googleFailed';
    return { data: null, error: i18n.t(key) };
  }
};
