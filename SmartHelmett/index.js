import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppRegistry, LogBox} from 'react-native';
import App from './App';
import {name as appName} from './app.json';

LogBox.ignoreAllLogs();

AppRegistry.registerComponent(appName, () => App);

const SUPABASE_URL  = 'https://blfbxsizcosvxsfmoedr.supabase.co';
const SUPABASE_ANON = 'sb_publishable_X05sndTm8FiSwB-7VKxPoQ_wX7AyfpA';

let supabaseClient = null;

const getClient = async () => {
  if (supabaseClient) return supabaseClient;
  const {createClient} = await import('@supabase/supabase-js');
  supabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON, {
    auth: {storage: AsyncStorage},
    realtime: {enabled: false}, 
  });
  return supabaseClient;
};

export const logEvent = async (eventData) => {
  if (eventData.event_type === 'SAFE') return;
  try {
    const client = await getClient();
    const {error} = await client.from('events').insert([{
      event_type  : eventData.event_type,
      confidence  : eventData.confidence,
      fatigue     : eventData.fatigue,
      helmet_worn : eventData.helmet_worn,
      latitude    : eventData.latitude  || null,
      longitude   : eventData.longitude || null,
      sms_sent    : eventData.sms_sent  || false,
      rider_name  : eventData.rider_name || 'Unknown',
    }]);
    if (error) console.log('DB error:', error.message);
  } catch (err) {
    console.log('DB error:', err);
  }
};

export const fetchRecentEvents = async () => {
  try {
    const client = await getClient();
    const {data, error} = await client
      .from('events')
      .select('*')
      .order('created_at', {ascending: false})
      .limit(50);
    if (error) return [];
    return data;
  } catch (err) {
    return [];
  }
};

export const fetchStats = async () => {
  try {
    const client = await getClient();
    const {data, error} = await client
      .from('events')
      .select('event_type, fatigue');
    if (error) return {total: 0, accidents: 0, fatigue: 0, potholes: 0};
    return {
      total     : data.length,
      accidents : data.filter(e => e.event_type === 'FALL' || e.event_type === 'COLLISION').length,
      fatigue   : data.filter(e => e.fatigue === true).length,
      potholes  : data.filter(e => e.event_type === 'POTHOLE').length,
    };
  } catch (err) {
    return {total: 0, accidents: 0, fatigue: 0, potholes: 0};
  }
};