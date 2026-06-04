import math
import time

# ═══════════════════════════════════════════════════════════════
#  SMART HELMET — REDESIGNED CLASSIFIER
#  Based on real accident sensor signatures (5 scenarios)
#
#  Core rule: Accident = accel HIGH + gyro HIGH + tilt HIGH
#             Teeno ek saath — ek ya do nahi, TEENO
#
#  False positives blocked:
#    - Phone pe baat  : gyro bahut slow  (<40°/s), accel <1.5g
#    - Pothole        : tilt nahi badlti, sirf vertical spike
#    - Normal turn    : accel controlled (<2g)
#    - Gardan modna   : low gyro, no accel spike
# ═══════════════════════════════════════════════════════════════

WINDOW_SIZE = 15   # 15 × 200ms = 3 sec window

# ── COLLISION (side / front / rear — high energy impact) ──────
# Real accident physics: 3–8g accel + 200–400°/s gyro + 45°+ tilt
# ALL THREE must be true — this single rule blocks phone/neck movements
COLL_ACC_THRESH   = 3.0    # g   — impact creates minimum 3g
COLL_GYRO_THRESH  = 200.0  # °/s — sudden violent rotation (phone baat: <40°/s)
COLL_TILT_THRESH  = 45.0   # deg — helmet significantly displaced
COLL_COOLDOWN     = 3.0    # sec

# ── FALL (skid / slow tip-over) ───────────────────────────────
# Moderate accel + medium gyro + tilt PERSISTING over frames
FALL_ACC_THRESH   = 2.0    # g
FALL_GYRO_THRESH  = 100.0  # °/s
FALL_TILT_THRESH  = 50.0   # deg
FALL_TILT_FRAMES  = 3      # must hold for 4 frames = 0.8 sec

# ── HARD BRAKE ────────────────────────────────────────────────
BRAKE_ACC_THRESH  = 2.0    # g on ax axis
BRAKE_MAX_TILT    = 30.0   # deg — helmet stays upright
BRAKE_MAX_GYRO    = 80.0   # °/s — no rotation (else collision)

# ── POTHOLE (az spike only, stays level) ──────────────────────
POTHOLE_AZ_THRESH = 2.5    # g vertical only
POTHOLE_MAX_TILT  = 20.0   # deg — helmet stays flat
POTHOLE_MAX_GYRO  = 70.0   # °/s — no rotation
POTHOLE_SETTLE    = 0.20   # variance — settles quickly

# ── FATIGUE ───────────────────────────────────────────────────
FATIGUE_VAR_THRESH  = 0.04
FATIGUE_TILT_THRESH = 20.0
FATIGUE_CONF_THRESH = 0.60


class HelmetClassifier:
    def __init__(self):
        self.window         = []
        self.fatigue_score  = 0
        self.last_collision = 0
        self._fall_tilt_count = 0   # sustained tilt frame counter

    def add_reading(self, ax, ay, az, gx=0.0, gy=0.0, gz=0.0):
        try:
            mag      = math.sqrt(ax**2 + ay**2 + az**2)
            gyro_mag = math.sqrt(gx**2 + gy**2 + gz**2)
            pitch    = math.atan2(-ax, math.sqrt(ay**2 + az**2)) * 180.0 / math.pi
            roll     = math.atan2(ay, az) * 180.0 / math.pi
        except Exception:
            return

        entry = {
            "ax": ax, "ay": ay, "az": az,
            "gx": gx, "gy": gy, "gz": gz,
            "mag": mag, "gyro_mag": gyro_mag,
            "pitch": pitch, "roll": roll,
            "tilt": max(abs(pitch), abs(roll)),
        }
        self.window.append(entry)
        if len(self.window) > WINDOW_SIZE:
            self.window.pop(0)

        # Sustained tilt counter — for fall detection
        if entry["tilt"] > FALL_TILT_THRESH:
            self._fall_tilt_count += 1
        else:
            self._fall_tilt_count = max(0, self._fall_tilt_count - 1)

    def _peak_mag(self):
        return max((r["mag"] for r in self.window), default=0.0)

    def _peak_gyro(self):
        return max((r["gyro_mag"] for r in self.window), default=0.0)

    def _peak_tilt(self):
        return max((r["tilt"] for r in self.window), default=0.0)

    def _peak_az(self):
        return max((abs(r["az"]) for r in self.window), default=0.0)

    def _variance(self):
        if len(self.window) < 3:
            return 1.0
        mags = [r["mag"] for r in self.window]
        mean = sum(mags) / len(mags)
        return sum((m - mean)**2 for m in mags) / len(mags)

    def _avg_tilt(self):
        if not self.window:
            return 0.0
        return sum(r["tilt"] for r in self.window) / len(self.window)

    def _latest(self):
        return self.window[-1] if self.window else {}

    def check_fatigue(self):
        var      = self._variance()
        avg_tilt = self._avg_tilt()
        if var < FATIGUE_VAR_THRESH and avg_tilt > FATIGUE_TILT_THRESH:
            self.fatigue_score += 1
        else:
            self.fatigue_score = max(0, self.fatigue_score - 1)
        conf = min(self.fatigue_score / 8.0, 1.0)
        return (conf >= FATIGUE_CONF_THRESH), round(conf, 2)

    def classify_event(self):
        """
        Returns (event, confidence).

        COLLISION: accel + gyro + tilt — TEENO ek saath
          Gardan modna / phone pe baat block: gyro never exceeds
          200 degrees/s in normal neck movement, so this gate alone
          eliminates false positives from head turns.

        FALL: moderate energy + sustained tilt (not a brief bump)

        HARD_BRAKE: forward decel, stays upright, low rotation

        POTHOLE: az vertical spike only, helmet stays level
        """
        if len(self.window) < WINDOW_SIZE:
            return "SAFE", 0.0

        peak_acc  = self._peak_mag()
        peak_gyro = self._peak_gyro()
        peak_tilt = self._peak_tilt()
        peak_az   = self._peak_az()
        var       = self._variance()
        last      = self._latest()
        cur_tilt  = last.get("tilt", 0.0)
        now       = time.time()

        # ── COLLISION ─────────────────────────────────────────
        if (peak_acc  > COLL_ACC_THRESH  and
            peak_gyro > COLL_GYRO_THRESH and
            peak_tilt > COLL_TILT_THRESH):

            if now - self.last_collision < COLL_COOLDOWN:
                return "SAFE", 0.5

            self.last_collision = now
            acc_s  = min((peak_acc  - COLL_ACC_THRESH)  / 3.0,   1.0)
            gyro_s = min((peak_gyro - COLL_GYRO_THRESH) / 200.0, 1.0)
            tilt_s = min((peak_tilt - COLL_TILT_THRESH) / 35.0,  1.0)
            conf   = 0.30 * acc_s + 0.50 * gyro_s + 0.20 * tilt_s
            return "COLLISION", round(max(conf, 0.55), 2)

        # ── FALL ──────────────────────────────────────────────
        if (peak_acc  > FALL_ACC_THRESH  and
            peak_gyro > FALL_GYRO_THRESH and
            self._fall_tilt_count >= FALL_TILT_FRAMES):

            acc_s  = min((peak_acc  - FALL_ACC_THRESH)  / 2.0,  1.0)
            gyro_s = min((peak_gyro - FALL_GYRO_THRESH) / 150.0, 1.0)
            tilt_s = min(self._fall_tilt_count / 8.0, 1.0)
            conf   = 0.30 * acc_s + 0.40 * gyro_s + 0.30 * tilt_s
            return "FALL", round(max(conf, 0.50), 2)

        # ── HARD BRAKE ────────────────────────────────────────
        ax_now = last.get("ax", 0.0)
        if (abs(ax_now) > BRAKE_ACC_THRESH and
            cur_tilt    < BRAKE_MAX_TILT   and
            peak_gyro   < BRAKE_MAX_GYRO):
            conf = min(abs(ax_now) / 3.0, 1.0)
            return "HARD_BRAKE", round(conf, 2)

        # ── POTHOLE ───────────────────────────────────────────
        if (peak_az   > POTHOLE_AZ_THRESH and
            cur_tilt  < POTHOLE_MAX_TILT  and
            peak_gyro < POTHOLE_MAX_GYRO  and
            var       < POTHOLE_SETTLE):
            conf = min((peak_az - POTHOLE_AZ_THRESH) / 1.5, 1.0)
            return "POTHOLE", round(conf, 2)

        safe_conf = round(max(0.0, min(1.0 - var * 1.5, 1.0)), 2)
        return "SAFE", safe_conf