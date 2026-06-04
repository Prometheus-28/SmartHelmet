// ============================================================
// ProfileScreen.js — Rider Medical Profile
//
// Rider fills in their personal + medical info here.
// This data is saved locally on the phone using AsyncStorage.
// It is used when sending emergency SMS (name, blood group, etc.)
//
// Profile structure:
// {
//   name              : 'Arjun Sharma',
//   bloodGroup        : 'B+',
//   medicalNotes      : 'Allergic to penicillin',
//   emergencyContacts : [
//     { name: 'Mom', phone: '9876543210' },
//     { name: 'Dad', phone: '9123456789' },
//   ]
// }
// ============================================================

import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  ScrollView, StyleSheet, SafeAreaView, Alert
} from 'react-native';
import { saveProfile, loadProfile } from '../services/StorageService';
import auth from '@react-native-firebase/auth';


// Default empty profile structure
const EMPTY_PROFILE = {
  name: '',
  bloodGroup: '',
  medicalNotes: '',
  emergencyContacts: [{ name: '', phone: '' }],
};

export default function ProfileScreen() {

  // profile holds all the form data
  const [profile, setProfile] = useState(EMPTY_PROFILE);

  // Load saved profile when screen opens
  useEffect(() => {
    loadProfile().then(savedProfile => {
      if (savedProfile) {
        setProfile(savedProfile); // fill form with saved data
      }
    });
  }, []);

  // ── UPDATE a single field in profile ─────────────────────
  // e.g. updateField('name', 'Arjun') → profile.name = 'Arjun'
  const updateField = (field, value) => {
    setProfile(prev => ({ ...prev, [field]: value }));
  };

  // ── UPDATE a contact field ───────────────────────────────
  // index = which contact (0, 1, 2...)
  // field = 'name' or 'phone'
  const updateContact = (index, field, value) => {
    const contacts = [...profile.emergencyContacts]; // copy array
    contacts[index] = { ...contacts[index], [field]: value };
    setProfile(prev => ({ ...prev, emergencyContacts: contacts }));
  };

  // ── ADD a new empty contact ──────────────────────────────
  const addContact = () => {
    setProfile(prev => ({
      ...prev,
      emergencyContacts: [...prev.emergencyContacts, { name: '', phone: '' }]
    }));
  };

  // ── REMOVE a contact by index ────────────────────────────
  const removeContact = (index) => {
    setProfile(prev => ({
      ...prev,
      emergencyContacts: prev.emergencyContacts.filter((_, i) => i !== index)
    }));
  };

  const toInternationalFormat = (phone) => {
    if (!phone) return '';
    let cleaned = phone.replace(/[\s\-\(\)]/g, '');
    if (cleaned.startsWith('+91')) return cleaned;
    if (cleaned.startsWith('0')) {
      return '+91' + cleaned.slice(1);
    }
    if (cleaned.startsWith('91') && cleaned.length === 12) {
      return '+' + cleaned;
    }
    if (cleaned.length === 10) {
      return '+91' + cleaned;
    }
    return cleaned;
  };

  // ── SAVE profile to phone storage ───────────────────────
  const isValidIndianNumber = (phone) => {
    const cleaned = phone.replace(/\s|-/g, ''); //to remove spaces and dashes
    return /^(\+91|91)?[6-9]\d{9}$/.test(cleaned); // Indian mobile format
  };

  const handleSave = async () => {
    if (!profile.name.trim()) {
      Alert.alert('Missing Info', 'Please enter your name.');
      return;
    }

    // ✅ Har contact ka number check karo
    for (let i = 0; i < profile.emergencyContacts.length; i++) {
      const contact = profile.emergencyContacts[i];
      if (contact.phone && !isValidIndianNumber(contact.phone)) {
        Alert.alert('Invalid Number', `Contact ${i + 1} is not a valid Indian number.`);
        return;
      }
    }

    await saveProfile(profile);
    Alert.alert('Saved ✓', 'Profile saved successfully.');
  };

  // ── RENDER ───────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        style={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.title}>Rider Profile</Text>

        {/* ── AVATAR ─────────────────────────────────────── */}
        <View style={styles.avatarRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarLetter}>
              {profile.name ? profile.name[0].toUpperCase() : '?'}
            </Text>
          </View>
          <View>
            <Text style={styles.avatarName}>
              {profile.name || 'No name set'}
            </Text>
            <Text style={styles.avatarSub}>
              {profile.bloodGroup
                ? `Blood Group: ${profile.bloodGroup}`
                : 'Fill in your details below'}
            </Text>
          </View>
        </View>

        {/* ── PERSONAL INFO SECTION ──────────────────────── */}
        <Text style={styles.sectionLabel}>Personal Info</Text>
        <View style={styles.card}>

          <Text style={styles.inputLabel}>Full Name</Text>
          <TextInput
            style={styles.input}
            value={profile.name}
            onChangeText={val => updateField('name', val)}
            placeholder="e.g. Arjun Sharma"
            placeholderTextColor="#444"
          />

          <Text style={styles.inputLabel}>Blood Group</Text>
          <TextInput
            style={styles.input}
            value={profile.bloodGroup}
            onChangeText={val => updateField('bloodGroup', val)}
            placeholder="e.g. B+"
            placeholderTextColor="#444"
          />

          <Text style={styles.inputLabel}>Medical Notes</Text>
          <TextInput
            style={[styles.input, styles.multiline]}
            value={profile.medicalNotes}
            onChangeText={val => updateField('medicalNotes', val)}
            placeholder="Allergies, conditions, medications..."
            placeholderTextColor="#444"
            multiline
            numberOfLines={3}
          />
        </View>

        {/* ── EMERGENCY CONTACTS ─────────────────────────── */}
        <Text style={styles.sectionLabel}>Emergency Contacts</Text>

        {profile.emergencyContacts.map((contact, index) => (
          <View key={index} style={styles.card}>
            <View style={styles.contactHeader}>
              <Text style={styles.inputLabel}>Contact {index + 1}</Text>
              {/* Show remove button only for contacts after the first */}
              {index > 0 && (
                <TouchableOpacity onPress={() => removeContact(index)}>
                  <Text style={styles.removeBtn}>Remove</Text>
                </TouchableOpacity>
              )}
            </View>

            <TextInput
              style={styles.input}
              value={contact.name}
              onChangeText={val => updateContact(index, 'name', val)}
              placeholder="Contact name"
              placeholderTextColor="#444"
            />

            <TextInput
              style={styles.input}
              value={contact.phone}
              onChangeText={val =>
                updateContact(index, 'phone', toInternationalFormat(val))
              }
              placeholder="Phone number"
              placeholderTextColor="#444"
              keyboardType="phone-pad"
            />
            {contact.phone ? (
              <Text style={styles.convertedNumber}>
                Will send to: {toInternationalFormat(contact.phone)}
              </Text>
            ) : null}
          </View>
        ))}

        {/* Add contact button */}
        <TouchableOpacity style={styles.addBtn} onPress={addContact}>
          <Text style={styles.addBtnText}>+ Add Another Contact</Text>
        </TouchableOpacity>

        {/* Save button */}
        <TouchableOpacity style={styles.saveBtn} onPress={handleSave}>
          <Text style={styles.saveBtnText}>Save Profile</Text>
        </TouchableOpacity>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutBtn} onPress={() => auth().signOut()}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView >
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#0a0a0a' },
  container: { flex: 1, padding: 16 },
  title: {
    color: '#ffffff', fontSize: 26, fontWeight: '700',
    paddingTop: 12, marginBottom: 20
  },

  avatarRow: {
    flexDirection: 'row', alignItems: 'center',
    gap: 14, marginBottom: 24
  },
  avatar: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: '#1a0830', borderWidth: 1,
    borderColor: '#7c3aed', alignItems: 'center',
    justifyContent: 'center'
  },
  avatarLetter: { color: '#a78bfa', fontSize: 22, fontWeight: '700' },
  avatarName: { color: '#ffffff', fontSize: 16, fontWeight: '600' },
  avatarSub: { color: '#555', fontSize: 12, marginTop: 3 },

  sectionLabel: {
    color: '#555', fontSize: 11, fontWeight: '600',
    letterSpacing: 1, textTransform: 'uppercase',
    marginBottom: 8, marginTop: 8
  },
  card: {
    backgroundColor: '#141414', borderRadius: 14,
    borderWidth: 0.5, borderColor: '#2a2a2a',
    padding: 14, marginBottom: 10
  },
  inputLabel: {
    color: '#555', fontSize: 11, fontWeight: '600',
    letterSpacing: 1, textTransform: 'uppercase',
    marginBottom: 6, marginTop: 10
  },
  input: {
    backgroundColor: '#1e1e1e', color: '#ffffff',
    borderRadius: 10, padding: 11, fontSize: 14,
    borderWidth: 0.5, borderColor: '#333'
  },
  multiline: { height: 80, textAlignVertical: 'top' },

  convertedNumber: {
    color: '#60a5fa',
    fontSize: 12,
    marginTop: 6,
  },

  contactHeader: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center'
  },
  removeBtn: { color: '#f87171', fontSize: 12 },

  addBtn: {
    borderWidth: 0.5, borderColor: '#1d4ed8',
    borderRadius: 12, padding: 12,
    alignItems: 'center', marginBottom: 10
  },
  addBtnText: { color: '#60a5fa', fontSize: 14 },

  saveBtn: {
    backgroundColor: '#ffffff', borderRadius: 12,
    padding: 14, alignItems: 'center', marginBottom: 40
  },
  saveBtnText: { color: '#0a0a0a', fontSize: 15, fontWeight: '700' },

  logoutBtn: {
    backgroundColor: '#1a0808',
    borderWidth: 0.5,
    borderColor: '#ef4444',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    marginBottom: 40,
    marginTop: 8,
  },
  logoutText: {
    color: '#f87171',
    fontSize: 14,
    fontWeight: '600',
  },
});
