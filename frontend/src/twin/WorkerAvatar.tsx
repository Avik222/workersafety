import { useRef } from "react";
import { Line } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";

import type { Worker } from "../api/types";
import { dampNumber } from "../lib/interpolate";
import { RiskBadge } from "./RiskBadge";

interface WorkerAvatarProps {
  worker: Worker;
  color: string;
  isSelected: boolean;
  onSelect: (workerId: string) => void;
  onDragStart: (workerId: string) => void;
}

export function WorkerAvatar({
  worker,
  color,
  isSelected,
  onSelect,
  onDragStart,
}: WorkerAvatarProps) {
  const groupRef = useRef<THREE.Group>(null);
  const initializedRef = useRef(false);

  useFrame((_state, delta) => {
    if (!groupRef.current) return;
    if (!initializedRef.current) {
      groupRef.current.position.x = worker.position.x;
      groupRef.current.position.z = worker.position.z;
      initializedRef.current = true;
      return;
    }
    groupRef.current.position.x = dampNumber(
      groupRef.current.position.x,
      worker.position.x,
      12,
      delta
    );
    groupRef.current.position.z = dampNumber(
      groupRef.current.position.z,
      worker.position.z,
      12,
      delta
    );
  });

  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onSelect(worker.id);
    onDragStart(worker.id);
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect(worker.id);
  };

  const hasAlert = worker.sensors.sos_pressed || worker.sensors.fall_detected;
  const fallen = worker.sensors.fall_detected;

  return (
    <>
      {worker.target && (
        <Line
          points={[
            [worker.position.x, 0.12, worker.position.z],
            [worker.target.x, 0.12, worker.target.z],
          ]}
          color={color}
          lineWidth={2}
          dashed
          dashSize={0.5}
          gapSize={0.3}
        />
      )}

      <group
        ref={groupRef}
        position={[worker.position.x, 0, worker.position.z]}
        onPointerDown={handlePointerDown}
        onClick={handleClick}
      >
        <group
          position={fallen ? [0, 0.35, 0] : [0, 0, 0]}
          rotation={fallen ? [Math.PI / 2, 0, 0] : [0, 0, 0]}
        >
          <mesh position={[0, 0.85, 0]} castShadow>
            <capsuleGeometry args={[0.28, 0.75, 4, 10]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>

          {worker.sensors.vest_on && (
            <mesh position={[0, 0.9, 0]} castShadow>
              <cylinderGeometry args={[0.31, 0.31, 0.45, 10]} />
              <meshStandardMaterial
                color="#facc15"
                emissive="#ca8a04"
                emissiveIntensity={0.2}
                roughness={0.5}
              />
            </mesh>
          )}

          <mesh position={[0, 1.62, 0]} castShadow>
            <sphereGeometry args={[0.24, 12, 12]} />
            <meshStandardMaterial color="#f1d2b6" roughness={0.7} />
          </mesh>

          {worker.sensors.helmet_on && (
            <mesh position={[0, 1.8, 0]} castShadow>
              <sphereGeometry args={[0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.4} />
            </mesh>
          )}
        </group>

        {isSelected && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
            <ringGeometry args={[0.55, 0.72, 24]} />
            <meshBasicMaterial color="#22d3ee" side={THREE.DoubleSide} />
          </mesh>
        )}

        {hasAlert && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
            <ringGeometry args={[0.8, 0.98, 24]} />
            <meshBasicMaterial color="#ef4444" side={THREE.DoubleSide} />
          </mesh>
        )}

        <RiskBadge worker={worker} isSelected={isSelected} onSelect={onSelect} />
      </group>
    </>
  );
}
