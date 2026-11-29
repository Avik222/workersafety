import type { SceneConfig, SiteBounds } from "../api/types";

interface PropsItems {
  scene: SceneConfig;
  bounds: SiteBounds;
}

export function Props({ scene, bounds }: PropsItems) {
  const cabinX = bounds.x_max - 6;
  const cabinZ = bounds.z_max - 5;

  return (
    <group>
      {scene.material_stacks.map((stack, idx) => {
        const [sx, sy, sz] = stack.size;
        if (stack.kind === "pipes") {
          return (
            <group key={idx} position={[stack.center.x, 0, stack.center.z]}>
              {[-0.4, 0, 0.4].map((oz, pIdx) => (
                <mesh
                  key={pIdx}
                  position={[0, sy / 2, oz]}
                  rotation={[0, 0, Math.PI / 2]}
                  castShadow
                  receiveShadow
                >
                  <cylinderGeometry args={[0.24, 0.24, sx, 10]} />
                  <meshStandardMaterial color="#94a3b8" metalness={0.5} roughness={0.4} />
                </mesh>
              ))}
            </group>
          );
        }
        return (
          <mesh
            key={idx}
            position={[stack.center.x, sy / 2, stack.center.z]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[sx, sy, sz]} />
            <meshStandardMaterial color="#d97706" roughness={0.8} />
          </mesh>
        );
      })}

      {scene.light_poles.map((pole, idx) => (
        <group key={idx} position={[pole.x, 0, pole.z]}>
          <mesh position={[0, 4.5, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.16, 9, 8]} />
            <meshStandardMaterial color="#475569" metalness={0.4} />
          </mesh>
          <mesh position={[0, 9.1, 0]}>
            <boxGeometry args={[0.7, 0.25, 0.7]} />
            <meshStandardMaterial
              color="#fef08a"
              emissive="#fde047"
              emissiveIntensity={0.8}
            />
          </mesh>
        </group>
      ))}

      <group position={[cabinX, 0, cabinZ]}>
        <mesh position={[0, 1.4, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.5, 2.8, 3.4]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
        </mesh>
        <mesh position={[0, 2.9, 0]} castShadow>
          <boxGeometry args={[5.8, 0.2, 3.7]} />
          <meshStandardMaterial color="#334155" roughness={0.6} />
        </mesh>
        <mesh position={[0, 1.5, 1.72]}>
          <planeGeometry args={[2.2, 1.0]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0284c7"
            emissiveIntensity={0.3}
          />
        </mesh>
      </group>
    </group>
  );
}
