import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  Alert, TouchableOpacity, SafeAreaView,
} from 'react-native';
import { connectToHelmet, stopBLE, getConnectionStatus } from '../services/BLEService';
import { sendEmergencyAlert } from '../services/AlertService';
import { loadProfile } from '../services/StorageService';
import { logEvent } from '../services/DatabaseService';

const EVENT_COLOR = {
  SAFE: '#22c55e',
  POTHOLE: '#f59e0b',
  HARD_BRAKE: '#f59e0b',
  FALL: '#ef4444',
  COLLISION: '#ef4444',
};

export default function HomeScreen() {
  const [status, setStatus] = useState(null);
  const [connected, setConnected] = useState(false);
  const [history, setHistory] = useState([]);

  const alreadyAlerted = useRef(false);
  const profileRef = useRef(null);
  const accidentBuffer = useRef(0);

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🧪 TESTING ONLY — Ye block baad mein hata dena
  const testSOS = async () => {
    try {
      const response = await fetch(
        'https://helmet-emergency-backend-production.up.railway.app/send-emergency',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message:
              '🚨 TEST ALERT 🚨\nYeh ek test message hai.\nAgar yeh aaya toh server sahi kaam kar raha hai ✅',
            numbers: ['+91XXXXXXXXXX'], // 👈 Apna number yahan daalo
          }),
        },
      );
      const data = await response.json();
      if (data.success) {
        Alert.alert('✅ Test SMS Bheja!', 'SMS successfully send ho gaya.');
      } else {
        Alert.alert('❌ SMS Failed', JSON.stringify(data.results));
      }
    } catch (err) {
      Alert.alert('❌ Error', err.message);
    }
  };
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  useEffect(() => {
    loadProfile().then(p => { profileRef.current = p; });
    const init = async () => {
      await new Promise(r => setTimeout(r, 1000));
      startBLEConnection();
    };
    init();
  }, []);

  const startBLEConnection = async () => {
    if (connected || getConnectionStatus()) {
      return;
    }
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

  const handleIncomingData = async (data) => {
    setStatus(data);
    setConnected(true);

    setHistory(prev =>
      [{
        event: data.event, conf: data.confidence,
        time: new Date().toLocaleTimeString()
      },
      ...prev].slice(0, 6),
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

    const isAccident = data.event === 'FALL' || data.event === 'COLLISION';
    const isConfident = data.confidence >= 0.80;

    if (isAccident && isConfident) {
      accidentBuffer.current += 1;
    } else {
      accidentBuffer.current = 0;
    }

    if (accidentBuffer.current >= 3 && !alreadyAlerted.current) {
      alreadyAlerted.current = true;
      accidentBuffer.current = 0;

      logEvent({
        event_type: data.event,
        confidence: data.confidence,
        fatigue: data.fatigue,
        helmet_worn: data.helmetWorn,
        rider_name: profileRef.current?.name || 'Unknown',
      }).catch(() => { });

      sendEmergencyAlert(profileRef.current).then(result => {
        if (!result.userResponded) {
          console.log('Emergency SMS sent:', result.success);
        } else {
          console.log('User responded OK');
        }
        alreadyAlerted.current = false;
      });
    }
  };

  const handleDisconnect = () => {
    setConnected(false);
    setStatus(null);
  };

  const color = EVENT_COLOR[status?.event] || '#22c55e';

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

        {/* HELMET STATUS */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Helmet Status</Text>
          <View style={styles.helmetRow}>
            <View style={[styles.helmCircle,
            { borderColor: status?.helmetWorn ? '#22c55e' : '#ef4444' }]}>
              <Text style={styles.helmEmoji}>⛑</Text>
            </View>
            <View>
              <Text style={[styles.helmetStatusText,
              { color: status?.helmetWorn ? '#4ade80' : '#f87171' }]}>
                {status?.helmetWorn ? 'WORN' : 'NOT WORN'}
              </Text>
              <Text style={styles.helmetSubText}>
                Ignition: {status?.helmetWorn ? 'Enabled' : 'Locked'}
              </Text>
            </View>
          </View>
        </View>

        {/* RIDING CONTEXT */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Riding Context</Text>
          <View style={styles.eventRow}>
            <View style={[styles.eventBadge,
            { backgroundColor: color + '22' }]}>
              <Text style={[styles.eventText, { color }]}>
                ● {status?.event?.replace('_', ' ') || 'SAFE'}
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
              backgroundColor: color
            }]} />
          </View>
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
          <View style={[styles.card, styles.metricCard]}>
            <Text style={styles.cardLabel}>Ignition</Text>
            <Text style={[styles.metricValue,
            { color: status?.helmetWorn ? '#4ade80' : '#f87171' }]}>
              {status?.helmetWorn ? 'ON ✓' : 'OFF ✗'}
            </Text>
          </View>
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

        {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
            🧪 TESTING ONLY  */}
        <TouchableOpacity
          style={styles.testSOSBtn}
          onPress={testSOS}>
          <Text style={styles.testSOSText}>🆘 Test SOS</Text>
        </TouchableOpacity>
        {/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}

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
    alignItems: 'center', paddingTop: 12, marginBottom: 16
  },
  title: { color: '#fff', fontSize: 26, fontWeight: '700' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  disconnectBtn: {
    backgroundColor: '#2e0f0f', paddingHorizontal: 10,
    paddingVertical: 5, borderRadius: 8,
    borderWidth: 0.5, borderColor: '#ef4444'
  },
  disconnectText: { color: '#f87171', fontSize: 11, fontWeight: '600' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  badgeText: { fontSize: 12, fontWeight: '600' },
  card: {
    backgroundColor: '#141414', borderRadius: 14,
    borderWidth: 0.5, borderColor: '#2a2a2a',
    padding: 16, marginBottom: 10
  },
  cardLabel: {
    color: '#555', fontSize: 11, fontWeight: '600',
    letterSpacing: 1, textTransform: 'uppercase', marginBottom: 10
  },
  helmetRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  helmCircle: {
    width: 60, height: 60, borderRadius: 30,
    borderWidth: 2, alignItems: 'center', justifyContent: 'center'
  },
  helmEmoji: { fontSize: 26 },
  helmetStatusText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  helmetSubText: { color: '#555', fontSize: 12, marginTop: 4 },
  eventRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginBottom: 10
  },
  eventBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  eventText: { fontSize: 13, fontWeight: '600' },
  confPercent: { color: '#777', fontSize: 13 },
  barBackground: {
    backgroundColor: '#222', borderRadius: 4,
    height: 5, overflow: 'hidden'
  },
  barFill: { height: '100%', borderRadius: 4 },
  metricRow: { flexDirection: 'row', gap: 10 },
  metricCard: { flex: 1 },
  metricValue: { fontSize: 20, fontWeight: '700', marginTop: 4 },
  sectionLabel: {
    color: '#555', fontSize: 11, fontWeight: '600',
    letterSpacing: 1, textTransform: 'uppercase', marginVertical: 10
  },
  historyRow: {
    flexDirection: 'row', alignItems: 'center',
    gap: 10, paddingVertical: 9
  },
  historyBorder: { borderBottomWidth: 0.5, borderBottomColor: '#222' },
  historyDot: { width: 7, height: 7, borderRadius: 4 },
  historyEvent: { flex: 1, color: '#fff', fontSize: 13 },
  historyMeta: { color: '#555', fontSize: 11 },
  emptyText: { color: '#555', fontSize: 13 },

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // 🧪 TESTING ONLY 
  testSOSBtn: {
    backgroundColor: '#2e0f0f', borderWidth: 0.5,
    borderColor: '#ef4444', borderRadius: 12,
    padding: 14, alignItems: 'center', marginBottom: 10,
  },
  testSOSText: { color: '#f87171', fontSize: 14, fontWeight: '600' },
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  reconnectBtn: {
    backgroundColor: '#141414', borderWidth: 0.5,
    borderColor: '#3b82f6', borderRadius: 12,
    padding: 14, alignItems: 'center', marginBottom: 20
  },
  reconnectText: { color: '#60a5fa', fontSize: 14, fontWeight: '600' },
});