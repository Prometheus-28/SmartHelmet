from machine import I2C
import struct
import math

# ── Register map ─────────────────────────────────────────────
_REG_PWR_MGMT_1 = 0x6B
_REG_ACCEL_CFG  = 0x1C
_REG_GYRO_CFG   = 0x1B
_REG_ACCEL_OUT  = 0x3B   # 6 bytes: AX AY AZ
_REG_GYRO_OUT   = 0x43   # 6 bytes: GX GY GZ

_ACCEL_RANGES = {
    2:  (0x00, 16384.0),
    4:  (0x08,  8192.0),
    8:  (0x10,  4096.0),
    16: (0x18,  2048.0),
}
_GYRO_RANGES = {
    250:  (0x00, 131.0),
    500:  (0x08,  65.5),
    1000: (0x10,  32.8),
    2000: (0x18,  16.4),
}


class MPU6050:
    def __init__(self, i2c, addr=0x68, accel_range=8, gyro_range=500,
                 calibrate=True, calib_samples=150):
        """
        accel_range : ±g  — 2, 4, 8, 16   (8 recommended for helmet impacts)
        gyro_range  : ±°/s — 250, 500, 1000, 2000
        calibrate   : average bias at startup — keep helmet STILL during boot
        """
        self.i2c  = i2c
        self.addr = addr

        accel_bits, self._accel_lsb = _ACCEL_RANGES[accel_range]
        gyro_bits,  self._gyro_lsb  = _GYRO_RANGES[gyro_range]

        # Wake up
        self.i2c.writeto_mem(self.addr, _REG_PWR_MGMT_1, b'\x00')
        # Set ranges
        self.i2c.writeto_mem(self.addr, _REG_ACCEL_CFG, bytes([accel_bits]))
        self.i2c.writeto_mem(self.addr, _REG_GYRO_CFG,  bytes([gyro_bits]))

        self._ax_off = self._ay_off = self._az_off = 0.0
        self._gx_off = self._gy_off = self._gz_off = 0.0

        if calibrate:
            self._calibrate(calib_samples)

    def _read_raw_accel(self):
        d = self.i2c.readfrom_mem(self.addr, _REG_ACCEL_OUT, 6)
        ax, ay, az = struct.unpack(">hhh", d)
        return ax / self._accel_lsb, ay / self._accel_lsb, az / self._accel_lsb

    def _read_raw_gyro(self):
        d = self.i2c.readfrom_mem(self.addr, _REG_GYRO_OUT, 6)
        gx, gy, gz = struct.unpack(">hhh", d)
        return gx / self._gyro_lsb, gy / self._gyro_lsb, gz / self._gyro_lsb

    def _calibrate(self, samples):
        print(f"[MPU] Calibrating ({samples} samples) — keep still...")
        ax_s = ay_s = az_s = gx_s = gy_s = gz_s = 0.0
        for _ in range(samples):
            ax, ay, az = self._read_raw_accel()
            gx, gy, gz = self._read_raw_gyro()
            ax_s += ax; ay_s += ay; az_s += az
            gx_s += gx; gy_s += gy; gz_s += gz
        n = samples
        self._ax_off = ax_s / n
        self._ay_off = ay_s / n
        self._az_off = az_s / n - 1.0   # remove gravity from Z
        self._gx_off = gx_s / n
        self._gy_off = gy_s / n
        self._gz_off = gz_s / n
        print(f"[MPU] Done. A=({self._ax_off:.3f},{self._ay_off:.3f},{self._az_off:.3f}) "
              f"G=({self._gx_off:.2f},{self._gy_off:.2f},{self._gz_off:.2f})")

    # ── Public reads ─────────────────────────────────────────
    def get_accel(self):
        """Calibrated acceleration in g."""
        ax, ay, az = self._read_raw_accel()
        return ax - self._ax_off, ay - self._ay_off, az - self._az_off

    def get_gyro(self):
        """Calibrated angular velocity in °/s."""
        gx, gy, gz = self._read_raw_gyro()
        return gx - self._gx_off, gy - self._gy_off, gz - self._gz_off

    def get_all(self):
        """Both accel + gyro in one call — (ax,ay,az,gx,gy,gz)."""
        ax, ay, az = self.get_accel()
        gx, gy, gz = self.get_gyro()
        return ax, ay, az, gx, gy, gz

    def get_magnitude(self):
        ax, ay, az = self.get_accel()
        return math.sqrt(ax**2 + ay**2 + az**2)

    def get_gyro_magnitude(self):
        gx, gy, gz = self.get_gyro()
        return math.sqrt(gx**2 + gy**2 + gz**2)

    def get_tilt(self):
        """Returns (pitch, roll) in degrees."""
        ax, ay, az = self.get_accel()
        pitch = math.atan2(-ax, math.sqrt(ay**2 + az**2)) * 180 / math.pi
        roll  = math.atan2(ay, az) * 180 / math.pi
        return pitch, roll