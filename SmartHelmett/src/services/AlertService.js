import { PermissionsAndroid, Platform, Alert } from 'react-native';
import Geolocation from 'react-native-geolocation-service';

const EMERGENCY_API_URL = 'https://helmet-emergency-backend-production.up.railway.app/send-emergency';

const requestLocationPermission = async () => {
  if (Platform.OS === 'android') {
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: 'Location Permission',
        message: 'Emergency alert ke liye location chahiye',
        buttonPositive: 'Allow',
      },
    );
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  }
  return true;
};

const getLocation = () => {
  return new Promise(resolve => {
    Geolocation.getCurrentPosition(
      pos => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      _err => resolve({ latitude: null, longitude: null }),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 },
    );
  });
};

// ── Indian number ko international format mein convert karo ──
// 9876543210      → +919876543210
// 919876543210    → +919876543210
// +919876543210   → +919876543210 (already correct)
const toInternational = (phone) => {
  const cleaned = phone.replace(/\s|-/g, '').trim();
  if (cleaned.startsWith('+91')) return cleaned;
  if (cleaned.startsWith('91') && cleaned.length === 12) return `+${cleaned}`;
  if (cleaned.length === 10) return `+91${cleaned}`;
  return cleaned; // unknown format — as-is bhejo
};

const sendSMSViaTwilio = async (profile, latitude, longitude) => {
  const mapsLink = latitude
    ? `https://maps.google.com/?q=${latitude},${longitude}`
    : 'Location unavailable';

  const message =
    `🚨 ACCIDENT ALERT 🚨\n` +
    `Rider: ${profile?.name || 'Unknown'}\n` +
    `Blood Group: ${profile?.bloodGroup || 'Unknown'}\n` +
    `Medical Notes: ${profile?.medicalNotes || 'None'}\n` +
    `Live Location: ${mapsLink}`;

  // FIX: numbers ko international format mein convert karo
  const numbers = (profile?.emergencyContacts || [])
    .map(c => c.phone)
    .filter(Boolean)
    .map(toInternational);

  if (numbers.length === 0) {
    console.warn('[Alert] No emergency contacts found — SMS not sent.');
    console.warn('[Alert] Profile received:', JSON.stringify(profile));
    return false;
  }

  console.log('[Alert] Sending SMS to:', numbers);
  console.log('[Alert] Message:', message);

  try {
    const response = await fetch(EMERGENCY_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, numbers }),
    });

    const responseText = await response.text();
    console.log('[Alert] Backend response status:', response.status);
    console.log('[Alert] Backend response body:', responseText);

    if (!response.ok) {
      console.error('[Alert] SMS API error:', response.status, responseText);
      return false;
    }

    console.log('[Alert] SMS sent successfully');
    return true;
  } catch (err) {
    console.error('[Alert] SMS send failed (network error):', err.message);
    return false;
  }
};

export const sendEmergencyAlert = async profile => {
  console.log('[Alert] sendEmergencyAlert called with profile:', JSON.stringify(profile));

  const hasPermission = await requestLocationPermission();
  if (!hasPermission) {
    console.warn('[Alert] Location permission denied');
    return { latitude: null, longitude: null, success: false, userResponded: false };
  }

  const { latitude, longitude } = await getLocation();
  console.log('[Alert] Location:', latitude, longitude);

  return new Promise(resolve => {
    let timerRef = null;
    let resolved = false;

    const finish = async userResponded => {
      if (resolved) return;
      resolved = true;
      if (timerRef) clearTimeout(timerRef);

      if (!userResponded) {
        console.log('[Alert] User did not respond — sending SMS...');
        const success = await sendSMSViaTwilio(profile, latitude, longitude);
        resolve({ latitude, longitude, success, userResponded: false });
      } else {
        console.log('[Alert] User confirmed OK — no SMS sent');
        resolve({ latitude, longitude, success: false, userResponded: true });
      }
    };

    timerRef = setTimeout(() => {
      console.log('[Alert] 20s timeout — auto-sending...');
      finish(false);
    }, 20000);

    Alert.alert(
      '🚨 Accident Detected!',
      'Are You Okay?\nSending Emergency Alert to contacts in 20 seconds.',
      [
        { text: 'I am Okay ✓', style: 'default',     onPress: () => finish(true)  },
        { text: 'Send Help 🆘', style: 'destructive', onPress: () => finish(false) },
      ],
      { cancelable: false },
    );
  });
};
