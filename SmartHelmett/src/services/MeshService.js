import {bleManager} from './BLEService';
import {Buffer} from 'buffer';

const MESH_SERVICE_UUID = '12345678-1234-1234-1234-123456789ABC';
const MESH_CHAR_UUID    = '12345678-1234-1234-1234-123456789DEF';
const MESH_PREFIX       = 'SH_';

// FIX: track whether mesh is already scanning to avoid double-scan conflict
let _meshScanning = false;

const stopMeshScan = () => {
  if (_meshScanning) {
    try { bleManager.stopDeviceScan(); } catch {}
    _meshScanning = false;
  }
};

export const broadcastEmergency = async (riderName, latitude, longitude) => {
  // FIX: stop any existing scan before starting mesh scan
  stopMeshScan();
  await new Promise(r => setTimeout(r, 300));

  try {
    _meshScanning = true;
    bleManager.startDeviceScan(null, null, async (error, device) => {
      if (error) { _meshScanning = false; return; }
      if (device?.name?.startsWith(MESH_PREFIX)) {
        try {
          const conn = await device.connect();
          await conn.discoverAllServicesAndCharacteristics();
          const packet = Buffer.from(JSON.stringify({
            type  : 'EMERGENCY',
            rider : riderName,
            lat   : latitude,
            lon   : longitude,
            time  : new Date().toISOString(),
          })).toString('base64');
          await conn.writeCharacteristicWithResponseForService(
            MESH_SERVICE_UUID, MESH_CHAR_UUID, packet,
          );
          await conn.cancelConnection();
          console.log('[Mesh] Emergency sent to nearby helmet');
        } catch (err) {
          console.log('[Mesh] Send error:', err.message);
        }
      }
    });

    // Stop mesh scan after 10s and release BLE for main connection
    setTimeout(() => {
      stopMeshScan();
      console.log('[Mesh] Broadcast scan ended');
    }, 10000);
  } catch (err) {
    _meshScanning = false;
    console.log('[Mesh] Broadcast error:', err);
  }
};

export const listenForEmergency = (onEmergencyReceived) => {
  // FIX: stop any existing scan before starting
  stopMeshScan();

  _meshScanning = true;
  bleManager.startDeviceScan(null, null, async (error, device) => {
    if (error) { _meshScanning = false; return; }
    if (device?.name?.startsWith(MESH_PREFIX)) {
      try {
        const conn = await device.connect();
        await conn.discoverAllServicesAndCharacteristics();
        conn.monitorCharacteristicForService(
          MESH_SERVICE_UUID, MESH_CHAR_UUID,
          (err, characteristic) => {
            if (err || !characteristic?.value) return;
            try {
              const raw  = Buffer.from(characteristic.value, 'base64').toString('utf-8');
              const data = JSON.parse(raw);
              if (data.type === 'EMERGENCY') onEmergencyReceived(data);
            } catch {}
          },
        );
      } catch (err) {
        console.log('[Mesh] Listen error:', err);
      }
    }
  });
};

export const stopMeshListener = () => {
  stopMeshScan();
};