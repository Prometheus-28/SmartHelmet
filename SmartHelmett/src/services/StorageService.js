import AsyncStorage from '@react-native-async-storage/async-storage';
import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';

const PROFILE_KEY = 'rider_profile';

// ── LOCAL save ───────────────────────────────────────────────
const saveLocal = async (profile) => {
  await AsyncStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
};

// ── CLOUD save (Firestore) ───────────────────────────────────
const saveCloud = async (profile) => {
  try {
    const user = auth().currentUser;
    if (!user) return;
    await firestore()
      .collection('users')
      .doc(user.uid)
      .set(profile, {merge: true});
    console.log('Profile saved to Firestore');
  } catch (err) {
    console.log('Firestore save error:', err.message);
  }
};

// ── SAVE — both local + cloud ────────────────────────────────
export const saveProfile = async (profile) => {
  try {
    await saveLocal(profile);
    await saveCloud(profile);
  } catch (err) {
    console.log('saveProfile error:', err.message);
  }
};

// ── LOAD — cloud first, fallback to local ────────────────────
export const loadProfile = async () => {
  try {
    // Cloud se pehle lo
    const user = auth().currentUser;
    if (user) {
      const doc = await firestore()
        .collection('users')
        .doc(user.uid)
        .get();
      if (doc.exists) {
        const data = doc.data();
        // Local mein bhi save karo for offline
        await saveLocal(data);
        return data;
      }
    }
    // Fallback: local
    const local = await AsyncStorage.getItem(PROFILE_KEY);
    return local ? JSON.parse(local) : null;
  } catch (err) {
    console.log('loadProfile error:', err.message);
    // Fallback to local
    try {
      const local = await AsyncStorage.getItem(PROFILE_KEY);
      return local ? JSON.parse(local) : null;
    } catch {
      return null;
    }
  }
};