import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import type { SceneScaffoldingConfig } from "../api/types";

interface ScaffoldingProps {
  scaffolding: SceneScaffoldingConfig;
  floorHeight: number;
}

export function Scaffolding({ scaffolding, floorHeight }: ScaffoldingProps) {
  const { center, length, levels } = scaffolding;
  const totalHeight = levels * floorHeight;
  const width = 1.6;

  const poleRef = useRef<THREE.InstancedMesh>(null);
  const deckRef = useRef<THREE.InstancedMesh>(null);

  const polePositions = useMemo(() => {
    const positions: Array<[number, number]> = [];
    const bays = Math.max(2, Math.floor(length / 2.5));
    for (let i = 0; i <= bays; i++) {
      const z = -length / 2 + (i / bays) * length;
      positions.push([-width / 2, z]);
      positions.push([width / 2, z]);
    }
    return positions;
  }, [length]);

  const poleGeo = useMemo(
    () => new THREE.CylinderGeometry(0.06, 0.06, totalHeight, 6),
    [totalHeight]
  );
  const poleMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#64748b", metalness: 0.4, roughness: 0.5 }),
    []
  );
  const deckGeo = useMemo(
    () => new THREE.BoxGeometry(width, 0.1, length),
    [length]
  );
  const deckMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.8 }),
    []
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (poleRef.current) {
      polePositions.forEach(([x, z], idx) => {
        dummy.position.set(x, totalHeight / 2, z);
        dummy.updateMatrix();
        poleRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      poleRef.current.instanceMatrix.needsUpdate = true;
    }
    if (deckRef.current) {
      for (let lvl = 1; lvl <= levels; lvl++) {
        dummy.position.set(0, lvl * floorHeight - 0.15, 0);
        dummy.updateMatrix();
        deckRef.current.setMatrixAt(lvl - 1, dummy.matrix);
      }
      deckRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [polePositions, levels, floorHeight, totalHeight]);

  useEffect(() => {
    return () => {
      poleGeo.dispose();
      poleMat.dispose();
      deckGeo.dispose();
      deckMat.dispose();
    };
  }, [poleGeo, poleMat, deckGeo, deckMat]);

  return (
    <group position={[center.x, 0, center.z]}>
      <instancedMesh
        ref={poleRef}
        args={[poleGeo, poleMat, polePositions.length]}
        castShadow
      />
      <instancedMesh
        ref={deckRef}
        args={[deckGeo, deckMat, levels]}
        castShadow
        receiveShadow
      />
    </group>
  );
}
