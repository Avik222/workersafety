import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import type { PublicZoneConfig, ZoneState } from "../api/types";

interface DangerZoneProps {
  zoneConfig: PublicZoneConfig;
  zoneState?: ZoneState;
}

export function DangerZone({ zoneConfig, zoneState }: DangerZoneProps) {
  const cylMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const level = zoneState?.risk.level ?? "LOW";
  const isElevated = level === "HIGH" || level === "CRITICAL";

  const baseColor = useMemo(() => new THREE.Color(zoneConfig.color), [zoneConfig.color]);
  const dangerColor = useMemo(() => new THREE.Color("#ef4444"), []);
  const activeColor = isElevated ? dangerColor : baseColor;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const speed = isElevated ? 5.5 : 2.0;
    const pulse = 0.5 + 0.5 * Math.sin(t * speed);
    if (cylMatRef.current) {
      cylMatRef.current.opacity =
        (isElevated ? 0.18 : 0.1) + pulse * (isElevated ? 0.18 : 0.08);
    }
    if (ringMatRef.current) {
      ringMatRef.current.opacity = 0.5 + pulse * 0.45;
    }
  });

  return (
    <group position={[zoneConfig.center.x, 0, zoneConfig.center.z]}>
      <mesh position={[0, 1.3, 0]}>
        <cylinderGeometry
          args={[zoneConfig.radius, zoneConfig.radius, 2.6, 40, 1, true]}
        />
        <meshStandardMaterial
          ref={cylMatRef}
          color={activeColor}
          emissive={activeColor}
          emissiveIntensity={isElevated ? 0.8 : 0.4}
          transparent
          opacity={0.16}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[zoneConfig.radius - 0.18, zoneConfig.radius, 48]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color={activeColor}
          transparent
          opacity={0.75}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}
