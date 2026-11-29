import { useEffect, useMemo, useRef } from "react";
import type { ThreeEvent } from "@react-three/fiber";
import * as THREE from "three";

import type { SiteBounds } from "../api/types";

interface GroundProps {
  bounds: SiteBounds;
  onGroundClick: (x: number, z: number) => void;
}

export function Ground({ bounds, onGroundClick }: GroundProps) {
  const width = bounds.x_max - bounds.x_min;
  const depth = bounds.z_max - bounds.z_min;
  const centerX = (bounds.x_min + bounds.x_max) / 2;
  const centerZ = (bounds.z_min + bounds.z_max) / 2;

  const postMeshRef = useRef<THREE.InstancedMesh>(null);
  const railMeshRef = useRef<THREE.InstancedMesh>(null);

  const { postTransforms, railTransforms } = useMemo(() => {
    const posts: Array<[number, number, number]> = [];
    const rails: Array<{ pos: [number, number, number]; rotY: number; len: number }> = [];
    const spacing = 4;

    const addEdge = (x1: number, z1: number, x2: number, z2: number) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const count = Math.max(1, Math.floor(len / spacing));
      const rotY = Math.atan2(dx, dz);
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        posts.push([x1 + dx * t, 0.65, z1 + dz * t]);
      }
      rails.push({ pos: [(x1 + x2) / 2, 0.95, (z1 + z2) / 2], rotY, len });
      rails.push({ pos: [(x1 + x2) / 2, 0.45, (z1 + z2) / 2], rotY, len });
    };

    addEdge(bounds.x_min, bounds.z_min, bounds.x_max, bounds.z_min);
    addEdge(bounds.x_max, bounds.z_min, bounds.x_max, bounds.z_max);
    addEdge(bounds.x_max, bounds.z_max, bounds.x_min, bounds.z_max);
    addEdge(bounds.x_min, bounds.z_max, bounds.x_min, bounds.z_min);

    return { postTransforms: posts, railTransforms: rails };
  }, [bounds.x_min, bounds.x_max, bounds.z_min, bounds.z_max]);

  const postGeometry = useMemo(() => new THREE.BoxGeometry(0.14, 1.3, 0.14), []);
  const railGeometry = useMemo(() => new THREE.BoxGeometry(0.08, 0.08, 1), []);
  const fenceMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#94a3b8", metalness: 0.3, roughness: 0.6 }),
    []
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    if (postMeshRef.current) {
      postTransforms.forEach((pos, idx) => {
        dummy.position.set(pos[0], pos[1], pos[2]);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        postMeshRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      postMeshRef.current.instanceMatrix.needsUpdate = true;
    }
    if (railMeshRef.current) {
      railTransforms.forEach((rail, idx) => {
        dummy.position.set(rail.pos[0], rail.pos[1], rail.pos[2]);
        dummy.rotation.set(0, rail.rotY, 0);
        dummy.scale.set(1, 1, rail.len);
        dummy.updateMatrix();
        railMeshRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      railMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [postTransforms, railTransforms]);

  useEffect(() => {
    return () => {
      postGeometry.dispose();
      railGeometry.dispose();
      fenceMaterial.dispose();
    };
  }, [postGeometry, railGeometry, fenceMaterial]);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onGroundClick(event.point.x, event.point.z);
  };

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[centerX, 0, centerZ]}
        receiveShadow
        onClick={handleClick}
      >
        <planeGeometry args={[width + 12, depth + 12]} />
        <meshStandardMaterial color="#e8f1f8" roughness={0.9} metalness={0.05} />
      </mesh>
      <gridHelper
        args={[Math.max(width, depth), Math.max(width, depth) / 2, "#cbd5e1", "#dbeafe"]}
        position={[centerX, 0.01, centerZ]}
      />
      <instancedMesh
        ref={postMeshRef}
        args={[postGeometry, fenceMaterial, postTransforms.length]}
        castShadow
      />
      <instancedMesh
        ref={railMeshRef}
        args={[railGeometry, fenceMaterial, railTransforms.length]}
        castShadow
      />
    </group>
  );
}
