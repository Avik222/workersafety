import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

import type { SceneBuildingConfig } from "../api/types";

interface BuildingProps {
  building: SceneBuildingConfig;
}

export function Building({ building }: BuildingProps) {
  const [width, depth] = building.size;
  const { floors, floor_height, columns_per_side, center } = building;
  const columnMeshRef = useRef<THREE.InstancedMesh>(null);

  const columnPositions = useMemo(() => {
    const positions: Array<[number, number]> = [];
    const count = Math.max(2, columns_per_side);
    const halfW = width / 2 - 0.35;
    const halfD = depth / 2 - 0.35;
    for (let ix = 0; ix < count; ix++) {
      for (let iz = 0; iz < count; iz++) {
        const isEdge = ix === 0 || ix === count - 1 || iz === 0 || iz === count - 1;
        if (!isEdge) continue;
        const x = -halfW + (ix / (count - 1)) * (halfW * 2);
        const z = -halfD + (iz / (count - 1)) * (halfD * 2);
        positions.push([x, z]);
      }
    }
    return positions;
  }, [width, depth, columns_per_side]);

  const totalHeight = floors * floor_height;
  const colGeometry = useMemo(
    () => new THREE.BoxGeometry(0.45, totalHeight, 0.45),
    [totalHeight]
  );
  const colMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#e2e8f0", roughness: 0.7 }),
    []
  );
  const slabGeometry = useMemo(
    () => new THREE.BoxGeometry(width, 0.28, depth),
    [width, depth]
  );
  const slabMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#f8fafc", roughness: 0.65 }),
    []
  );
  const holoMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#22d3ee",
        emissive: "#06b6d4",
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
      }),
    []
  );

  useEffect(() => {
    if (!columnMeshRef.current) return;
    const dummy = new THREE.Object3D();
    columnPositions.forEach(([x, z], idx) => {
      dummy.position.set(x, totalHeight / 2, z);
      dummy.updateMatrix();
      columnMeshRef.current!.setMatrixAt(idx, dummy.matrix);
    });
    columnMeshRef.current.instanceMatrix.needsUpdate = true;
  }, [columnPositions, totalHeight]);

  useEffect(() => {
    return () => {
      colGeometry.dispose();
      colMaterial.dispose();
      slabGeometry.dispose();
      slabMaterial.dispose();
      holoMaterial.dispose();
    };
  }, [colGeometry, colMaterial, slabGeometry, slabMaterial, holoMaterial]);

  return (
    <group position={[center.x, 0, center.z]}>
      <instancedMesh
        ref={columnMeshRef}
        args={[colGeometry, colMaterial, columnPositions.length]}
        castShadow
        receiveShadow
      />
      {Array.from({ length: floors + 1 }, (_, floorIdx) => (
        <mesh
          key={floorIdx}
          geometry={slabGeometry}
          material={slabMaterial}
          position={[0, floorIdx * floor_height + 0.14, 0]}
          castShadow
          receiveShadow
        />
      ))}
      <mesh
        position={[0, floor_height * 1.5, depth / 2 + 0.02]}
        material={holoMaterial}
      >
        <planeGeometry args={[width * 0.65, floor_height * 1.8]} />
      </mesh>
      <mesh
        position={[width / 2 + 0.02, floor_height * 2.5, 0]}
        rotation={[0, Math.PI / 2, 0]}
        material={holoMaterial}
      >
        <planeGeometry args={[depth * 0.65, floor_height * 1.6]} />
      </mesh>
    </group>
  );
}
