import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, SafeAreaView,
  ScrollView, Switch, TouchableOpacity, Alert
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SETTINGS_KEY = 'app_settings';

export default function SettingsScreen() {
  const [smsEnabled,     setSmsEnabled]     = useState(true);
  const [fatigueEnabled, setFatigueEnabled] = useState(true);
  const [helmetEnabled,  setHelmetEnabled]  = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY).then(raw => {
      if (!raw) return;
      try {
        const saved = JSON.parse(raw);
        setSmsEnabled(    saved.smsEnabled     ?? true);
        setFatigueEnabled(saved.fatigueEnabled ?? true);
        setHelmetEnabled( saved.helmetEnabled  ?? true);
      } catch {}
    });
  }, []);

  const persist = (patch) => {
    const next = { smsEnabled, fatigueEnabled, helmetEnabled, ...patch };
    AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(console.warn);
  };

  const handleSms = (val) => { setSmsEnabled(val); persist({ smsEnabled: val }); };
  const handleFatigue = (val) => { setFatigueEnabled(val); persist({ fatigueEnabled: val }); };
  const handleHelmet = (val) => { setHelmetEnabled(val); persist({ helmetEnabled: val }); };

  const resetAllData = () => {
    Alert.alert(
      'Reset All Data',
      'This will delete your saved profile and local event data. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          style: 'destructive',
          onPress: async () => {
            await AsyncStorage.clear();
            setSmsEnabled(true);
            setFatigueEnabled(true);
            setHelmetEnabled(true);
            Alert.alert('Done', 'All local data cleared.');
          },
        },
      ]
    );
  };

  const renderToggle = (label, subtitle, value, onChange) => (
    <View style={styles.toggleRow}>
      <View style={styles.toggleInfo}>
        <Text style={styles.toggleLabel}>{label}</Text>
        <Text style={styles.toggleSub}>{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: '#2a2a2a', true: '#166534' }}
        thumbColor={value ? '#22c55e' : '#555'}
      />
    </View>
  );

  const renderInfo = (label, value) => (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView style={styles.container}>

        <Text style={styles.title}>Settings</Text>

        <Text style={styles.sectionLabel}>Notifications</Text>
        <View style={styles.card}>
          {renderToggle('SMS on Accident',    'Send SMS to emergency contacts',         smsEnabled,     handleSms)}
          <View style={styles.divider} />
          {renderToggle('Fatigue Alerts',     'Notify when drowsiness detected',        fatigueEnabled, handleFatigue)}
          <View style={styles.divider} />
          {renderToggle('Helmet Off Warning', 'Alert when helmet removed while riding', helmetEnabled,  handleHelmet)}
        </View>

        <Text style={styles.sectionLabel}>Detection Thresholds (ESP32)</Text>
        <View style={styles.card}>
          {renderInfo('Impact Threshold', '2.5 g')}
          <View style={styles.divider} />
          {renderInfo('Tilt Threshold',   '55°')}
          <View style={styles.divider} />
          {renderInfo('Confidence Limit', '80%')}
          <View style={styles.divider} />
          {renderInfo('Window Size',      '10 readings')}
          <View style={styles.divider} />
          {renderInfo('Sample Rate',      'Every 200 ms')}
        </View>

        <Text style={styles.sectionLabel}>Project Info</Text>
        <View style={styles.card}>
          {renderInfo('Project',       'Smart Helmet v1.0')}
          <View style={styles.divider} />
          {renderInfo('Controller',    'ESP32 (MicroPython)')}
          <View style={styles.divider} />
          {renderInfo('Communication', 'Bluetooth Low Energy')}
          <View style={styles.divider} />
          {renderInfo('Database',      'Supabase (PostgreSQL)')}
          <View style={styles.divider} />
          {renderInfo('App Framework', 'React Native CLI')}
          <View style={styles.divider} />
          {renderInfo('BLE UUID',      '6E400001-...')}
        </View>

        <TouchableOpacity style={styles.resetBtn} onPress={resetAllData}>
          <Text style={styles.resetText}>Reset All Local Data</Text>
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe         : { flex: 1, backgroundColor: '#0a0a0a' },
  container    : { flex: 1, padding: 16 },
  title        : { color: '#ffffff', fontSize: 26, fontWeight: '700',
                   paddingTop: 12, marginBottom: 20 },
  sectionLabel : { color: '#555', fontSize: 11, fontWeight: '600',
                   letterSpacing: 1, textTransform: 'uppercase',
                   marginBottom: 8, marginTop: 8 },
  card         : { backgroundColor: '#141414', borderRadius: 14,
                   borderWidth: 0.5, borderColor: '#2a2a2a',
                   padding: 14, marginBottom: 12 },
  divider      : { height: 0.5, backgroundColor: '#222', marginVertical: 4 },
  toggleRow    : { flexDirection: 'row', alignItems: 'center',
                   justifyContent: 'space-between', paddingVertical: 6 },
  toggleInfo   : { flex: 1, marginRight: 10 },
  toggleLabel  : { color: '#ffffff', fontSize: 14 },
  toggleSub    : { color: '#555', fontSize: 11, marginTop: 2 },
  infoRow      : { flexDirection: 'row', justifyContent: 'space-between',
                   alignItems: 'center', paddingVertical: 9 },
  infoLabel    : { color: '#999', fontSize: 13 },
  infoValue    : { color: '#ffffff', fontSize: 13, fontWeight: '500' },
  resetBtn     : { backgroundColor: '#1a0808', borderWidth: 0.5,
                   borderColor: '#ef4444', borderRadius: 12,
                   padding: 14, alignItems: 'center', marginBottom: 40 },
  resetText    : { color: '#f87171', fontSize: 14, fontWeight: '600' },
});