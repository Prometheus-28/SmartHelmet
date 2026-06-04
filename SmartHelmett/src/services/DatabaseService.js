import AsyncStorage from '@react-native-async-storage/async-storage';
import {createClient} from '@supabase/supabase-js';

const SUPABASE_URL  = 'https://blfbxsizcosvxsfmoedr.supabase.co';
const SUPABASE_ANON = 'sb_publishable_X05sndTm8FiSwB-7VKxPoQ_wX7AyfpA';

// URL polyfill — Supabase ko chahiye
if (typeof global.URL === 'undefined') {
  global.URL = class URL {
    constructor(url) {
      this._url     = url;
      this.href     = url;
      const parts   = url.split('://');
      this._proto   = parts[0];
      const rest    = (parts[1] || '').split('/');
      this.host     = rest[0];
      this.pathname = '/' + rest.slice(1).join('/');
    }
    get protocol() { return this._proto + ':'; }
    toString()     { return this._url; }
  };
}

let _client = null;

const getSupabase = () => {
  if (_client) return _client;
  _client = createClient(SUPABASE_URL, SUPABASE_ANON, {
    auth    : {storage: AsyncStorage, autoRefreshToken: false, persistSession: false},
    realtime: {enabled: false},
  });
  return _client;
};

export const logEvent = async (eventData) => {
  if (eventData.event_type === 'SAFE') return;
  try {
    const {error} = await getSupabase().from('events').insert([{
      event_type  : eventData.event_type,
      confidence  : eventData.confidence,
      fatigue     : eventData.fatigue     || false,
      helmet_worn : eventData.helmet_worn || false,
      latitude    : eventData.latitude    || null,
      longitude   : eventData.longitude   || null,
      sms_sent    : eventData.sms_sent    || false,
      rider_name  : eventData.rider_name  || 'Unknown',
    }]);
    if (error) console.log('DB error:', error.message);
    else       console.log('Logged:', eventData.event_type);
  } catch (err) {
    console.log('DB catch:', err.message);
  }
};

export const fetchRecentEvents = async () => {
  try {
    const {data, error} = await getSupabase()
      .from('events')
      .select('*')
      .order('created_at', {ascending: false})
      .limit(50);
    if (error) { console.log('Fetch error:', error.message); return []; }
    return data || [];
  } catch (err) {
    console.log('fetchRecentEvents:', err.message);
    return [];
  }
};

export const fetchStats = async () => {
  try {
    const {data, error} = await getSupabase()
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