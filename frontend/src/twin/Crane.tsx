import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import type * as THREE from "three";

import type { SceneCraneConfig } from "../api/types";

interface CraneProps {
  crane: SceneCraneConfig;
}

export function Crane({ crane }: CraneProps) {
  const jibGroupRef = useRef<THREE.Group>(null);
  const trolleyRef = useRef<THREE.Group>(null);
  const loadRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.MeshStandardMaterial>(null);
  const { base, mast_height, jib_length, counter_jib_length, rotation_speed_rad_s } =
    crane;

  useFrame((state, delta) => {
    if (jibGroupRef.current) {
      jibGroupRef.current.rotation.y += rotation_speed_rad_s * delta;
    }
    const t = state.clock.elapsedTime;
    if (trolleyRef.current) {
      trolleyRef.current.position.x = jib_length * (0.55 + Math.sin(t * 0.25) * 0.2);
    }
    if (loadRef.current) {
      loadRef.current.rotation.z = Math.sin(t * 1.4) * 0.06;
      loadRef.current.rotation.x = Math.cos(t * 1.1) * 0.04;
    }
    if (beaconRef.current) {
      beaconRef.current.emissiveIntensity = 0.4 + Math.abs(Math.sin(t * 3.5)) * 1.4;
    }
  });

  const mastRadius = 0.6;
  const chordOffsets: Array<[number, number]> = [
    [-mastRadius, -mastRadius],
    [mastRadius, -mastRadius],
    [mastRadius, mastRadius],
    [-mastRadius, mastRadius],
  ];

  const rungCount = Math.max(4, Math.floor(mast_height / 2.2));
  const trolleyX = jib_length * 0.65;

  return (
    <group position={[base.x, 0, base.z]}>
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[2.6, 0.6, 2.6]} />
        <meshStandardMaterial color="#475569" roughness={0.7} />
      </mesh>

      {chordOffsets.map(([ox, oz], idx) => (
        <mesh key={idx} position={[ox, mast_height / 2, oz]} castShadow>
          <boxGeometry args={[0.16, mast_height, 0.16]} />
          <meshStandardMaterial color="#64748b" metalness={0.4} roughness={0.5} />
        </mesh>
      ))}

      {Array.from({ length: rungCount }, (_, idx) => {
        const y = (idx + 1) * (mast_height / (rungCount + 1));
        return (
          <mesh key={idx} position={[0, y, 0]}>
            <boxGeometry args={[mastRadius * 2 + 0.12, 0.1, mastRadius * 2 + 0.12]} />
            <meshStandardMaterial color="#94a3b8" wireframe />
          </mesh>
        );
      })}

      <group ref={jibGroupRef} position={[0, mast_height, 0]}>
        <mesh position={[0, 0.4, 0]} castShadow>
          <boxGeometry args={[1.5, 0.8, 1.5]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.5} />
        </mesh>

        <mesh position={[jib_length / 2, 0.8, 0]} castShadow>
          <boxGeometry args={[jib_length, 0.55, 0.65]} />
          <meshStandardMaterial color="#94a3b8" metalness={0.4} roughness={0.5} />
        </mesh>

        <mesh position={[-counter_jib_length / 2, 0.8, 0]} castShadow>
          <boxGeometry args={[counter_jib_length, 0.5, 0.65]} />
          <meshStandardMaterial color="#64748b" metalness={0.4} roughness={0.5} />
        </mesh>

        <mesh position={[-counter_jib_length + 0.8, 0.45, 0]} castShadow>
          <boxGeometry args={[1.6, 1.1, 1.2]} />
          <meshStandardMaterial color="#334155" roughness={0.7} />
        </mesh>

        <mesh position={[0, 2.0, 0]} castShadow>
          <coneGeometry args={[0.7, 2.2, 4]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.5} />
        </mesh>

        <mesh position={[0, 3.25, 0]}>
          <sphereGeometry args={[0.18, 10, 10]} />
          <meshStandardMaterial
            ref={beaconRef}
            color="#f59e0b"
            emissive="#f59e0b"
            emissiveIntensity={1.0}
          />
        </mesh>

        <group ref={trolleyRef} position={[trolleyX, 0.4, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.8, 0.3, 0.7]} />
            <meshStandardMaterial color="#f59e0b" />
          </mesh>
          <group ref={loadRef} position={[0, -0.15, 0]}>
            <mesh position={[0, -2.6, 0]}>
              <cylinderGeometry args={[0.04, 0.04, 5.2, 6]} />
              <meshStandardMaterial color="#334155" metalness={0.6} />
            </mesh>
            <mesh position={[0, -5.3, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.12, 0.35, 8]} />
              <meshStandardMaterial color="#f59e0b" metalness={0.4} />
            </mesh>
            <mesh position={[0, -5.8, 0]} castShadow>
              <boxGeometry args={[1.6, 0.45, 0.9]} />
              <meshStandardMaterial color="#94a3b8" metalness={0.5} roughness={0.4} />
            </mesh>
          </group>
        </group>

        <mesh position={[trolleyX, -2.5, 0]}>
          <cylinderGeometry args={[0.04, 0.04, 5.5, 6]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>

        <mesh position={[trolleyX, -5.3, 0]} castShadow>
          <boxGeometry args={[0.4, 0.5, 0.4]} />
          <meshStandardMaterial color="#f59e0b" />
        </mesh>
      </group>
    </group>
  );
}
