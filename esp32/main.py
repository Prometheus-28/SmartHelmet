from machine import Pin, I2C
import time
import math
from mpu6050 import MPU6050
from classifier import HelmetClassifier
from ble_sender import BLESender

# ── Pins ──────────────────────────────────────────────────────
HELMET_PIN    = 34
BUZZER_PIN    = 26
RED_LED_PIN   = 25
GREEN_LED_PIN = 27
IGNITION_PIN  = 15

helmet_sensor  = Pin(HELMET_PIN, Pin.IN)
buzzer         = Pin(BUZZER_PIN, Pin.OUT)
red_led        = Pin(RED_LED_PIN, Pin.OUT)
green_led      = Pin(GREEN_LED_PIN, Pin.OUT)
ignition_relay = Pin(IGNITION_PIN, Pin.OUT, value=1)

# ── Tilt-stable thresholds ────────────────────────────────────
# Jab COLLISION/FALL detect ho — locked state on hoti hai.
# Locked state tab HATI hai jab:
#   tilt < TILT_SAFE_DEG lagatar TILT_SAFE_FRAMES frames tak
TILT_SAFE_DEG    = 25.0   # degrees
TILT_SAFE_FRAMES = 6      # 6 × 200ms = 1.2 sec

# ── Ignition callback (BLE se IGN:0/IGN:1 aaye toh) ──────────
def handle_ignition(enabled):
    ignition_relay.value(1 if enabled else 0)
    if enabled:
        green_led.on(); red_led.off()
        print("[MAIN] Ignition ON")
    else:
        green_led.off(); red_led.on()
        print("[MAIN] Ignition OFF")

print("[MAIN] Smart Helmet booting...")
i2c        = I2C(0, scl=Pin(22), sda=Pin(21))
mpu        = MPU6050(i2c, accel_range=8, gyro_range=500, calibrate=True)
classifier = HelmetClassifier()
ble        = BLESender(on_ignition_change=handle_ignition)
print("[MAIN] Boot complete")

# ── Accident lock state ───────────────────────────────────────
# Yeh flag True hone pe:
#   - BLE mein event="ACCIDENT" bheja jaata hai (SAFE nahi)
#   - Buzzer continuously on rehta hai
#   - Bike engine off rehta hai
# Sirf tilt stable hone pe False hota hai
_accident_locked = False
_stable_count    = 0       # kitne frames se tilt safe range mein hai

# ── Buzzer helpers ────────────────────────────────────────────
_buzzer_until = 0   # timed mode ke liye

def start_accident_alarm():
    """COLLISION/FALL pe — buzzer on, lock set."""
    global _accident_locked, _stable_count, _buzzer_until
    if not _accident_locked:
        _accident_locked = True
        _stable_count    = 0
        _buzzer_until    = 0
        buzzer.on()
        print("[ALARM] Accident lock ON — tilt stable hone tak")

def trigger_buzzer(ms):
    """Normal timed buzz — lock nahi hai toh."""
    global _buzzer_until
    if _accident_locked:
        return
    buzzer.on()
    _buzzer_until = time.ticks_ms() + ms

def update_state(cur_tilt):
    """
    Har loop mein call karo.
    Accident lock mein: tilt kaafi frames tak safe rahe toh lock clear.
    Normal mode mein: timed buzzer check.
    Returns True agar lock abhi bhi active hai.
    """
    global _accident_locked, _stable_count, _buzzer_until

    if _accident_locked:
        if cur_tilt < TILT_SAFE_DEG:
            _stable_count += 1
        else:
            _stable_count = 0   # tilt phir badi — reset

        if _stable_count >= TILT_SAFE_FRAMES:
            _accident_locked = False
            _stable_count    = 0
            buzzer.off()
            print(f"[ALARM] Tilt stable — lock OFF, normal resume")
        return True   # abhi locked hai

    else:
        if _buzzer_until and time.ticks_diff(_buzzer_until, time.ticks_ms()) <= 0:
            buzzer.off()
            _buzzer_until = 0
        return False  # locked nahi

# ── Main loop ─────────────────────────────────────────────────
while True:
    ble.tick()

    try:
        ax, ay, az, gx, gy, gz = mpu.get_all()
    except Exception as e:
        print(f"[MAIN] MPU error: {e}")
        time.sleep_ms(200)
        continue

    helmet_on = not helmet_sensor.value()
    classifier.add_reading(ax, ay, az, gx, gy, gz)
    event, conf        = classifier.classify_event()
    fatigued, fat_conf = classifier.check_fatigue()

    # Current tilt (buzzer aur BLE dono ke liye chahiye)
    pitch    = math.atan2(-ax, math.sqrt(ay**2 + az**2)) * 180.0 / math.pi
    roll     = math.atan2(ay, az) * 180.0 / math.pi
    cur_tilt = max(abs(pitch), abs(roll))

    # State update — lock active hai?
    locked = update_state(cur_tilt)

    # ── BLE ke liye event decide karo ────────────────────────
    # IMPORTANT: Agar locked hai toh chahe classifier SAFE bol raha ho,
    # bike ko "ACCIDENT" bhejo — taaki bike engine off rakhe.
    ble_event = "ACCIDENT" if locked else event

    print(
        f"A=({ax:.2f},{ay:.2f},{az:.2f}) G=({gx:.1f},{gy:.1f},{gz:.1f})"
        f" | cls={event} {int(conf*100)}%"
        f" | ble={ble_event}"
        f" | tilt={cur_tilt:.1f}"
        f" | lock={'Y' if locked else 'N'}"
        f" | stable={_stable_count}"
        f" | helm={'ON' if helmet_on else 'OFF'}"
    )

    # ── LED + Buzzer ──────────────────────────────────────────
    if not ble.ignition_on:
        red_led.on(); green_led.off()

    elif locked:
        # Accident alarm chal raha hai — red LED solid
        red_led.on(); green_led.off()
        # Buzzer already on hai (start_accident_alarm ne kiya tha)

    elif event == "COLLISION" and conf >= 0.55:
        red_led.on(); green_led.off()
        start_accident_alarm()

    elif event == "FALL" and conf >= 0.50:
        red_led.on(); green_led.off()
        start_accident_alarm()

    elif event == "HARD_BRAKE" and conf >= 0.50:
        red_led.on(); green_led.off()
        trigger_buzzer(150)

    elif event == "POTHOLE":
        red_led.toggle(); green_led.off()

    elif fatigued:
        red_led.toggle(); green_led.off()

    else:
        red_led.off(); green_led.on()

    # ── BLE send — ble_event use karo, event nahi ────────────
    try:
        ble.send({
            'helmet':       helmet_on,
            'event':        ble_event,       # ← ACCIDENT ya normal event
            'confidence':   round(conf, 2),
            'fatigue':      fatigued,
            'fatigue_conf': round(fat_conf, 2),
        })
    except Exception as e:
        print(f"[MAIN] BLE error: {e}")

    time.sleep_ms(200)