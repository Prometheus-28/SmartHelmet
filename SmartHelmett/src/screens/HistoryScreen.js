// ============================================================
// HistoryScreen.js — Event Log from Supabase
//
// Fetches all logged events from the Supabase cloud database
// and displays them in a list with stats at the top.
//
// Pull down to refresh (RefreshControl).
// ============================================================

import React, { useState, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
  SafeAreaView, RefreshControl
} from 'react-native';
import { fetchRecentEvents, fetchStats } from '../services/DatabaseService';

const EVENT_COLOR = {
  SAFE       : '#22c55e',
  POTHOLE    : '#f59e0b',
  HARD_BRAKE : '#f59e0b',
  FALL       : '#ef4444',
  COLLISION  : '#ef4444',
};

export default function HistoryScreen() {

  const [events,     setEvents]     = useState([]);  // list of events from DB
  const [stats,      setStats]      = useState(null); // summary numbers
  const [refreshing, setRefreshing] = useState(false);// pull-to-refresh state

  // Load data when screen opens
  useEffect(() => {
    loadData();
  }, []);

  // Fetch events and stats from Supabase
  const loadData = async () => {
    const [eventsData, statsData] = await Promise.all([
      fetchRecentEvents(), // get 50 most recent events
      fetchStats(),        // get summary counts
    ]);
    setEvents(eventsData);
    setStats(statsData);
  };

  // Pull-to-refresh handler
  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        style={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#555"
          />
        }
      >
        <Text style={styles.title}>Ride History</Text>

        {/* ── STATS GRID ─────────────────────────────────── */}
        {stats && (
          <View style={styles.statsRow}>
            {[
              { label: 'Total',     value: stats.total,     color: '#ffffff' },
              { label: 'Accidents', value: stats.accidents, color: '#f87171' },
              { label: 'Fatigue',   value: stats.fatigue,   color: '#fbbf24' },
              { label: 'Potholes',  value: stats.potholes,  color: '#60a5fa' },
            ].map(item => (
              <View key={item.label} style={styles.statCard}>
                <Text style={[styles.statValue, { color: item.color }]}>
                  {item.value}
                </Text>
                <Text style={styles.statLabel}>{item.label}</Text>
              </View>
            ))}
          </View>
        )}

        {/* ── EVENT LIST ─────────────────────────────────── */}
        <Text style={styles.sectionLabel}>Recent Events</Text>
        <View style={styles.card}>
          {events.length === 0 ? (
            <Text style={styles.emptyText}>
              No events logged yet.{'\n'}Pull down to refresh.
            </Text>
          ) : (
            events.map((event, index) => (
              <View
                key={event.id}
                style={[
                  styles.eventRow,
                  index < events.length - 1 && styles.eventBorder
                ]}
              >
                {/* Colored dot indicator */}
                <View style={[
                  styles.dot,
                  { backgroundColor: EVENT_COLOR[event.event_type] || '#555' }
                ]}/>

                {/* Event details */}
                <View style={styles.eventDetails}>
                  <Text style={styles.eventType}>
                    {event.event_type.replace('_', ' ')}
                  </Text>
                  <Text style={styles.eventMeta}>
                    {/* Format the timestamp nicely */}
                    {new Date(event.created_at).toLocaleString()}
                    {' · '}
                    {Math.round(event.confidence * 100)}% confidence
                    {event.sms_sent  ? ' · SMS ✓' : ''}
                    {event.fatigue   ? ' · Fatigue' : ''}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe         : { flex: 1, backgroundColor: '#0a0a0a' },
  container    : { flex: 1, padding: 16 },
  title        : { color: '#ffffff', fontSize: 26, fontWeight: '700',
                   paddingTop: 12, marginBottom: 20 },

  statsRow     : { flexDirection: 'row', gap: 8, marginBottom: 20 },
  statCard     : { flex: 1, backgroundColor: '#141414', borderRadius: 12,
                   borderWidth: 0.5, borderColor: '#2a2a2a',
                   padding: 12, alignItems: 'center' },
  statValue    : { fontSize: 24, fontWeight: '700' },
  statLabel    : { color: '#555', fontSize: 10, fontWeight: '600',
                   letterSpacing: 1, textTransform: 'uppercase', marginTop: 4 },

  sectionLabel : { color: '#555', fontSize: 11, fontWeight: '600',
                   letterSpacing: 1, textTransform: 'uppercase',
                   marginBottom: 8 },
  card         : { backgroundColor: '#141414', borderRadius: 14,
                   borderWidth: 0.5, borderColor: '#2a2a2a',
                   padding: 14, marginBottom: 10 },

  eventRow     : { flexDirection: 'row', alignItems: 'center',
                   gap: 12, paddingVertical: 10 },
  eventBorder  : { borderBottomWidth: 0.5, borderBottomColor: '#222' },
  dot          : { width: 8, height: 8, borderRadius: 4 },
  eventDetails : { flex: 1 },
  eventType    : { color: '#ffffff', fontSize: 14, fontWeight: '600' },
  eventMeta    : { color: '#555', fontSize: 11, marginTop: 3 },

  emptyText    : { color: '#555', fontSize: 13, lineHeight: 22 },
});
