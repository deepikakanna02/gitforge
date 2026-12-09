import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * The home page's 3D subject: a commit tree. A trunk rises through space, a branch leaves it,
 * collects two commits, and merges back inside the growth rings of the GitForge mark.
 * Small lights travel the branch like commits in flight.
 *
 * `step` (0–3) mirrors the hero's numbered steps: share, branch, review, merge. The matching
 * part of the tree brightens. `pointer` is a normalised (-1..1) pointer position the whole tree
 * leans toward. Colours are fixed because the hero panel is always dark.
 */

const JADE = new THREE.Color('#34d399');
const JADE_DEEP = new THREE.Color('#0f9f6e');
const MIST = new THREE.Color('#d7efe9');
const PLUM = new THREE.Color('#c4a1ff');

export interface BranchSceneProps {
  step: number;
  pointer: React.MutableRefObject<{ x: number; y: number }>;
  still?: boolean;
}

const useCurves = () =>
  useMemo(() => {
    const trunk = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.2, -3.2, 0),
      new THREE.Vector3(-0.15, -1.6, 0.1),
      new THREE.Vector3(0.1, 0, -0.1),
      new THREE.Vector3(-0.1, 1.6, 0),
      new THREE.Vector3(0.15, 3.1, 0.1),
    ]);
    const fork = trunk.getPointAt(0.24);
    const join = trunk.getPointAt(0.74);
    const branch = new THREE.CatmullRomCurve3([
      fork,
      new THREE.Vector3(fork.x + 0.9, fork.y + 0.45, fork.z + 0.5),
      new THREE.Vector3(1.55, -0.35, 0.95),
      new THREE.Vector3(1.6, 0.75, 0.8),
      new THREE.Vector3(join.x + 0.85, join.y - 0.45, join.z + 0.45),
      join,
    ]);
    // An open branch: work that has started but has not come back yet.
    const openFrom = trunk.getPointAt(0.52);
    const open = new THREE.CatmullRomCurve3([
      openFrom,
      new THREE.Vector3(openFrom.x - 0.8, openFrom.y + 0.35, openFrom.z - 0.6),
      new THREE.Vector3(-1.45, openFrom.y + 1.05, -0.9),
    ]);
    return { trunk, branch, open, fork, join };
  }, []);

const Tube: React.FC<{ curve: THREE.Curve<THREE.Vector3>; radius: number; color: THREE.Color; glow: React.MutableRefObject<number> }> = ({ curve, radius, color, glow }) => {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  const geo = useMemo(() => new THREE.TubeGeometry(curve, 160, radius, 12, false), [curve, radius]);
  useFrame(() => {
    if (mat.current) mat.current.emissiveIntensity = THREE.MathUtils.lerp(mat.current.emissiveIntensity, glow.current, 0.08);
  });
  return (
    <mesh geometry={geo}>
      <meshStandardMaterial ref={mat} color={color} emissive={color} emissiveIntensity={0.3} roughness={0.35} metalness={0.1} />
    </mesh>
  );
};

const Node: React.FC<{ at: THREE.Vector3; r?: number; color: THREE.Color; glow: React.MutableRefObject<number>; pulse?: boolean }> = ({ at, r = 0.13, color, glow, pulse }) => {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (!mat.current || !mesh.current) return;
    mat.current.emissiveIntensity = THREE.MathUtils.lerp(mat.current.emissiveIntensity, glow.current * 1.4, 0.08);
    const s = pulse && glow.current > 0.9 ? 1 + Math.sin(clock.elapsedTime * 4) * 0.12 : 1;
    mesh.current.scale.setScalar(THREE.MathUtils.lerp(mesh.current.scale.x, s, 0.15));
  });
  return (
    <mesh ref={mesh} position={at}>
      <sphereGeometry args={[r, 32, 32]} />
      <meshStandardMaterial ref={mat} color={color} emissive={color} emissiveIntensity={0.4} roughness={0.25} />
    </mesh>
  );
};

/** Lights travelling along the branch: commits on their way back to main. */
const Travellers: React.FC<{ curve: THREE.Curve<THREE.Vector3>; count: number; still?: boolean }> = ({ curve, count, still }) => {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    refs.current.forEach((m, i) => {
      if (!m) return;
      const t = still ? (i + 0.5) / count : (clock.elapsedTime * 0.09 + i / count) % 1;
      m.position.copy(curve.getPointAt(t));
      m.scale.setScalar(0.6 + Math.sin(t * Math.PI) * 0.6);
    });
  });
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }}>
          <sphereGeometry args={[0.05, 16, 16]} />
          <meshBasicMaterial color={JADE} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
};

/** The GitForge mark's growth rings, in 3D, turning around the merge commit. */
const Rings: React.FC<{ at: THREE.Vector3; glow: React.MutableRefObject<number>; still?: boolean }> = ({ at, glow, still }) => {
  const outer = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!still && outer.current && inner.current) {
      outer.current.rotation.x += dt * 0.5;
      outer.current.rotation.y += dt * 0.3;
      inner.current.rotation.y -= dt * 0.7;
      inner.current.rotation.z += dt * 0.4;
    }
    if (group.current) group.current.scale.setScalar(THREE.MathUtils.lerp(group.current.scale.x, 0.85 + glow.current * 0.3, 0.08));
  });
  return (
    <group ref={group} position={at}>
      <mesh ref={outer}>
        <torusGeometry args={[0.55, 0.022, 16, 96, Math.PI * 1.7]} />
        <meshStandardMaterial color={MIST} emissive={JADE} emissiveIntensity={0.6} roughness={0.3} />
      </mesh>
      <mesh ref={inner} rotation={[0.6, 0, 0]}>
        <torusGeometry args={[0.33, 0.02, 16, 96, Math.PI * 1.6]} />
        <meshStandardMaterial color={MIST} emissive={JADE} emissiveIntensity={0.6} roughness={0.3} />
      </mesh>
    </group>
  );
};

const Tree: React.FC<BranchSceneProps> = ({ step, pointer, still }) => {
  const root = useRef<THREE.Group>(null);
  const { trunk, branch, open, join } = useCurves();

  // Each step owns a glow target; the materials ease toward it every frame.
  const share = useRef(0.4), branchGlow = useRef(0.4), review = useRef(0.4), merge = useRef(0.4), base = useRef(0.25);
  share.current = step === 0 ? 1.2 : 0.35;
  branchGlow.current = step === 1 ? 1.3 : 0.45;
  review.current = step === 2 ? 1.3 : 0.4;
  merge.current = step === 3 ? 1.3 : 0.4;

  useFrame(({ clock }, dt) => {
    const g = root.current;
    if (!g) return;
    const spin = still ? 0 : clock.elapsedTime * 0.12;
    const ty = -0.35 + pointer.current.x * 0.35;
    const tx = 0.08 + pointer.current.y * -0.18;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, ty + Math.sin(spin) * 0.35, 3, dt);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, tx, 3, dt);
    if (!still) g.position.y = Math.sin(clock.elapsedTime * 0.6) * 0.08;
  });

  return (
    <group ref={root} rotation={[0.08, -0.35, 0.12]}>
      <Tube curve={trunk} radius={0.05} color={MIST} glow={base} />
      <Tube curve={branch} radius={0.045} color={JADE_DEEP} glow={branchGlow} />
      <Tube curve={open} radius={0.035} color={JADE_DEEP} glow={base} />

      <Node at={trunk.getPointAt(0.04)} color={MIST} glow={share} pulse />
      <Node at={trunk.getPointAt(0.24)} color={MIST} glow={share} r={0.11} />
      <Node at={branch.getPointAt(0.38)} color={JADE} glow={review} pulse />
      <Node at={branch.getPointAt(0.62)} color={JADE} glow={review} pulse />
      <Node at={trunk.getPointAt(0.52)} color={MIST} glow={base} r={0.1} />
      <Node at={join} color={PLUM} glow={merge} r={0.17} pulse />
      <Node at={trunk.getPointAt(0.96)} color={MIST} glow={base} r={0.1} />
      {/* The open branch ends on a hollow node: the next commit has not happened yet. */}
      <mesh position={open.getPointAt(1)}>
        <torusGeometry args={[0.11, 0.025, 12, 48]} />
        <meshStandardMaterial color={JADE} emissive={JADE} emissiveIntensity={0.5} />
      </mesh>

      <Rings at={join} glow={merge} still={still} />
      <Travellers curve={branch} count={5} still={still} />
    </group>
  );
};

const BranchScene: React.FC<BranchSceneProps> = (props) => (
  <Canvas
    camera={{ position: [0, 0, 9.4], fov: 38 }}
    dpr={[1, 2]}
    gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    frameloop={props.still ? 'demand' : 'always'}
    aria-hidden
  >
    <ambientLight intensity={0.45} />
    <directionalLight position={[3, 4, 5]} intensity={1.1} />
    <pointLight position={[1.8, 0.2, 2]} intensity={6} distance={6} color={JADE} />
    <pointLight position={[-2, 2, -1]} intensity={3} distance={6} color={'#7dd3fc'} />
    <Tree {...props} />
  </Canvas>
);

export default BranchScene;
