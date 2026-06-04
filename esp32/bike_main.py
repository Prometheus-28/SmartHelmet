import bluetooth
import struct
import time
from machine import Pin

# ── Pins ──────────────────────────────────────────────────────
RELAY_PIN = Pin(25, Pin.OUT)
LED_PIN   = Pin(2,  Pin.OUT)

# Active LOW — on() = OFF, off() = ON
RELAY_PIN.on()   # Engine OFF at boot
LED_PIN.on()     # LED OFF at boot

# ── BLE settings ──────────────────────────────────────────────
HELMET_NAME = b"SmartHelmet"
CHAR_UUID   = bluetooth.UUID("6E400003-B5A3-F393-E0A9-E50E24DCCA9E")

# ── BLE IRQ codes ─────────────────────────────────────────────
_IRQ_SCAN_RESULT            = 5
_IRQ_PERIPHERAL_CONNECT     = 7
_IRQ_PERIPHERAL_DISCONNECT  = 8
_IRQ_GATTC_CHAR_RESULT      = 11
_IRQ_GATTC_NOTIFY           = 18

# ── Accident lock config ───────────────────────────────────────
# Helmet "SAFE" packets kitni baar lagatar aane chahiye lock clear karne ke liye.
# Yeh isliye hai taaki ek-do SAFE packets se engine turant on na ho.
# 3 × (helmet send interval ~200ms) = ~600ms confirm time
SAFE_CONFIRM_COUNT = 3

# ── State ─────────────────────────────────────────────────────
ble         = bluetooth.BLE()
ble.active(True)

connected     = False
conn_handle   = None
value_handle  = None

# Accident lock — main change
# True hone pe engine off rehta hai chahe helmet SAFE bol raha ho
# Sirf tab False hoga jab SAFE_CONFIRM_COUNT lagatar SAFE packets aayein
_accident_locked = False
_safe_count      = 0   # lagatar SAFE packets ka counter

# ── Parser ────────────────────────────────────────────────────
def parse_data(raw):
    try:
        data = {}
        for item in raw.split(','):
            k, v = item.split(':')
            data[k.strip()] = v.strip()
        return data
    except:
        return None

# ── Engine control ────────────────────────────────────────────
def engine_on():
    RELAY_PIN.off()   # Active LOW: off() = relay energized = engine ON
    LED_PIN.off()     # LED ON
    print("[BIKE] Engine ON")

def engine_off():
    RELAY_PIN.on()    # on() = relay off = engine OFF
    LED_PIN.on()      # LED OFF
    print("[BIKE] Engine OFF")

# ── Main ignition logic ───────────────────────────────────────
def update_ignition(data):
    """
    Helmet se aaya data process karo.

    States:
      ACCIDENT event → accident_locked = True, engine off
                        safe_count reset

      SAFE event + locked → safe_count badhao
                             safe_count >= SAFE_CONFIRM_COUNT?
                               → locked = False, engine on

      SAFE event + not locked → engine on (normal)

      Helmet off (H=0) → engine off, lock reset nahi (safety)
    """
    global _accident_locked, _safe_count

    helmet  = data.get('H', '0') == '1'
    event   = data.get('E', 'SAFE')

    print(f"[BIKE] H={helmet} E={event} | locked={_accident_locked} safe_count={_safe_count}")

    # Helmet utara hua — engine off, lock touch nahi karte
    if not helmet:
        engine_off()
        print("[BIKE] Helmet off — engine off")
        return

    # Accident event aaya — lock on karo
    if event == "ACCIDENT":
        _accident_locked = True
        _safe_count      = 0
        engine_off()
        print("[BIKE] ACCIDENT received — locked, engine off")
        return

    # SAFE aaya
    if event == "SAFE":
        if _accident_locked:
            # Locked hai — pehle confirm karo ki sach mein stable hai
            _safe_count += 1
            print(f"[BIKE] SAFE #{_safe_count}/{SAFE_CONFIRM_COUNT} — still locked")
            if _safe_count >= SAFE_CONFIRM_COUNT:
                _accident_locked = False
                _safe_count      = 0
                engine_on()
                print("[BIKE] Lock cleared — engine on")
        else:
            # Normal — seedha on karo
            _safe_count = 0
            engine_on()
        return

    # Koi aur event (POTHOLE, HARD_BRAKE, FATIGUE) — engine on rahne do
    # lekin agar pehle se locked hai toh mat kholna
    if not _accident_locked:
        engine_on()

# ── BLE IRQ ───────────────────────────────────────────────────
def bt_irq(event, data):
    global connected, conn_handle, value_handle

    if event == _IRQ_SCAN_RESULT:
        addr_type, addr, adv_type, rssi, adv_data = data
        if HELMET_NAME in bytes(adv_data):
            print("[BIKE] Helmet found → connecting...")
            ble.gap_scan(None)
            ble.gap_connect(addr_type, addr)

    elif event == _IRQ_PERIPHERAL_CONNECT:
        conn_handle, _, _ = data
        connected = True
        print("[BIKE] Connected to helmet")
        ble.gattc_discover_characteristics(conn_handle, 1, 65535)

    elif event == _IRQ_PERIPHERAL_DISCONNECT:
        global _accident_locked, _safe_count
        print("[BIKE] Disconnected — engine off (safety)")
        connected    = False
        conn_handle  = None
        value_handle = None
        # Disconnect pe engine off aur lock on karo
        # (Agar BLE toot gayi toh unsafe assume karo)
        _accident_locked = True
        _safe_count      = 0
        engine_off()
        start_scan()

    elif event == _IRQ_GATTC_CHAR_RESULT:
        c_handle, def_handle, value_h, props, uuid = data
        if uuid == CHAR_UUID:
            value_handle = value_h
            print("[BIKE] Characteristic found — enabling notifications")
            ble.gattc_write(conn_handle, value_h + 1,
                            struct.pack('<H', 1), 1)

    elif event == _IRQ_GATTC_NOTIFY:
        c_handle, value_h, notify_data = data
        try:
            raw    = bytes(notify_data).decode()
            print(f"[BIKE] DATA: {raw}")
            parsed = parse_data(raw)
            if parsed:
                update_ignition(parsed)
        except Exception as e:
            print(f"[BIKE] Parse error: {e}")

# ── Scan ──────────────────────────────────────────────────────
def start_scan():
    print("[BIKE] Scanning for helmet...")
    ble.gap_scan(10000, 30000, 30000)

# ── Boot ──────────────────────────────────────────────────────
print("[BIKE] Bike system starting...")
ble.irq(bt_irq)
start_scan()

while True:
    time.sleep(0.5)