import { useMemo, useRef } from "react";
import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import type { PublicZoneConfig, ZoneState } from "../api/types";
import { LEVEL_STYLES } from "../lib/levels";

interface DangerZoneProps {
  zoneConfig: PublicZoneConfig;
  zoneState?: ZoneState;
}

export function DangerZone({ zoneConfig, zoneState }: DangerZoneProps) {
  const cylMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const level = zoneState?.risk.level ?? "LOW";
  const score = zoneState?.risk.score ?? 0;
  const isElevated = level === "HIGH" || level === "CRITICAL";

  const baseColor = useMemo(() => new THREE.Color(zoneConfig.color), [zoneConfig.color]);
  const dangerColor = useMemo(() => new THREE.Color("#ef4444"), []);
  const activeColor = isElevated ? dangerColor : baseColor;

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const speed = isElevated ? 5.5 : 2.0;
    const pulse = 0.5 + 0.5 * Math.sin(t * speed);
    if (cylMatRef.current) {
      cylMatRef.current.opacity = (isElevated ? 0.18 : 0.1) + pulse * (isElevated ? 0.18 : 0.08);
    }
    if (ringMatRef.current) {
      ringMatRef.current.opacity = 0.5 + pulse * 0.45;
    }
  });

  const levelStyle = LEVEL_STYLES[level];
  const tagBorder = isElevated ? levelStyle.borderClass : "border-amber-400";

  return (
    <group position={[zoneConfig.center.x, 0, zoneConfig.center.z]}>
      <mesh position={[0, 1.3, 0]}>
        <cylinderGeometry args={[zoneConfig.radius, zoneConfig.radius, 2.6, 40, 1, true]} />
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

      <Html position={[0, 3.1, 0]} center style={{ pointerEvents: "none" }}>
        <div
          className={`whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-mono font-semibold shadow-md backdrop-blur-sm ${levelStyle.bgClass} ${tagBorder} ${levelStyle.textClass}`}
        >
          {zoneConfig.name} | Risk: {score}
        </div>
      </Html>
    </group>
  );
}
