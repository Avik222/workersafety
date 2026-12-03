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
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Maximize2, Tag } from "lucide-react";
import * as THREE from "three";

import type { Position, PublicConfig, RiskLevel, SiteState } from "../api/types";
import { clampToSiteBounds } from "../lib/interpolate";
import { LEVEL_STYLES, formatBadge } from "../lib/levels";
import {
  chooseLabelDensity,
  clampAndDeoverlapTags,
  fitOrthographicZoom,
  siteExtentFromBounds,
  type LabelDensity,
  type LabelDensityOverride,
  type ScreenTag,
} from "../lib/sceneLayout";
import { Building } from "./Building";
import { Crane } from "./Crane";
import { DangerZone } from "./DangerZone";
import { Ground } from "./Ground";
import { Props } from "./Props";
import { Scaffolding } from "./Scaffolding";
import { WorkerAvatar } from "./WorkerAvatar";

const MAX_CANVAS_DPR = 2;

interface SiteSceneProps {
  config: PublicConfig;
  siteState: SiteState;
  selectedWorkerId: string | null;
  onSelectWorker: (workerId: string | null) => void;
  onGroundWalk: (workerId: string, x: number, z: number) => void;
  onWorkerDragTeleport: (workerId: string, x: number, z: number) => void;
  onCanvasWidthChange?: (width: number) => void;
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
        <div className="flex h-full items-center justify-center bg-surface-0 text-body text-level-critical-fg font-mono p-4 text-center">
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

interface ProjectedTagItem extends ScreenTag {
  kind: "zone" | "worker";
  workerId?: string;
  level: RiskLevel;
  score: number;
  fullText: string;
  compactText: string;
  fall?: boolean;
  sos?: boolean;
}

interface TagProjectorProps {
  config: PublicConfig;
  siteState: SiteState;
  canvasSize: { width: number; height: number };
  density: LabelDensity;
  fittedZoom: number;
  fitSignal: number;
  controlsRef: React.RefObject<ComponentRef<typeof OrbitControls>>;
  onTagsUpdate: (tags: ProjectedTagItem[]) => void;
}

function CameraAndTagProjector({
  config,
  siteState,
  canvasSize,
  density,
  fittedZoom,
  fitSignal,
  controlsRef,
  onTagsUpdate,
}: TagProjectorProps) {
  const { camera } = useThree();
  const prevZoomRef = useRef<number>(fittedZoom);
  const prevFitSignalRef = useRef<number>(fitSignal);
  const lastEmitRef = useRef<number>(0);
  const scratchVec = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    if (
      Math.abs(prevZoomRef.current - fittedZoom) > 0.05 ||
      prevFitSignalRef.current !== fitSignal
    ) {
      camera.zoom = fittedZoom;
      camera.updateProjectionMatrix();
      if (prevFitSignalRef.current !== fitSignal && controlsRef.current) {
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
      prevZoomRef.current = fittedZoom;
      prevFitSignalRef.current = fitSignal;
    }
  }, [camera, fittedZoom, fitSignal, controlsRef]);

  useFrame(({ clock }) => {
    if (density === "off" || canvasSize.width <= 0 || canvasSize.height <= 0) {
      return;
    }
    const now = clock.getElapsedTime();
    if (now - lastEmitRef.current < 0.08) return;
    lastEmitRef.current = now;

    const zoneStatesById = new Map(siteState.zones.map((z) => [z.id, z]));
    const rawTags: ProjectedTagItem[] = [];

    const estSize = (text: string): { w: number; h: number } => {
      if (density === "minimal") return { w: 46, h: 22 };
      return { w: Math.min(240, Math.max(78, text.length * 6.8 + 18)), h: 24 };
    };

    for (const z of config.site.zones) {
      const state = zoneStatesById.get(z.id);
      const score = state?.risk.score ?? 0;
      const level = state?.risk.level ?? "LOW";
      const fullText = `${z.name} | Risk: ${score}`;
      const compactText = `${z.name} · ${score}`;
      const displayText = density === "full" ? fullText : compactText;
      const { w, h } = estSize(displayText);

      scratchVec.set(z.center.x, 3.1, z.center.z).project(camera);
      const sx = ((scratchVec.x + 1) / 2) * canvasSize.width;
      const sy = ((-scratchVec.y + 1) / 2) * canvasSize.height;
      rawTags.push({
        id: `zone-${z.id}`,
        kind: "zone",
        x: sx,
        y: sy,
        width: w,
        height: h,
        level,
        score,
        fullText,
        compactText,
      });
    }

    for (const w of siteState.workers) {
      const fullText = formatBadge(w);
      const compactText = `#${w.id} ${w.risk.score} ${w.risk.level}`;
      const displayText = density === "full" ? fullText : compactText;
      const { w: tw, h: th } = estSize(displayText);

      scratchVec.set(w.position.x, 2.5, w.position.z).project(camera);
      const sx = ((scratchVec.x + 1) / 2) * canvasSize.width;
      const sy = ((-scratchVec.y + 1) / 2) * canvasSize.height;
      rawTags.push({
        id: `worker-${w.id}`,
        kind: "worker",
        workerId: w.id,
        x: sx,
        y: sy,
        width: tw,
        height: th,
        level: w.risk.level,
        score: w.risk.score,
        fullText,
        compactText,
        fall: w.sensors.fall_detected,
        sos: w.sensors.sos_pressed,
      });
    }

    onTagsUpdate(
      clampAndDeoverlapTags(rawTags, canvasSize.width, canvasSize.height, 14)
    );
  });

  return null;
}

export function SiteScene({
  config,
  siteState,
  selectedWorkerId,
  onSelectWorker,
  onGroundWalk,
  onWorkerDragTeleport,
  onCanvasWidthChange,
}: SiteSceneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 960, height: 600 });
  const [draggingWorkerId, setDraggingWorkerId] = useState<string | null>(null);
  const [ping, setPing] = useState<{ x: number; z: number; at: number } | null>(
    null
  );
  const [labelOverride, setLabelOverride] =
    useState<LabelDensityOverride>("auto");
  const [fitSignal, setFitSignal] = useState(0);
  const [projectedTags, setProjectedTags] = useState<ProjectedTagItem[]>([]);

  const lastDragSentRef = useRef<number>(0);
  const controlsRef = useRef<ComponentRef<typeof OrbitControls>>(null);
  const webglSupported = useMemo(() => isWebGLAvailable(), []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = Math.round(entry.contentRect.width);
        const height = Math.round(entry.contentRect.height);
        setCanvasSize({ width, height });
        onCanvasWidthChange?.(width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onCanvasWidthChange]);

  useEffect(() => {
    if (!draggingWorkerId) return;
    const endDrag = () => setDraggingWorkerId(null);
    window.addEventListener("pointerup", endDrag);
    return () => window.removeEventListener("pointerup", endDrag);
  }, [draggingWorkerId]);

  const siteExtent = useMemo(
    () =>
      siteExtentFromBounds(
        config.site.bounds,
        config.site.scene.crane.mast_height
      ),
    [config.site.bounds, config.site.scene.crane.mast_height]
  );

  const fitted = useMemo(
    () => fitOrthographicZoom(canvasSize.width, canvasSize.height, siteExtent, 0.14),
    [canvasSize.width, canvasSize.height, siteExtent]
  );

  const labelDensity = useMemo(
    () => chooseLabelDensity(canvasSize.width, labelOverride),
    [canvasSize.width, labelOverride]
  );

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
      <div className="flex h-full items-center justify-center bg-surface-0 p-4 text-center text-body text-level-moderate-fg font-mono">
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
    <div ref={containerRef} className="relative h-full w-full">
      <SceneErrorBoundary>
        <Canvas
          shadows
          dpr={[1, MAX_CANVAS_DPR]}
          orthographic
          camera={{ position: [42, 42, 42], zoom: fitted.zoom, near: 0.1, far: 300 }}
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
            minZoom={fitted.minZoom}
            maxZoom={fitted.maxZoom}
            minPolarAngle={0.2}
            maxPolarAngle={Math.PI / 2 - 0.08}
            onChange={handleControlsChange}
          />

          <CameraAndTagProjector
            config={config}
            siteState={siteState}
            canvasSize={canvasSize}
            density={labelDensity}
            fittedZoom={fitted.zoom}
            fitSignal={fitSignal}
            controlsRef={controlsRef}
            onTagsUpdate={setProjectedTags}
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

      {labelDensity !== "off" && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {projectedTags.map((tag) => {
            const style = LEVEL_STYLES[tag.level];
            const isZone = tag.kind === "zone";
            const isElevated = tag.level === "HIGH" || tag.level === "CRITICAL";
            const isCritical = tag.level === "CRITICAL";
            const isSelected =
              tag.kind === "worker" && tag.workerId === selectedWorkerId;
            const borderClass = isZone
              ? isElevated
                ? style.borderClass
                : "border-amber-400"
              : style.borderClass;

            if (labelDensity === "minimal") {
              return (
                <button
                  key={tag.id}
                  type="button"
                  title={tag.fullText}
                  onClick={(e) => {
                    if (tag.kind === "worker" && tag.workerId) {
                      e.stopPropagation();
                      onSelectWorker(tag.workerId);
                    }
                  }}
                  style={{
                    transform: `translate3d(${tag.x}px, ${tag.y}px, 0) translate(-50%, -50%)`,
                  }}
                  className={`${
                    tag.kind === "worker" ? "pointer-events-auto cursor-pointer" : "pointer-events-none"
                  } absolute top-0 left-0 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] font-mono font-bold shadow ${style.bgClass} ${borderClass} ${style.textClass} ${
                    isSelected ? "ring-2 ring-accent" : ""
                  }`}
                >
                  <span
                    style={{ backgroundColor: style.hex }}
                    className="h-2 w-2 rounded-full"
                  />
                  <span>{tag.score}</span>
                </button>
              );
            }

            const text =
              labelDensity === "full" ? tag.fullText : tag.compactText;

            return (
              <div
                key={tag.id}
                style={{
                  transform: `translate3d(${tag.x}px, ${tag.y}px, 0) translate(-50%, -50%)`,
                }}
                className="pointer-events-none absolute top-0 left-0 flex flex-col items-center gap-0.5"
              >
                {tag.kind === "worker" && tag.workerId ? (
                  <button
                    type="button"
                    title={tag.fullText}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectWorker(tag.workerId!);
                    }}
                    className={`pointer-events-auto cursor-pointer whitespace-nowrap rounded border px-2 py-0.5 text-label font-mono font-semibold shadow ${style.bgClass} ${borderClass} ${style.textClass} ${
                      isCritical ? "animate-critical-pulse" : ""
                    } ${isSelected ? "ring-2 ring-accent scale-105" : ""}`}
                  >
                    {text}
                  </button>
                ) : (
                  <div
                    className={`whitespace-nowrap rounded border px-2 py-0.5 text-label font-mono font-semibold shadow ${style.bgClass} ${borderClass} ${style.textClass}`}
                  >
                    {text}
                  </div>
                )}

                {(tag.fall || tag.sos) && (
                  <div className="flex items-center gap-1">
                    {tag.fall && (
                      <span className="rounded bg-red-600 px-1.5 py-0.2 text-[10px] font-mono font-bold text-white shadow">
                        FALL
                      </span>
                    )}
                    {tag.sos && (
                      <span className="rounded bg-rose-600 px-1.5 py-0.2 text-[10px] font-mono font-bold text-white shadow animate-pulse">
                        SOS
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="absolute bottom-3 right-3 z-10 flex flex-wrap items-center gap-1.5">
        <div className="inline-flex items-center gap-1 rounded-control border border-border-subtle bg-slate-900/90 px-1.5 py-1 text-label backdrop-blur-sm">
          <Tag className="h-3.5 w-3.5 text-accent" />
          <label htmlFor="twin-label-density" className="sr-only">
            Label density
          </label>
          <select
            id="twin-label-density"
            value={labelOverride}
            onChange={(e) =>
              setLabelOverride(e.target.value as LabelDensityOverride)
            }
            className="bg-transparent text-xs text-text-primary focus:outline-none"
          >
            <option value="auto" className="bg-surface-1">
              Labels: Auto
            </option>
            <option value="full" className="bg-surface-1">
              Labels: Full
            </option>
            <option value="compact" className="bg-surface-1">
              Labels: Compact
            </option>
            <option value="off" className="bg-surface-1">
              Labels: Off
            </option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setFitSignal((n) => n + 1)}
          className="touch-target inline-flex items-center gap-1 rounded-control border border-border-subtle bg-slate-900/90 px-2.5 py-1 text-xs font-medium text-text-primary backdrop-blur-sm hover:border-accent"
        >
          <Maximize2 className="h-3.5 w-3.5 text-accent" />
          <span>Fit view</span>
        </button>
      </div>
    </div>
  );
}
