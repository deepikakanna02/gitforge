import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Small 3D models for the home page's feature cards. Each one is a literal picture of its
 * feature built from simple geometry: stacked files, a branching tree, two lines merging,
 * people around a review, an issue target, a star. `active` (card hovered or focused)
 * makes the model open up; `still` (reduced motion) freezes it in its resting pose.
 * A canvas only renders while it is on screen.
 */

export type FeatureKind = 'repos' | 'branches' | 'pulls' | 'reviews' | 'issues' | 'stars';

const JADE = new THREE.Color('#34d399');
const JADE_DEEP = new THREE.Color('#0f9f6e');
const MIST = new THREE.Color('#d7efe9');
const PLUM = new THREE.Color('#c4a1ff');
const OCHRE = new THREE.Color('#f5c451');

interface SceneProps { active: React.MutableRefObject<boolean>; still: boolean }

const useEase = (active: React.MutableRefObject<boolean>) => {
  const v = useRef(0);
  useFrame((_, dt) => { v.current = THREE.MathUtils.damp(v.current, active.current ? 1 : 0, 6, dt); });
  return v;
};

const Spin: React.FC<SceneProps & { children: React.ReactNode; speed?: number; tilt?: number }> = ({ active, still, children, speed = 0.25, tilt = 0.35 }) => {
  const g = useRef<THREE.Group>(null);
  const e = useEase(active);
  useFrame((_, dt) => {
    if (!g.current) return;
    if (!still) g.current.rotation.y += dt * speed * (1 + e.current * 2.5);
    g.current.rotation.x = THREE.MathUtils.damp(g.current.rotation.x, tilt - e.current * 0.15, 4, dt);
  });
  return <group ref={g} rotation={[tilt, 0.6, 0]}>{children}</group>;
};

const Mat: React.FC<{ color: THREE.Color; glow?: number }> = ({ color, glow = 0.25 }) => (
  <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow} roughness={0.35} metalness={0.1} />
);

/** Repositories: a stack of files that fans open. */
const Repos: React.FC<SceneProps> = (p) => {
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const e = useEase(p.active);
  useFrame(() => {
    refs.current.forEach((m, i) => {
      if (!m) return;
      m.position.y = (i - 1) * (0.42 + e.current * 0.38);
      m.rotation.y = (i - 1) * e.current * 0.25;
    });
  });
  return (
    <Spin {...p} speed={0.2}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(el) => { refs.current[i] = el; }}>
          <boxGeometry args={[1.9, 0.22, 1.35]} />
          <Mat color={i === 2 ? JADE : i === 1 ? JADE_DEEP : MIST} glow={i === 2 ? 0.5 : 0.2} />
        </mesh>
      ))}
    </Spin>
  );
};

const tube = (pts: [number, number, number][], r: number) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), 64, r, 10, false);

/** Branches: a trunk with two branches growing off it. */
const Branches: React.FC<SceneProps> = (p) => {
  const geo = useMemo(() => ({
    trunk: tube([[0, -1.5, 0], [0.05, 0, 0], [0, 1.5, 0]], 0.07),
    a: tube([[0.02, -0.7, 0], [0.6, -0.2, 0.35], [0.95, 0.6, 0.5]], 0.055),
    b: tube([[0.02, 0.1, 0], [-0.55, 0.55, -0.3], [-0.85, 1.15, -0.45]], 0.055),
  }), []);
  const tips = useRef<THREE.Group>(null);
  const e = useEase(p.active);
  useFrame(() => { if (tips.current) tips.current.scale.setScalar(1 + e.current * 0.6); });
  return (
    <Spin {...p}>
      <mesh geometry={geo.trunk}><Mat color={MIST} /></mesh>
      <mesh geometry={geo.a}><Mat color={JADE_DEEP} glow={0.5} /></mesh>
      <mesh geometry={geo.b}><Mat color={JADE_DEEP} glow={0.5} /></mesh>
      <group ref={tips}>
        <mesh position={[0.95, 0.6, 0.5]}><sphereGeometry args={[0.15, 24, 24]} /><Mat color={JADE} glow={0.8} /></mesh>
        <mesh position={[-0.85, 1.15, -0.45]}><sphereGeometry args={[0.15, 24, 24]} /><Mat color={JADE} glow={0.8} /></mesh>
      </group>
    </Spin>
  );
};

/** Pull requests: a branch line curving back into main, an arrow showing the direction. */
const Pulls: React.FC<SceneProps> = (p) => {
  const geo = useMemo(() => ({
    main: tube([[-1.5, -0.9, 0], [0, -0.9, 0], [1.4, -0.9, 0]], 0.07),
    side: tube([[-1.3, 0.8, 0.2], [0, 0.85, 0.3], [0.7, 0.1, 0.15], [1.05, -0.85, 0]], 0.06),
  }), []);
  const dot = useRef<THREE.Mesh>(null);
  const curve = useMemo(() => new THREE.CatmullRomCurve3([[-1.3, 0.8, 0.2], [0, 0.85, 0.3], [0.7, 0.1, 0.15], [1.05, -0.85, 0]].map((q) => new THREE.Vector3(...(q as [number, number, number])))), []);
  const e = useEase(p.active);
  useFrame(({ clock }) => {
    if (!dot.current) return;
    const t = p.still ? 0.6 : (clock.elapsedTime * (0.25 + e.current * 0.5)) % 1;
    dot.current.position.copy(curve.getPointAt(t));
  });
  return (
    <Spin {...p} speed={0.15} tilt={0.25}>
      <mesh geometry={geo.main}><Mat color={MIST} /></mesh>
      <mesh geometry={geo.side}><Mat color={JADE_DEEP} glow={0.5} /></mesh>
      <mesh position={[1.62, -0.9, 0]} rotation={[0, 0, -Math.PI / 2]}><coneGeometry args={[0.2, 0.4, 24]} /><Mat color={MIST} /></mesh>
      <mesh position={[1.05, -0.9, 0]}><sphereGeometry args={[0.17, 24, 24]} /><Mat color={PLUM} glow={0.6} /></mesh>
      <mesh ref={dot}><sphereGeometry args={[0.1, 16, 16]} /><meshBasicMaterial color={JADE} toneMapped={false} /></mesh>
    </Spin>
  );
};

/** Live reviews: reviewers orbiting a change, a ring pulsing out as each reply lands. */
const Reviews: React.FC<SceneProps> = (p) => {
  const orbit = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Mesh>(null);
  const e = useEase(p.active);
  useFrame(({ clock }, dt) => {
    if (orbit.current && !p.still) orbit.current.rotation.y += dt * (0.5 + e.current * 1.2);
    if (ring.current) {
      const t = p.still ? 0.5 : (clock.elapsedTime * 0.7) % 1;
      ring.current.scale.setScalar(0.6 + t * 1.6);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.7;
    }
  });
  return (
    <group rotation={[0.45, 0, 0]}>
      <mesh><icosahedronGeometry args={[0.55, 1]} /><Mat color={JADE_DEEP} glow={0.45} /></mesh>
      <mesh ref={ring} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.8, 0.015, 8, 96]} />
        <meshBasicMaterial color={JADE} transparent opacity={0.6} toneMapped={false} />
      </mesh>
      <group ref={orbit}>
        {[0, 1, 2].map((i) => {
          const a = (i / 3) * Math.PI * 2;
          return (
            <mesh key={i} position={[Math.cos(a) * 1.35, Math.sin(a * 2) * 0.2, Math.sin(a) * 1.35]}>
              <sphereGeometry args={[0.22, 24, 24]} />
              <Mat color={i === 0 ? PLUM : MIST} glow={0.35} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
};

/** Issues: the open-issue mark in 3D, a ring around a dot. */
const Issues: React.FC<SceneProps> = (p) => {
  const dot = useRef<THREE.Mesh>(null);
  const e = useEase(p.active);
  useFrame(({ clock }) => {
    if (dot.current) dot.current.scale.setScalar(1 + e.current * 0.35 + (p.still ? 0 : Math.sin(clock.elapsedTime * 2.5) * 0.05));
  });
  return (
    <Spin {...p} speed={0.3} tilt={0.2}>
      <mesh><torusGeometry args={[1.05, 0.14, 24, 96]} /><Mat color={JADE} glow={0.45} /></mesh>
      <mesh ref={dot}><sphereGeometry args={[0.34, 32, 32]} /><Mat color={MIST} glow={0.3} /></mesh>
    </Spin>
  );
};

/** Stars and forks: an extruded star. */
const Stars: React.FC<SceneProps> = (p) => {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 1.15 : 0.5;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3 });
    g.center();
    return g;
  }, []);
  return (
    <Spin {...p} speed={0.45} tilt={0.15}>
      <mesh geometry={geo}><Mat color={OCHRE} glow={0.35} /></mesh>
    </Spin>
  );
};

const SCENES: Record<FeatureKind, React.FC<SceneProps>> = { repos: Repos, branches: Branches, pulls: Pulls, reviews: Reviews, issues: Issues, stars: Stars };

const FeatureScene: React.FC<{ kind: FeatureKind; active: boolean; still: boolean }> = ({ kind, active, still }) => {
  const wrap = useRef<HTMLDivElement>(null);
  const activeRef = useRef(active);
  activeRef.current = active;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const io = new IntersectionObserver(([en]) => setVisible(en.isIntersecting), { rootMargin: '100px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const Scene = SCENES[kind];
  return (
    <div ref={wrap} className="absolute inset-0">
      <Canvas
        camera={{ position: [0, 0, 4.1], fov: 40 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true }}
        frameloop={visible && !still ? 'always' : 'demand'}
        aria-hidden
      >
        <ambientLight intensity={0.5} />
        <directionalLight position={[3, 4, 5]} intensity={1.1} />
        <pointLight position={[-2, 1, 3]} intensity={5} distance={8} color={JADE} />
        <Scene active={activeRef} still={still} />
      </Canvas>
    </div>
  );
};

export default FeatureScene;
