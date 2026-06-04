import bluetooth
import struct
import time

SERVICE_UUID = bluetooth.UUID('6E400001-B5A3-F393-E0A9-E50E24DCCA9E')
CHAR_UUID    = bluetooth.UUID('6E400003-B5A3-F393-E0A9-E50E24DCCA9E')
WRITE_UUID   = bluetooth.UUID('6E400002-B5A3-F393-E0A9-E50E24DCCA9E')

_IRQ_CONNECT    = 1
_IRQ_DISCONNECT = 2
_IRQ_WRITE      = 3

# FIX: grace period before cutting ignition on app disconnect.
# If the phone drops BLE momentarily (background kill, range, battery),
# we wait this many seconds before acting. Set to 0 to disable.
APP_DISCONNECT_GRACE_S = 30


class BLESender:
    def __init__(self, name="SmartHelmet", on_ignition_change=None):
        self.ble  = bluetooth.BLE()
        self.ble.active(True)
        self.ble.config(gap_name=name)

        self._name               = name
        self._connections        = set()
        self._app_handle         = None
        self._char               = None
        self._write_char         = None
        self._ignition_on        = True
        self._on_ignition_change = on_ignition_change
        # FIX: track disconnect time for grace period
        self._app_disconnect_time = None

        service = (
            SERVICE_UUID,
            [
                (CHAR_UUID,  bluetooth.FLAG_NOTIFY | bluetooth.FLAG_READ),
                (WRITE_UUID, bluetooth.FLAG_WRITE),
            ]
        )
        ((self._char, self._write_char),) = self.ble.gatts_register_services((service,))

        self.ble.irq(self._irq)
        self._advertise()
        print(f"[BLE] Started — advertising as '{name}'")

    def _irq(self, event, data):
        if event == _IRQ_CONNECT:
            conn_handle, _, _ = data
            self._connections.add(conn_handle)
            # FIX: if app reconnected within grace window, cancel the pending cut
            self._app_disconnect_time = None
            print(f"[BLE] Connected handle={conn_handle} | Total={len(self._connections)}")
            time.sleep_ms(200)
            self._advertise()

        elif event == _IRQ_DISCONNECT:
            conn_handle, _, _ = data
            self._connections.discard(conn_handle)
            print(f"[BLE] Disconnected handle={conn_handle} | Total={len(self._connections)}")

            if conn_handle == self._app_handle:
                self._app_handle = None
                # FIX: start grace period timer instead of cutting immediately
                self._app_disconnect_time = time.time()
                print(f"[BLE] App disconnected — grace period {APP_DISCONNECT_GRACE_S}s started")

            self._advertise()

        elif event == _IRQ_WRITE:
            conn_handle, attr_handle = data
            if attr_handle != self._write_char:
                return
            try:
                raw = bytes(self.ble.gatts_read(self._write_char)).decode().strip()
                print(f"[BLE] Write from handle={conn_handle}: '{raw}'")
                self._handle_command(conn_handle, raw)
            except Exception as e:
                print(f"[BLE] Write decode error: {e}")

    def _handle_command(self, conn_handle, raw):
        if raw == "APP":
            self._app_handle = conn_handle
            self._app_disconnect_time = None   # app confirmed — clear timer
            print(f"[BLE] App handle set → {conn_handle}")
        elif raw == "IGN:0":
            self._set_ignition(False)
        elif raw == "IGN:1":
            self._set_ignition(True)
        else:
            print(f"[BLE] Unknown command: '{raw}'")

    def _set_ignition(self, enabled: bool):
        if self._ignition_on == enabled:
            return
        self._ignition_on = enabled
        print(f"[BLE] Ignition → {'ON' if enabled else 'OFF'}")
        if self._on_ignition_change:
            try:
                self._on_ignition_change(enabled)
            except Exception as e:
                print(f"[BLE] Ignition callback error: {e}")

    @property
    def ignition_on(self):
        return self._ignition_on

    # FIX: call tick() from your main loop to check the grace period
    def tick(self):
        if (self._app_disconnect_time is not None and
                time.time() - self._app_disconnect_time >= APP_DISCONNECT_GRACE_S):
            self._app_disconnect_time = None
            print("[BLE] Grace period expired — locking ignition")
            self._set_ignition(False)

    def send(self, data: dict):
        if not self._connections:
            return
        msg = (
            f"H:{1 if data['helmet'] else 0},"
            f"E:{data['event']},"
            f"C:{data['confidence']},"
            f"F:{1 if data['fatigue'] else 0},"
            f"FC:{data['fatigue_conf']:.2f}"
        ).encode()
        dead = set()
        for conn_handle in list(self._connections):
            try:
                self.ble.gatts_notify(conn_handle, self._char, msg)
            except Exception as e:
                print(f"[BLE] Send error handle={conn_handle}: {e}")
                dead.add(conn_handle)
        self._connections -= dead

    def _advertise(self):
        name_bytes  = self._name.encode()
        adv_payload = bytes([0x02, 0x01, 0x06, len(name_bytes) + 1, 0x09]) + name_bytes
        scan_resp   = bytes([len(name_bytes) + 1, 0x09]) + name_bytes
        try:
            self.ble.gap_advertise(None)
            time.sleep_ms(100)
            self.ble.gap_advertise(100000, adv_data=adv_payload, resp_data=scan_resp)
            print("[BLE] Advertising...")
        except Exception as e:
            print(f"[BLE] Advertise error: {e}")