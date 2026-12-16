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
          <group key={idx} position={[stack.center.x, 0, stack.center.z]}>
            <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[sx, 0.2, sz]} />
              <meshStandardMaterial color="#78350f" roughness={0.9} />
            </mesh>
            <mesh position={[-sx * 0.22, 0.55, 0]} castShadow receiveShadow>
              <boxGeometry args={[sx * 0.42, 0.7, sz * 0.82]} />
              <meshStandardMaterial color="#d97706" roughness={0.75} />
            </mesh>
            <mesh position={[sx * 0.24, 0.48, 0]} castShadow receiveShadow>
              <boxGeometry args={[sx * 0.4, 0.56, sz * 0.78]} />
              <meshStandardMaterial color="#b45309" roughness={0.75} />
            </mesh>
          </group>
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

      <group position={[-18, 0, -14]} rotation={[0, 0.5, 0]}>
        {[-0.85, 0.85].map((tz, i) => (
          <mesh
            key={`track-${i}`}
            position={[0, 0.32, tz]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
          >
            <capsuleGeometry args={[0.28, 2.2, 4, 8]} />
            <meshStandardMaterial color="#1f2937" roughness={0.85} />
          </mesh>
        ))}
        <mesh position={[-0.2, 1.05, 0]} castShadow>
          <boxGeometry args={[1.9, 0.95, 1.5]} />
          <meshStandardMaterial color="#f59e0b" roughness={0.45} />
        </mesh>
        <mesh position={[0.45, 1.25, 0.42]} castShadow>
          <boxGeometry args={[0.75, 0.75, 0.55]} />
          <meshStandardMaterial color="#38bdf8" roughness={0.2} metalness={0.3} />
        </mesh>
        <mesh position={[1.35, 1.55, 0]} rotation={[0, 0, 0.55]} castShadow>
          <boxGeometry args={[2.1, 0.28, 0.28]} />
          <meshStandardMaterial color="#d97706" roughness={0.5} />
        </mesh>
        <mesh position={[2.3, 1.25, 0]} rotation={[0, 0, -0.75]} castShadow>
          <boxGeometry args={[1.5, 0.22, 0.22]} />
          <meshStandardMaterial color="#d97706" roughness={0.5} />
        </mesh>
        <mesh position={[2.65, 0.52, 0]} rotation={[0, 0, 0.4]} castShadow>
          <cylinderGeometry args={[0.28, 0.36, 0.6, 8]} />
          <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.5} />
        </mesh>
      </group>

      <group position={[10, 0, 20]} rotation={[0, -0.35, 0]}>
        {[
          [-1.3, -0.95],
          [-1.3, 0.95],
          [1.3, -0.95],
          [1.3, 0.95],
        ].map(([wx, wz], i) => (
          <mesh
            key={`wheel-${i}`}
            position={[wx, 0.45, wz]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
          >
            <cylinderGeometry args={[0.45, 0.45, 0.35, 12]} />
            <meshStandardMaterial color="#18181b" roughness={0.85} />
          </mesh>
        ))}
        <mesh position={[0, 0.72, 0]} castShadow>
          <boxGeometry args={[4.2, 0.35, 1.8]} />
          <meshStandardMaterial color="#334155" roughness={0.7} />
        </mesh>
        <mesh position={[1.45, 1.35, 0]} castShadow>
          <boxGeometry args={[1.2, 1.0, 1.7]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.45} />
        </mesh>
        <mesh position={[2.06, 1.48, 0]}>
          <boxGeometry args={[0.04, 0.55, 1.4]} />
          <meshStandardMaterial color="#38bdf8" roughness={0.2} metalness={0.3} />
        </mesh>
        <mesh position={[-0.75, 1.35, 0]} castShadow>
          <boxGeometry args={[2.6, 0.95, 1.85]} />
          <meshStandardMaterial color="#d97706" roughness={0.55} />
        </mesh>
      </group>

      {[
        [-10, 8],
        [-8, 8],
        [10, -4],
        [12, -4],
      ].map(([cx, cz], idx) => (
        <mesh key={`cone-${idx}`} position={[cx, 0.35, cz]} castShadow>
          <coneGeometry args={[0.22, 0.7, 10]} />
          <meshStandardMaterial color="#f97316" roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}
