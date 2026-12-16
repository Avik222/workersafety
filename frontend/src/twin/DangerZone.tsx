import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import type { PublicConfig, PublicZoneConfig, ZoneState } from "../api/types";

interface DangerZoneProps {
  zoneConfig: PublicZoneConfig;
  zoneState?: ZoneState;
  thresholds?: PublicConfig["risk"]["thresholds"];
}

export function DangerZone({ zoneConfig, zoneState, thresholds }: DangerZoneProps) {
  const cylMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const gasPointsRef = useRef<THREE.Points>(null);
  const noiseRingRef = useRef<THREE.Mesh>(null);
  const heatMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const level = zoneState?.risk.level ?? "LOW";
  const isBreached = (zoneState?.occupants.length ?? 0) > 0;
  const isElevated = level === "HIGH" || level === "CRITICAL" || isBreached;

  const gasPpm = zoneState?.environment.gas_ppm ?? 0;
  const heatC = zoneState?.environment.heat_c ?? 25;
  const noiseDb = zoneState?.environment.noise_db ?? 60;

  const gasNorm = thresholds
    ? Math.min(1, Math.max(0, (gasPpm - thresholds.gas_ppm.safe) / Math.max(1, thresholds.gas_ppm.critical - thresholds.gas_ppm.safe)))
    : Math.min(1, gasPpm / 100);
  const heatNorm = thresholds
    ? Math.min(1, Math.max(0, (heatC - thresholds.heat_c.safe) / Math.max(1, thresholds.heat_c.critical - thresholds.heat_c.safe)))
    : Math.min(1, Math.max(0, (heatC - 30) / 20));
  const noiseNorm = thresholds
    ? Math.min(1, Math.max(0, (noiseDb - thresholds.noise_db.safe) / Math.max(1, thresholds.noise_db.critical - thresholds.noise_db.safe)))
    : Math.min(1, Math.max(0, (noiseDb - 75) / 40));

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const baseColor = useMemo(() => new THREE.Color(zoneConfig.color), [zoneConfig.color]);
  const dangerColor = useMemo(() => new THREE.Color("#ef4444"), []);
  const activeColor = isElevated ? dangerColor : baseColor;

  const gasPositions = useMemo(() => {
    const count = 90;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = (i * 2.39996) % (Math.PI * 2);
      const r = Math.sqrt((i + 0.5) / count) * zoneConfig.radius * 0.88;
      arr[i * 3] = Math.cos(angle) * r;
      arr[i * 3 + 1] = 0.25 + ((i * 0.37) % 1.4);
      arr[i * 3 + 2] = Math.sin(angle) * r;
    }
    return arr;
  }, [zoneConfig.radius]);

  useFrame(({ clock }) => {
    const t = reducedMotion ? 0 : clock.getElapsedTime();
    const speed = isElevated ? 5.5 : 2.0;
    const pulse = 0.5 + 0.5 * Math.sin(t * speed);
    if (cylMatRef.current) {
      cylMatRef.current.opacity =
        (isElevated ? 0.16 : 0.07) + pulse * (isElevated ? 0.16 : 0.06);
    }
    if (ringMatRef.current) {
      ringMatRef.current.opacity = (isBreached ? 0.85 : 0.55) + pulse * 0.35;
    }
    if (gasPointsRef.current && !reducedMotion) {
      gasPointsRef.current.rotation.y = t * (0.12 + gasNorm * 0.35);
    }
    if (noiseRingRef.current && !reducedMotion) {
      const wave = (t * (0.6 + noiseNorm * 1.2)) % 1;
      const scale = 0.2 + wave * 0.8;
      noiseRingRef.current.scale.set(scale, scale, 1);
      const mat = noiseRingRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - wave) * (0.15 + noiseNorm * 0.55);
    }
    if (heatMatRef.current) {
      heatMatRef.current.opacity = 0.04 + heatNorm * 0.24 + (reducedMotion ? 0 : Math.sin(t * 4) * 0.03 * heatNorm);
    }
  });

  return (
    <group position={[zoneConfig.center.x, 0, zoneConfig.center.z]}>
      <mesh position={[0, 1.1, 0]}>
        <cylinderGeometry
          args={[zoneConfig.radius, zoneConfig.radius, 2.2, 40, 1, true]}
        />
        <meshStandardMaterial
          ref={cylMatRef}
          color={activeColor}
          emissive={activeColor}
          emissiveIntensity={isElevated ? 0.8 : 0.35}
          transparent
          opacity={0.12}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[zoneConfig.radius - 0.22, zoneConfig.radius, 48]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color={activeColor}
          transparent
          opacity={0.75}
          side={THREE.DoubleSide}
        />
      </mesh>

      {zoneConfig.type === "gas_pit" && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
            <circleGeometry args={[zoneConfig.radius * 0.92, 32]} />
            <meshStandardMaterial color="#1f1b24" roughness={0.95} />
          </mesh>
          <points ref={gasPointsRef}>
            <bufferGeometry>
              <bufferAttribute
                attach="attributes-position"
                count={gasPositions.length / 3}
                array={gasPositions}
                itemSize={3}
              />
            </bufferGeometry>
            <pointsMaterial
              size={0.28 + gasNorm * 0.35}
              color={gasNorm > 0.6 ? "#ef4444" : "#a855f7"}
              transparent
              opacity={0.18 + gasNorm * 0.65}
              depthWrite={false}
            />
          </points>
        </>
      )}

      {heatNorm > 0.05 && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
          <circleGeometry args={[zoneConfig.radius * 0.9, 32]} />
          <meshBasicMaterial
            ref={heatMatRef}
            color="#f97316"
            transparent
            opacity={0.12}
            depthWrite={false}
          />
        </mesh>
      )}

      {noiseNorm > 0.05 && (
        <mesh ref={noiseRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
          <ringGeometry args={[zoneConfig.radius * 0.85, zoneConfig.radius * 0.92, 36]} />
          <meshBasicMaterial
            color="#f59e0b"
            transparent
            opacity={0.35}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}
    </group>
  );
}
