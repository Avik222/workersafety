import {
  Component,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from "react";
import { OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, type ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";

import type { Position, PublicConfig, SiteState } from "../api/types";
import { clampToSiteBounds } from "../lib/interpolate";
import { Building } from "./Building";
import { Crane } from "./Crane";
import { DangerZone } from "./DangerZone";
import { Ground } from "./Ground";
import { Props } from "./Props";
import { Scaffolding } from "./Scaffolding";
import { WorkerAvatar } from "./WorkerAvatar";

interface SiteSceneProps {
  config: PublicConfig;
  siteState: SiteState;
  selectedWorkerId: string | null;
  onSelectWorker: (workerId: string | null) => void;
  onGroundWalk: (workerId: string, x: number, z: number) => void;
  onWorkerDragTeleport: (workerId: string, x: number, z: number) => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<
  { children: ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full items-center justify-center bg-slate-950 text-sm text-rose-300 font-mono">
          3D Digital Twin failed to render. Check WebGL support in your browser.
        </div>
      );
    }
    return this.props.children;
  }
}

function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

function GroundPing({ ping }: { ping: { x: number; z: number; at: number } | null }) {
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    if (!ping || !meshRef.current || !matRef.current) return;
    const elapsed = (performance.now() - ping.at) / 600;
    if (elapsed >= 1) {
      meshRef.current.visible = false;
      return;
    }
    meshRef.current.visible = true;
    const scale = 0.6 + elapsed * 1.4;
    meshRef.current.scale.set(scale, scale, 1);
    matRef.current.opacity = 1 - elapsed;
  });

  if (!ping) return null;

  return (
    <mesh
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[ping.x, 0.05, ping.z]}
    >
      <ringGeometry args={[0.45, 0.65, 24]} />
      <meshBasicMaterial
        ref={matRef}
        color="#22d3ee"
        transparent
        opacity={0.9}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function SiteScene({
  config,
  siteState,
  selectedWorkerId,
  onSelectWorker,
  onGroundWalk,
  onWorkerDragTeleport,
}: SiteSceneProps) {
  const [draggingWorkerId, setDraggingWorkerId] = useState<string | null>(null);
  const [ping, setPing] = useState<{ x: number; z: number; at: number } | null>(
    null
  );
  const lastDragSentRef = useRef<number>(0);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const webglSupported = useMemo(() => isWebGLAvailable(), []);

  useEffect(() => {
    if (!draggingWorkerId) return;
    const endDrag = () => setDraggingWorkerId(null);
    window.addEventListener("pointerup", endDrag);
    return () => window.removeEventListener("pointerup", endDrag);
  }, [draggingWorkerId]);

  const workerColors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const w of config.site.workers) {
      map[w.id] = w.color;
    }
    return map;
  }, [config.site.workers]);

  const zoneStatesById = useMemo(() => {
    const map: Record<string, (typeof siteState.zones)[number]> = {};
    for (const z of siteState.zones) {
      map[z.id] = z;
    }
    return map;
  }, [siteState.zones]);

  if (!webglSupported) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-950 text-sm text-amber-300 font-mono">
        WebGL is unavailable in this browser; 3D Digital Twin cannot be displayed.
      </div>
    );
  }

  const handleGroundClick = (rawX: number, rawZ: number) => {
    if (draggingWorkerId) return;
    if (!selectedWorkerId) {
      onSelectWorker(null);
      return;
    }
    const clamped: Position = clampToSiteBounds(rawX, rawZ, config.site.bounds);
    setPing({ x: clamped.x, z: clamped.z, at: performance.now() });
    onGroundWalk(selectedWorkerId, clamped.x, clamped.z);
  };

  const handleDragPlaneMove = (event: ThreeEvent<PointerEvent>) => {
    if (!draggingWorkerId) return;
    event.stopPropagation();
    const now = performance.now();
    if (now - lastDragSentRef.current < 100) return;
    lastDragSentRef.current = now;
    const clamped = clampToSiteBounds(
      event.point.x,
      event.point.z,
      config.site.bounds
    );
    onWorkerDragTeleport(draggingWorkerId, clamped.x, clamped.z);
  };

  const handleControlsChange = () => {
    const ctrl = controlsRef.current;
    if (!ctrl) return;
    const clamped = clampToSiteBounds(
      ctrl.target.x,
      ctrl.target.z,
      config.site.bounds
    );
    ctrl.target.x = clamped.x;
    ctrl.target.z = clamped.z;
    ctrl.target.y = Math.max(0, Math.min(ctrl.target.y, 12));
  };

  return (
    <SceneErrorBoundary>
      <Canvas
        shadows
        orthographic
        camera={{ position: [42, 42, 42], zoom: 13, near: 0.1, far: 300 }}
        onPointerMissed={() => onSelectWorker(null)}
      >
        <color attach="background" args={["#dbeafe"]} />
        <ambientLight intensity={0.75} />
        <directionalLight
          position={[35, 50, 25]}
          intensity={1.15}
          castShadow
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={5}
          shadow-camera-far={150}
          shadow-camera-left={-40}
          shadow-camera-right={40}
          shadow-camera-top={40}
          shadow-camera-bottom={-40}
        />

        <OrbitControls
          ref={controlsRef}
          enableDamping
          dampingFactor={0.08}
          enabled={!draggingWorkerId}
          minZoom={7}
          maxZoom={32}
          minPolarAngle={0.2}
          maxPolarAngle={Math.PI / 2 - 0.08}
          onChange={handleControlsChange}
        />

        <Ground bounds={config.site.bounds} onGroundClick={handleGroundClick} />
        <Building building={config.site.scene.building} />
        <Crane crane={config.site.scene.crane} />
        <Scaffolding
          scaffolding={config.site.scene.scaffolding}
          floorHeight={config.site.scene.building.floor_height}
        />
        <Props scene={config.site.scene} bounds={config.site.bounds} />

        {config.site.zones.map((zoneCfg) => (
          <DangerZone
            key={zoneCfg.id}
            zoneConfig={zoneCfg}
            zoneState={zoneStatesById[zoneCfg.id]}
          />
        ))}

        {siteState.workers.map((worker) => (
          <WorkerAvatar
            key={worker.id}
            worker={worker}
            color={workerColors[worker.id] ?? "#38bdf8"}
            isSelected={selectedWorkerId === worker.id}
            onSelect={(id) => onSelectWorker(id)}
            onDragStart={(id) => setDraggingWorkerId(id)}
          />
        ))}

        <GroundPing ping={ping} />

        {draggingWorkerId && (
          <mesh
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.02, 0]}
            onPointerMove={handleDragPlaneMove}
            onPointerUp={(e) => {
              e.stopPropagation();
              setDraggingWorkerId(null);
            }}
          >
            <planeGeometry args={[200, 200]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        )}
      </Canvas>
    </SceneErrorBoundary>
  );
}
