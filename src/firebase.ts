import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyAcH_wDBPwWwJcJxTZLXv2635xD6b85_GY',
  authDomain: 'fitness-coach-app-3ebf2.firebaseapp.com',
  projectId: 'fitness-coach-app-3ebf2',
  storageBucket: 'fitness-coach-app-3ebf2.firebasestorage.app',
  messagingSenderId: '530908380890',
  appId: '1:530908380890:web:34fc6f31e3ca254146fe3',
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
