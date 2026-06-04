import {BleManager} from 'react-native-ble-plx';
import {PermissionsAndroid, Platform} from 'react-native';
import {Buffer} from 'buffer';
global.Buffer = Buffer;

const SERVICE_UUID = '6E400001-B5A3-F393-E0A9-E50E24DCCA9E';
const CHAR_UUID    = '6E400003-B5A3-F393-E0A9-E50E24DCCA9E';
const WRITE_UUID   = '6E400002-B5A3-F393-E0A9-E50E24DCCA9E';
const HELMET_NAME  = 'SmartHelmet';

export const bleManager = new BleManager();

let isScanning      = false;
let currentDevice   = null;
let isConnected     = false;
let _onDataCb       = null;   // FIX: store callbacks for reconnect
let _onDisconnectCb = null;
let _reconnectTimer = null;
const RECONNECT_DELAY_MS = 5000;

const requestPermissions = async () => {
  if (Platform.OS === 'android') {
    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    ]);
    return Object.values(result).every(v => v === PermissionsAndroid.RESULTS.GRANTED);
  }
  return true;
};

const parseData = raw => {
  const result = {};
  try {
    raw.split(',').forEach(pair => {
      const [k, v] = pair.split(':');
      if (k && v !== undefined) result[k.trim()] = v.trim();
    });
  } catch {}
  return {
    helmetWorn  : result['H'] === '1',
    event       : result['E'] || 'SAFE',
    confidence  : parseFloat(result['C'] || '0'),
    fatigue     : result['F'] === '1',
    fatigueConf : parseFloat(result['FC'] || '0'),
  };
};

export const getConnectionStatus = () => isConnected;

export const stopBLE = async () => {
  clearTimeout(_reconnectTimer);      // FIX: cancel any pending reconnect
  _reconnectTimer  = null;
  _onDataCb        = null;
  _onDisconnectCb  = null;
  try { bleManager.stopDeviceScan(); } catch {}
  if (currentDevice) {
    try { await currentDevice.cancelConnection(); } catch {}
  }
  await new Promise(r => setTimeout(r, 500));
  isScanning    = false;
  isConnected   = false;
  currentDevice = null;
  console.log('[BLE] Stopped');
};

export const sendIgnitionCommand = async (enable) => {
  if (!currentDevice || !isConnected) throw new Error('No helmet connected');
  const command = enable ? 'IGN:1' : 'IGN:0';
  const encoded = Buffer.from(command).toString('base64');
  try {
    await currentDevice.writeCharacteristicWithResponseForService(SERVICE_UUID, WRITE_UUID, encoded);
    console.log(`[BLE] Ignition command sent: ${command}`);
  } catch (err) {
    console.error('[BLE] Ignition command failed:', err.message);
    throw err;
  }
};

// FIX: extracted inner connect logic so reconnect can call it without
// re-registering the callbacks.
const _doConnect = async (onData, onDisconnect) => {
  if (isScanning) {
    try { bleManager.stopDeviceScan(); } catch {}
    isScanning = false;
    await new Promise(r => setTimeout(r, 300));
  }
  if (currentDevice) {
    try { await currentDevice.cancelConnection(); } catch {}
    currentDevice = null;
    isConnected   = false;
    await new Promise(r => setTimeout(r, 500));
  }

  const ok = await requestPermissions();
  if (!ok) throw new Error('Bluetooth permission denied.');

  return new Promise((resolve, reject) => {
    console.log('[BLE] Scanning for SmartHelmet...');
    isScanning = true;

    const timeoutId = setTimeout(() => {
      bleManager.stopDeviceScan();
      isScanning  = false;
      isConnected = false;
      reject(new Error('Helmet not found. Make sure ESP32 is on.'));
    }, 15000);

    bleManager.startDeviceScan(null, null, async (error, device) => {
      if (error) { clearTimeout(timeoutId); isScanning = false; isConnected = false; reject(error); return; }
      if (!device || device.name !== HELMET_NAME) return;
      if (isConnected) return;

      console.log('[BLE] SmartHelmet found! Connecting...');
      clearTimeout(timeoutId);
      bleManager.stopDeviceScan();
      isScanning  = false;
      isConnected = true;

      try {
        const conn = await Promise.race([
          device.connect({ autoConnect: false }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('Connection timeout')), 8000)),
        ]);

        currentDevice = conn;
        await conn.discoverAllServicesAndCharacteristics();
        console.log('[BLE] Connected & services discovered!');

        try {
          const appTag = Buffer.from('APP').toString('base64');
          await conn.writeCharacteristicWithResponseForService(SERVICE_UUID, WRITE_UUID, appTag);
          console.log('[BLE] App identity sent');
        } catch (writeErr) {
          console.warn('[BLE] Identity write failed:', writeErr.message);
        }

        conn.onDisconnected(() => {
          console.log('[BLE] Helmet disconnected');
          currentDevice = null;
          isConnected   = false;
          isScanning    = false;
          onDisconnect?.();

          // FIX: auto-reconnect after RECONNECT_DELAY_MS
          if (_onDataCb && _onDisconnectCb) {
            console.log(`[BLE] Reconnecting in ${RECONNECT_DELAY_MS / 1000}s...`);
            _reconnectTimer = setTimeout(() => {
              _doConnect(_onDataCb, _onDisconnectCb).catch(err =>
                console.warn('[BLE] Reconnect failed:', err.message),
              );
            }, RECONNECT_DELAY_MS);
          }
        });

        conn.monitorCharacteristicForService(SERVICE_UUID, CHAR_UUID, (err, characteristic) => {
          if (err) {
            if (err.errorCode === 2) { isConnected = false; currentDevice = null; }
            return;
          }
          if (characteristic?.value) {
            try {
              const raw    = Buffer.from(characteristic.value, 'base64').toString('utf-8');
              const parsed = parseData(raw);
              onData(parsed);
            } catch {}
          }
        });

        resolve(conn);
      } catch (e) {
        clearTimeout(timeoutId);
        isScanning = false; isConnected = false; currentDevice = null;
        reject(e);
      }
    });
  });
};

export const connectToHelmet = async (onData, onDisconnect) => {
  // FIX: store callbacks so reconnect loop can reuse them
  _onDataCb       = onData;
  _onDisconnectCb = onDisconnect;
  clearTimeout(_reconnectTimer);
  return _doConnect(onData, onDisconnect);
};