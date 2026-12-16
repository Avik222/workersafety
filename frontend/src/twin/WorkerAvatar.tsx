import { useRef, useState } from "react";
import { Line } from "@react-three/drei";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";

import type { Worker } from "../api/types";
import { dampNumber } from "../lib/interpolate";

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
  const bodyRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Mesh>(null);
  const rightLegRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Mesh>(null);
  const rightArmRef = useRef<THREE.Mesh>(null);
  const initializedRef = useRef(false);
  const walkPhaseRef = useRef(0);
  const [hovered, setHovered] = useState(false);

  useFrame((state, delta) => {
    if (!groupRef.current) return;
    if (!initializedRef.current) {
      groupRef.current.position.x = worker.position.x;
      groupRef.current.position.z = worker.position.z;
      initializedRef.current = true;
      return;
    }
    const prevX = groupRef.current.position.x;
    const prevZ = groupRef.current.position.z;
    const nextX = dampNumber(prevX, worker.position.x, 12, delta);
    const nextZ = dampNumber(prevZ, worker.position.z, 12, delta);
    groupRef.current.position.x = nextX;
    groupRef.current.position.z = nextZ;

    const dx = nextX - prevX;
    const dz = nextZ - prevZ;
    const speed = Math.hypot(dx, dz) / Math.max(delta, 0.001);

    if (bodyRef.current) {
      if (speed > 0.08 && !worker.sensors.fall_detected) {
        const targetYaw = Math.atan2(dx, dz);
        bodyRef.current.rotation.y = dampNumber(bodyRef.current.rotation.y, targetYaw, 10, delta);
      }
      const targetFall = worker.sensors.fall_detected ? Math.PI / 2 : 0;
      bodyRef.current.rotation.x = dampNumber(bodyRef.current.rotation.x, targetFall, 10, delta);
      bodyRef.current.position.y = dampNumber(
        bodyRef.current.position.y,
        worker.sensors.fall_detected ? 0.25 : 0,
        10,
        delta
      );
    }

    if (worker.sensors.fall_detected) {
      if (leftLegRef.current) leftLegRef.current.rotation.x = 0;
      if (rightLegRef.current) rightLegRef.current.rotation.x = 0;
      if (leftArmRef.current) leftArmRef.current.rotation.x = 0;
      if (rightArmRef.current) rightArmRef.current.rotation.x = 0;
      return;
    }

    if (speed > 0.1) {
      walkPhaseRef.current += delta * Math.min(14, speed * 3.5);
      const swing = Math.sin(walkPhaseRef.current) * 0.55;
      if (leftLegRef.current) leftLegRef.current.rotation.x = swing;
      if (rightLegRef.current) rightLegRef.current.rotation.x = -swing;
      if (leftArmRef.current) leftArmRef.current.rotation.x = -swing * 0.8;
      if (rightArmRef.current && !worker.sensors.sos_pressed) {
        rightArmRef.current.rotation.x = swing * 0.8;
        rightArmRef.current.rotation.z = 0;
      }
    } else {
      const idleBob = Math.sin(state.clock.elapsedTime * 2) * 0.04;
      if (leftLegRef.current) leftLegRef.current.rotation.x = dampNumber(leftLegRef.current.rotation.x, 0, 8, delta);
      if (rightLegRef.current) rightLegRef.current.rotation.x = dampNumber(rightLegRef.current.rotation.x, 0, 8, delta);
      if (leftArmRef.current) leftArmRef.current.rotation.x = dampNumber(leftArmRef.current.rotation.x, idleBob, 8, delta);
      if (rightArmRef.current && !worker.sensors.sos_pressed) {
        rightArmRef.current.rotation.x = dampNumber(rightArmRef.current.rotation.x, -idleBob, 8, delta);
        rightArmRef.current.rotation.z = dampNumber(rightArmRef.current.rotation.z, 0, 8, delta);
      }
    }

    if (rightArmRef.current && worker.sensors.sos_pressed) {
      rightArmRef.current.rotation.z = -Math.PI * 0.85 + Math.sin(state.clock.elapsedTime * 6) * 0.2;
      rightArmRef.current.rotation.x = 0;
    }

    if (bodyRef.current && !worker.sensors.fall_detected) {
      const stumble = worker.sensors.heart_rate_bpm > 150 ? Math.sin(state.clock.elapsedTime * 7) * 0.08 : 0;
      bodyRef.current.rotation.z = dampNumber(bodyRef.current.rotation.z, stumble, 10, delta);
    }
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
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <group ref={bodyRef}>
          <mesh ref={leftLegRef} position={[-0.12, 0.38, 0]} castShadow>
            <capsuleGeometry args={[0.09, 0.48, 4, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.8} />
          </mesh>
          <mesh ref={rightLegRef} position={[0.12, 0.38, 0]} castShadow>
            <capsuleGeometry args={[0.09, 0.48, 4, 8]} />
            <meshStandardMaterial color="#334155" roughness={0.8} />
          </mesh>

          <mesh position={[0, 1.0, 0]} castShadow>
            <capsuleGeometry args={[0.24, 0.48, 4, 10]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>

          {worker.sensors.vest_on && (
            <mesh position={[0, 1.02, 0]} castShadow>
              <cylinderGeometry args={[0.27, 0.27, 0.46, 10]} />
              <meshStandardMaterial
                color="#facc15"
                emissive={color}
                emissiveIntensity={0.25}
                roughness={0.45}
              />
            </mesh>
          )}

          <mesh ref={leftArmRef} position={[-0.33, 1.05, 0]} castShadow>
            <capsuleGeometry args={[0.075, 0.42, 4, 8]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>
          <mesh ref={rightArmRef} position={[0.33, 1.05, 0]} castShadow>
            <capsuleGeometry args={[0.075, 0.42, 4, 8]} />
            <meshStandardMaterial color={color} roughness={0.6} />
          </mesh>

          <mesh position={[0, 1.56, 0]} castShadow>
            <sphereGeometry args={[0.2, 12, 12]} />
            <meshStandardMaterial color="#f1d2b6" roughness={0.7} />
          </mesh>

          {worker.sensors.helmet_on && (
            <mesh position={[0, 1.72, 0]} castShadow>
              <sphereGeometry
                args={[0.23, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]}
              />
              <meshStandardMaterial color={color} roughness={0.35} />
            </mesh>
          )}
        </group>

        <mesh position={[0, 2.05, 0]}>
          <sphereGeometry args={[hovered || isSelected ? 0.1 : 0.07, 10, 10]} />
          <meshBasicMaterial
            color={
              worker.risk.level === "CRITICAL"
                ? "#ef4444"
                : worker.risk.level === "HIGH"
                  ? "#f97316"
                  : worker.risk.level === "MODERATE"
                    ? "#f59e0b"
                    : "#22c55e"
            }
          />
        </mesh>

        {isSelected && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
            <ringGeometry args={[0.55, 0.72, 24]} />
            <meshBasicMaterial color="#f59e0b" side={THREE.DoubleSide} />
          </mesh>
        )}

        {hasAlert && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
            <ringGeometry args={[0.8, 0.98, 24]} />
            <meshBasicMaterial color="#ef4444" side={THREE.DoubleSide} />
          </mesh>
        )}
      </group>
    </>
  );
}
