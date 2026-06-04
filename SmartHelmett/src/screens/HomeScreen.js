import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  Alert, TouchableOpacity, SafeAreaView, Vibration,
} from 'react-native';
import Sound from 'react-native-sound';
import { connectToHelmet, stopBLE, getConnectionStatus, sendIgnitionCommand } from '../services/BLEService';
import { sendEmergencyAlert } from '../services/AlertService';
import { loadProfile } from '../services/StorageService';
import { logEvent } from '../services/DatabaseService';

// Configure Sound to play in silent mode (iOS)
Sound.setCategory('Alarm');

const EVENT_COLOR = {
  SAFE: '#22c55e',
  POTHOLE: '#f59e0b',
  HARD_BRAKE: '#f59e0b',
  FALL: '#ef4444',
  COLLISION: '#ef4444',
};

// Vibration pattern: short-long-short-long bursts
const ACCIDENT_VIBRATION_PATTERN = [
  0,    // wait
  400,  // vibrate
  200,  // pause
  400,  // vibrate
  200,  // pause
  800,  // long vibrate
  200,  // pause
  800,  // long vibrate
];

// How many confirmed accident detections before helmet is marked "COLLIDED"
const COLLISION_LOCK_THRESHOLD = 1;

export default function HomeScreen() {
  const [status, setStatus]               = useState(null);
  const [connected, setConnected]         = useState(false);
  const [history, setHistory]             = useState([]);
  const [helmetCollided, setHelmetCollided] = useState(false); // true = locked after 5 collisions
  const [ignitionEnabled, setIgnitionEnabled] = useState(true); // false = ignition locked off
  const [collisionCount, setCollisionCount]   = useState(0);   // running total for UI display

  const alreadyAlerted   = useRef(false);
  const profileRef       = useRef(null);
  const accidentBuffer   = useRef(0);   // consecutive high-confidence frames
  const collisionCounter = useRef(0);   // cumulative confirmed accidents
  const alertSoundRef    = useRef(null);

  // ── Sound setup ──────────────────────────────────────────────
  useEffect(() => {
    const sound = new Sound('alert.mp3', Sound.MAIN_BUNDLE, (error) => {
      if (error) {
        console.warn('[Sound] Failed to load alert.mp3:', error.message);
        return;
      }
      sound.setNumberOfLoops(4); // play 5 times total
      alertSoundRef.current = sound;
    });

    return () => {
      alertSoundRef.current?.release();
    };
  }, []);

  // ── Profile + BLE init ───────────────────────────────────────
  useEffect(() => {
    loadProfile().then(p => { profileRef.current = p; });
    const init = async () => {
      await new Promise(r => setTimeout(r, 1000));
      startBLEConnection();
    };
    init();
  }, []);

  // ── Trigger phone vibration + alert sound ────────────────────
  const triggerAccidentFeedback = () => {
    Vibration.vibrate(ACCIDENT_VIBRATION_PATTERN);
    alertSoundRef.current?.stop(() => {
      alertSoundRef.current?.play((success) => {
        if (!success) console.warn('[Sound] Playback failed');
      });
    });
  };

  // ── Ignition toggle (sent to helmet via BLE) ─────────────────
  const toggleIgnition = async () => {
    if (helmetCollided && !ignitionEnabled) {
      // Re-enable ignition manually — also resets collided state
      try {
        await sendIgnitionCommand(true);
        setIgnitionEnabled(true);
        setHelmetCollided(false);
        collisionCounter.current = 0;
        setCollisionCount(0);
        alreadyAlerted.current = false;
      } catch (e) {
        Alert.alert('Error', 'Could not send ignition command to helmet.');
      }
    } else if (ignitionEnabled) {
      try {
        await sendIgnitionCommand(false);
        setIgnitionEnabled(false);
      } catch (e) {
        Alert.alert('Error', 'Could not send ignition command to helmet.');
      }
    }
  };

  const startBLEConnection = async () => {
    if (connected || getConnectionStatus()) return;
    try {
      await connectToHelmet(handleIncomingData, handleDisconnect);
      setConnected(true);
    } catch (error) {
      setConnected(false);
    }
  };

  const disconnectHelmet = async () => {
    await stopBLE();
    setConnected(false);
    setStatus(null);
    accidentBuffer.current = 0;
    alreadyAlerted.current = false;
  };

  // ── Core data handler ────────────────────────────────────────
  const handleIncomingData = async (data) => {
    setStatus(data);
    setConnected(true);

    setHistory(prev =>
      [{
        event: data.event,
        conf: data.confidence,
        time: new Date().toLocaleTimeString(),
      }, ...prev].slice(0, 6),
    );

    if (data.event !== 'SAFE') {
      logEvent({
        event_type: data.event,
        confidence: data.confidence,
        fatigue: data.fatigue,
        helmet_worn: data.helmetWorn,
        rider_name: profileRef.current?.name || 'Unknown',
      }).catch(() => { });
    }

    const isAccident  = data.event === 'FALL' || data.event === 'COLLISION';
    const isConfident = data.confidence >= 0.80;

    if (isAccident && isConfident) {
      accidentBuffer.current += 1;
    } else {
      accidentBuffer.current = 0;
    }

    // ── 3 consecutive frames → trigger vibration + SMS alert ──
    if (accidentBuffer.current >= 3 && !alreadyAlerted.current) {
      alreadyAlerted.current   = true;
      accidentBuffer.current   = 0;

      // Vibrate + sound immediately
      triggerAccidentFeedback();

      // Increment cumulative collision counter
      collisionCounter.current += 1;
      setCollisionCount(collisionCounter.current);

      logEvent({
        event_type: data.event,
        confidence: data.confidence,
        fatigue: data.fatigue,
        helmet_worn: data.helmetWorn,
        rider_name: profileRef.current?.name || 'Unknown',
      }).catch(() => { });

      // ── 5 cumulative collisions → lock ignition + mark COLLIDED ──
      if (collisionCounter.current >= COLLISION_LOCK_THRESHOLD && !helmetCollided) {
        setHelmetCollided(true);
        setIgnitionEnabled(false);

        // Turn off ignition on helmet
        sendIgnitionCommand(false).catch(() => {
          console.warn('[Ignition] Failed to send OFF command');
        });

        // Send emergency alert immediately (no user prompt bypass needed —
        sendEmergencyAlert(profileRef.current).then(result => {
          if (!result.userResponded) {
            console.log('Emergency SMS sent (collision lock):', result.success);
          } else {
            console.log('User responded OK after collision lock');
            // User is OK — restore ignition
            sendIgnitionCommand(true).catch(() => { });
            setIgnitionEnabled(true);
            setHelmetCollided(false);
            collisionCounter.current = 0;
            setCollisionCount(0);
          }
          alreadyAlerted.current = false;
        });

      } else {
        // Normal alert flow (< 5 collisions)
        sendEmergencyAlert(profileRef.current).then(result => {
          if (!result.userResponded) {
            console.log('Emergency SMS sent:', result.success);
          } else {
            console.log('User responded OK');
          }
          alreadyAlerted.current = false;
        });
      }
    }
  };

  const handleDisconnect = () => {
    setConnected(false);
    setStatus(null);
  };

  // When helmet is COLLIDED, always show red regardless of sensor event
  const effectiveEvent = helmetCollided ? 'COLLISION' : (status?.event || 'SAFE');
  const color = EVENT_COLOR[effectiveEvent] || '#f90404';

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView style={styles.container}>

        {/* HEADER */}
        <View style={styles.header}>
          <Text style={styles.title}>Dashboard</Text>
          <View style={styles.headerRight}>
            {connected && (
              <TouchableOpacity
                style={styles.disconnectBtn}
                onPress={disconnectHelmet}>
                <Text style={styles.disconnectText}>Disconnect</Text>
              </TouchableOpacity>
            )}
            <View style={[styles.badge,
              { backgroundColor: connected ? '#0f2e1a' : '#2e0f0f' }]}>
              <Text style={[styles.badgeText,
                { color: connected ? '#4ade80' : '#f87171' }]}>
                {connected ? '● Connected' : '○ Searching...'}
              </Text>
            </View>
          </View>
        </View>

        {/* COLLISION LOCK BANNER */}
        {helmetCollided && (
          <View style={styles.collisionBanner}>
            <Text style={styles.collisionBannerTitle}>
              ⚠️ Helmet Collision Lock Active
            </Text>
            <Text style={styles.collisionBannerSub}>
              {COLLISION_LOCK_THRESHOLD}+ collisions detected. Ignition disabled for safety.
            </Text>
          </View>
        )}

        {/* HELMET STATUS */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Helmet Status</Text>
          <View style={styles.helmetRow}>
            <View style={[styles.helmCircle,
              { borderColor: helmetCollided ? '#ef4444' : (status?.helmetWorn ? '#22c55e' : '#ef4444') }]}>
              <Text style={styles.helmEmoji}>{helmetCollided ? '💥' : '⛑'}</Text>
            </View>
            <View>
              <Text style={[styles.helmetStatusText,
                { color: helmetCollided ? '#ef4444' : (status?.helmetWorn ? '#4ade80' : '#f87171') }]}>
                {helmetCollided ? 'COLLIDED' : (status?.helmetWorn ? 'WORN' : 'NOT WORN')}
              </Text>
              <Text style={styles.helmetSubText}>
                {helmetCollided
                  ? `Collisions: ${collisionCount} / ${COLLISION_LOCK_THRESHOLD}`
                  : `Ignition: ${status?.helmetWorn ? 'Enabled' : 'Locked'}`
                }
              </Text>
            </View>
          </View>
        </View>

        {/* RIDING CONTEXT */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Riding Context</Text>
          <View style={styles.eventRow}>
            <View style={[styles.eventBadge, { backgroundColor: color + '22' }]}>
              <Text style={[styles.eventText, { color }]}>
                ● {helmetCollided ? 'COLLIDED' : (status?.event?.replace('_', ' ') || 'SAFE')}
              </Text>
            </View>
            <Text style={styles.confPercent}>
              {status ? Math.round(status.confidence * 100) + '%' : '--'}
            </Text>
          </View>
          <View style={styles.barBackground}>
            <View style={[styles.barFill,
              {
                width: `${(status?.confidence || 0) * 100}%`,
                backgroundColor: color,
              }]} />
          </View>
          {collisionCount > 0 && (
            <Text style={styles.collisionCounterText}>
              Collision events: {collisionCount} / {COLLISION_LOCK_THRESHOLD}
            </Text>
          )}
        </View>

        {/* METRICS */}
        <View style={styles.metricRow}>
          <View style={[styles.card, styles.metricCard]}>
            <Text style={styles.cardLabel}>Fatigue</Text>
            <Text style={[styles.metricValue,
              { color: status?.fatigue ? '#f87171' : '#4ade80' }]}>
              {status?.fatigue ? 'HIGH ⚠️' : 'LOW ✓'}
            </Text>
          </View>

          {/* IGNITION — now a tappable toggle */}
          <TouchableOpacity
            style={[styles.card, styles.metricCard]}
            onPress={toggleIgnition}
            activeOpacity={0.75}>
            <Text style={styles.cardLabel}>Ignition</Text>
            <Text style={[styles.metricValue,
              { color: ignitionEnabled ? '#4ade80' : '#f87171' }]}>
              {ignitionEnabled ? 'ON ✓' : 'OFF ✗'}
            </Text>
            {helmetCollided && !ignitionEnabled && (
              <Text style={styles.tapToUnlock}>Tap to unlock</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* HISTORY */}
        <Text style={styles.sectionLabel}>Recent Events</Text>
        <View style={styles.card}>
          {history.length === 0 ? (
            <Text style={styles.emptyText}>Waiting for helmet data...</Text>
          ) : (
            history.map((item, index) => (
              <View key={index} style={[styles.historyRow,
                index < history.length - 1 && styles.historyBorder]}>
                <View style={[styles.historyDot,
                  { backgroundColor: EVENT_COLOR[item.event] || '#555' }]} />
                <Text style={styles.historyEvent}>
                  {item.event.replace('_', ' ')}
                </Text>
                <Text style={styles.historyMeta}>
                  {item.time} · {Math.round(item.conf * 100)}%
                </Text>
              </View>
            ))
          )}
        </View>

        {/* RECONNECT */}
        {!connected && (
          <TouchableOpacity style={styles.reconnectBtn}
            onPress={startBLEConnection}>
            <Text style={styles.reconnectText}>Reconnect to Helmet</Text>
          </TouchableOpacity>
        )}

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0a0a0a' },
  container: { flex: 1, padding: 16 },
  header: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', paddingTop: 12, marginBottom: 16,
  },
  title: { color: '#fff', fontSize: 26, fontWeight: '700' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  disconnectBtn: {
    backgroundColor: '#2e0f0f', paddingHorizontal: 10,
    paddingVertical: 5, borderRadius: 8,
    borderWidth: 0.5, borderColor: '#ef4444',
  },
  disconnectText: { color: '#f87171', fontSize: 11, fontWeight: '600' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  badgeText: { fontSize: 12, fontWeight: '600' },

  // Collision lock banner
  collisionBanner: {
    backgroundColor: '#2e0f0f', borderRadius: 12,
    borderWidth: 1, borderColor: '#ef4444',
    padding: 14, marginBottom: 10,
  },
  collisionBannerTitle: {
    color: '#f87171', fontSize: 14, fontWeight: '700', marginBottom: 4,
  },
  collisionBannerSub: { color: '#f87171', fontSize: 12, opacity: 0.8 },

  card: {
    backgroundColor: '#141414', borderRadius: 14,
    borderWidth: 0.5, borderColor: '#2a2a2a',
    padding: 16, marginBottom: 10,
  },
  cardLabel: {
    color: '#555', fontSize: 11, fontWeight: '600',
    letterSpacing: 1, textTransform: 'uppercase', marginBottom: 10,
  },
  helmetRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  helmCircle: {
    width: 60, height: 60, borderRadius: 30,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center',
  },
  helmEmoji: { fontSize: 26 },
  helmetStatusText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  helmetSubText: { color: '#555', fontSize: 12, marginTop: 4 },
  eventRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 10,
  },
  eventBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  eventText: { fontSize: 13, fontWeight: '600' },
  confPercent: { color: '#777', fontSize: 13 },
  barBackground: {
    backgroundColor: '#222', borderRadius: 4,
    height: 5, overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: 4 },
  collisionCounterText: {
    color: '#f87171', fontSize: 11, marginTop: 8, fontWeight: '500',
  },
  metricRow: { flexDirection: 'row', gap: 10 },
  metricCard: { flex: 1 },
  metricValue: { fontSize: 20, fontWeight: '700', marginTop: 4 },
  tapToUnlock: {
    color: '#60a5fa', fontSize: 10, marginTop: 6,
    fontWeight: '600', letterSpacing: 0.5,
  },
  sectionLabel: {
    color: '#555', fontSize: 11, fontWeight: '600',
    letterSpacing: 1, textTransform: 'uppercase', marginVertical: 10,
  },
  historyRow: {
    flexDirection: 'row', alignItems: 'center',
    gap: 10, paddingVertical: 9,
  },
  historyBorder: { borderBottomWidth: 0.5, borderBottomColor: '#222' },
  historyDot: { width: 7, height: 7, borderRadius: 4 },
  historyEvent: { flex: 1, color: '#fff', fontSize: 13 },
  historyMeta: { color: '#555', fontSize: 11 },
  emptyText: { color: '#555', fontSize: 13 },
  reconnectBtn: {
    backgroundColor: '#141414', borderWidth: 0.5,
    borderColor: '#3b82f6', borderRadius: 12,
    padding: 14, alignItems: 'center', marginBottom: 20,
  },
  reconnectText: { color: '#60a5fa', fontSize: 14, fontWeight: '600' },
});