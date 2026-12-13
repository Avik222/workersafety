export type MotionSensorStatus =
  | "unsupported"
  | "insecure_origin"
  | "needs_permission"
  | "denied"
  | "active";

export interface MotionSample {
  t: number;
  ax: number;
  ay: number;
  az: number;
  magnitude_g: number;
}

const GRAVITY_MPS2 = 9.80665;

type DeviceMotionConstructorWithPermission = typeof DeviceMotionEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

export function getMotionSensorStatus(permissionState?: "granted" | "denied" | "prompt"): MotionSensorStatus {
  if (typeof window === "undefined") {
    return "unsupported";
  }
  if (!window.isSecureContext) {
    return "insecure_origin";
  }
  if (typeof DeviceMotionEvent === "undefined") {
    return "unsupported";
  }
  const dme = DeviceMotionEvent as DeviceMotionConstructorWithPermission;
  if (typeof dme.requestPermission === "function") {
    if (permissionState === "granted") {
      return "active";
    }
    if (permissionState === "denied") {
      return "denied";
    }
    return "needs_permission";
  }
  return "active";
}

export async function requestMotionPermission(): Promise<MotionSensorStatus> {
  if (typeof window === "undefined") {
    return "unsupported";
  }
  if (!window.isSecureContext) {
    return "insecure_origin";
  }
  if (typeof DeviceMotionEvent === "undefined") {
    return "unsupported";
  }
  const dme = DeviceMotionEvent as DeviceMotionConstructorWithPermission;
  if (typeof dme.requestPermission === "function") {
    try {
      const res = await dme.requestPermission();
      return res === "granted" ? "active" : "denied";
    } catch {
      return "denied";
    }
  }
  return "active";
}

export function subscribeDeviceMotion(
  onSample: (sample: MotionSample) => void
): () => void {
  if (typeof window === "undefined" || typeof DeviceMotionEvent === "undefined") {
    return () => {};
  }

  const handler = (event: DeviceMotionEvent) => {
    const acc = event.accelerationIncludingGravity;
    if (!acc) {
      return;
    }
    const ax = (acc.x ?? 0) / GRAVITY_MPS2;
    const ay = (acc.y ?? 0) / GRAVITY_MPS2;
    const az = (acc.z ?? 0) / GRAVITY_MPS2;
    const magnitude_g = Math.sqrt(ax * ax + ay * ay + az * az);
    onSample({
      t: Date.now(),
      ax,
      ay,
      az,
      magnitude_g,
    });
  };

  window.addEventListener("devicemotion", handler);
  return () => {
    window.removeEventListener("devicemotion", handler);
  };
}
