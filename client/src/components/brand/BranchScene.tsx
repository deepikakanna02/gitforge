import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PALETTE, StudioEnv, StudioLights, Chrome, Lacquer, Glass, Glow, GlassNode } from './three-kit';

/**
 * The home page's 3D subject: a commit tree rendered like a product shot.
 * A chrome trunk rises through space; a lacquered branch leaves it, collects two
 * commits (lit glass nodes) and merges back inside the brushed rings of the mark.
 * Light pulses travel the branch like commits on their way home.
 *
 * `step` (0–3) mirrors the hero's steps: share, branch, review, merge, and brightens that part.
 * `pointer` (-1..1) is where the tree leans. `still` rests everything for reduced motion.
 */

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
    const openFrom = trunk.getPointAt(0.52);
    const open = new THREE.CatmullRomCurve3([
      openFrom,
      new THREE.Vector3(openFrom.x - 0.8, openFrom.y + 0.35, openFrom.z - 0.6),
      new THREE.Vector3(-1.45, openFrom.y + 1.05, -0.9),
    ]);
    return { trunk, branch, open, join };
  }, []);

const TubeMesh: React.FC<{ curve: THREE.Curve<THREE.Vector3>; r: number; children: React.ReactNode }> = ({ curve, r, children }) => {
  const geo = useMemo(() => new THREE.TubeGeometry(curve, 220, r, 20, false), [curve, r]);
  return <mesh geometry={geo}>{children}</mesh>;
};

/** A commit node whose halo and core brighten when its step is active. */
const Commit: React.FC<{ at: THREE.Vector3; r?: number; core?: THREE.Color; level: React.MutableRefObject<number> }> = ({ at, r = 0.16, core = PALETTE.jade, level }) => {
  const halo = useRef<THREE.Sprite>(null);
  const coreMat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const target = level.current;
    if (halo.current) {
      const m = halo.current.material as THREE.SpriteMaterial;
      m.opacity = THREE.MathUtils.lerp(m.opacity, 0.25 + target * 0.7, 0.08);
      halo.current.scale.setScalar(THREE.MathUtils.lerp(halo.current.scale.x, r * (5 + target * 4), 0.08));
    }
    if (coreMat.current) coreMat.current.color.copy(core).multiplyScalar(0.6 + target * 0.8);
  });
  return <GlassNode position={at} r={r} core={core} glow={0.4} haloRef={halo} coreRef={coreMat} />;
};

/** Pulses of light riding the branch back to main. */
const Travellers: React.FC<{ curve: THREE.Curve<THREE.Vector3>; count: number; still?: boolean }> = ({ curve, count, still }) => {
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(({ clock }) => {
    refs.current.forEach((g, i) => {
      if (!g) return;
      const t = still ? (i + 0.5) / count : (clock.elapsedTime * 0.08 + i / count) % 1;
      g.position.copy(curve.getPointAt(t));
      g.scale.setScalar(0.5 + Math.sin(t * Math.PI) * 0.7);
    });
  });
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }}>
          <mesh><sphereGeometry args={[0.045, 16, 16]} /><meshBasicMaterial color={PALETTE.jade} toneMapped={false} /></mesh>
          <Glow size={0.5} opacity={0.85} />
        </group>
      ))}
    </>
  );
};

/** The mark's rings in brushed metal, turning around the merge commit. */
const Rings: React.FC<{ at: THREE.Vector3; level: React.MutableRefObject<number>; still?: boolean }> = ({ at, level, still }) => {
  const outer = useRef<THREE.Mesh>(null);
  const inner = useRef<THREE.Mesh>(null);
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (!still && outer.current && inner.current) {
      outer.current.rotation.x += dt * 0.35;
      outer.current.rotation.y += dt * 0.22;
      inner.current.rotation.y -= dt * 0.5;
      inner.current.rotation.z += dt * 0.3;
    }
    if (group.current) group.current.scale.setScalar(THREE.MathUtils.lerp(group.current.scale.x, 0.9 + level.current * 0.2, 0.08));
  });
  return (
    <group ref={group} position={at}>
      <mesh ref={outer}>
        <torusGeometry args={[0.58, 0.026, 24, 160, Math.PI * 1.7]} />
        <Chrome roughness={0.32} />
      </mesh>
      <mesh ref={inner} rotation={[0.6, 0, 0]}>
        <torusGeometry args={[0.36, 0.022, 24, 160, Math.PI * 1.6]} />
        <Chrome roughness={0.32} color={PALETTE.jade} />
      </mesh>
    </group>
  );
};

const Tree: React.FC<BranchSceneProps> = ({ step, pointer, still }) => {
  const root = useRef<THREE.Group>(null);
  const { trunk, branch, open, join } = useCurves();
  const branchMat = useRef<THREE.MeshPhysicalMaterial>(null);

  const share = useRef(0), branchLevel = useRef(0), review = useRef(0), merge = useRef(0), base = useRef(0);
  share.current = step === 0 ? 1 : 0;
  branchLevel.current = step === 1 ? 1 : 0;
  review.current = step === 2 ? 1 : 0;
  merge.current = step === 3 ? 1 : 0;

  useFrame(({ clock }, dt) => {
    const g = root.current;
    if (!g) return;
    const sway = still ? 0 : Math.sin(clock.elapsedTime * 0.12) * 0.35;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, -0.35 + sway + pointer.current.x * 0.35, 3, dt);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, 0.08 - pointer.current.y * 0.18, 3, dt);
    if (!still) g.position.y = Math.sin(clock.elapsedTime * 0.6) * 0.08;
    if (branchMat.current) {
      branchMat.current.emissiveIntensity = THREE.MathUtils.damp(branchMat.current.emissiveIntensity, 0.05 + branchLevel.current * 0.5, 4, dt);
    }
  });

  return (
    <group ref={root} rotation={[0.08, -0.35, 0.12]}>
      <TubeMesh curve={trunk} r={0.055}><Chrome /></TubeMesh>
      <TubeMesh curve={branch} r={0.05}><Lacquer materialRef={branchMat} emissive={PALETTE.jade} emissiveIntensity={0.05} /></TubeMesh>
      <TubeMesh curve={open} r={0.038}><Lacquer /></TubeMesh>

      <Commit at={trunk.getPointAt(0.04)} r={0.15} core={PALETTE.mist} level={share} />
      <Commit at={trunk.getPointAt(0.24)} r={0.12} core={PALETTE.mist} level={share} />
      <Commit at={branch.getPointAt(0.38)} level={review} />
      <Commit at={branch.getPointAt(0.62)} level={review} />
      <Commit at={trunk.getPointAt(0.52)} r={0.11} core={PALETTE.mist} level={base} />
      <Commit at={join} r={0.2} core={PALETTE.plum} level={merge} />
      <Commit at={trunk.getPointAt(0.96)} r={0.11} core={PALETTE.mist} level={base} />
      {/* The open branch ends on an empty glass ring: the next commit has not happened yet. */}
      <mesh position={open.getPointAt(1)}>
        <torusGeometry args={[0.12, 0.028, 16, 64]} />
        <Glass opacity={0.5} />
      </mesh>

      <Rings at={join} level={merge} still={still} />
      <Travellers curve={branch} count={5} still={still} />
    </group>
  );
};

const BranchScene: React.FC<BranchSceneProps> = (props) => (
  <Canvas
    camera={{ position: [0, 0, 9.4], fov: 38 }}
    dpr={[1, 2]}
    gl={{ antialias: true, alpha: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
    frameloop={props.still ? 'demand' : 'always'}
    aria-hidden
  >
    <StudioEnv intensity={0.9} />
    <StudioLights />
    <Tree {...props} />
  </Canvas>
);

export default BranchScene;
