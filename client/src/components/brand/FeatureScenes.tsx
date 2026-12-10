import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PALETTE, StudioEnv, StudioLights, Chrome, Lacquer, Graphite, Glass, Gold, Glow, GlassNode, ContactShadow } from './three-kit';

/**
 * 3D models for the home page's feature cards, built as small product renders:
 * studio reflections, physical materials (chrome, lacquer, graphite, glass, gold),
 * lit cores with soft halos, and a contact shadow. `active` (card hovered or focused)
 * opens the model up; `still` (reduced motion) rests it. A canvas renders only on screen.
 */

export type FeatureKind = 'repos' | 'branches' | 'pulls' | 'reviews' | 'issues' | 'stars';

interface SceneProps { active: React.MutableRefObject<boolean>; still: boolean }

const useEase = (active: React.MutableRefObject<boolean>) => {
  const v = useRef(0);
  useFrame((_, dt) => { v.current = THREE.MathUtils.damp(v.current, active.current ? 1 : 0, 5, dt); });
  return v;
};

/** Slow turntable plus a gentle float; turns faster and lifts when the card is active. */
const Turntable: React.FC<SceneProps & { children: React.ReactNode; speed?: number; tilt?: number; yaw?: number; rock?: number }> = ({ active, still, children, speed = 0.18, tilt = 0.32, yaw = 0.6, rock }) => {
  const g = useRef<THREE.Group>(null);
  const e = useEase(active);
  useFrame(({ clock }, dt) => {
    if (!g.current) return;
    if (rock !== undefined) g.current.rotation.y = yaw + (still ? 0 : Math.sin(clock.elapsedTime * speed * 3) * rock) + e.current * 0.25;
    else if (!still) g.current.rotation.y += dt * speed * (1 + e.current * 2);
    g.current.rotation.x = THREE.MathUtils.damp(g.current.rotation.x, tilt - e.current * 0.1, 4, dt);
    g.current.position.y = (still ? 0 : Math.sin(clock.elapsedTime * 0.9) * 0.05) + e.current * 0.08;
  });
  return <group ref={g} rotation={[tilt, yaw, 0]}>{children}</group>;
};

const tube = (pts: [number, number, number][], r: number, seg = 96) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(PR_PATH.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.5), seg, r, 20, false);

/** Repositories: three rounded slabs, a frosted glass tile on top with lines of text, status lights along each edge. */
const Repos: React.FC<SceneProps> = (p) => {
  const slab = useMemo(() => new RoundedBoxGeometry(2.1, 0.2, 1.45, 4, 0.07), []);
  const line = useMemo(() => new RoundedBoxGeometry(1, 0.025, 0.07, 2, 0.012), []);
  const refs = useRef<(THREE.Group | null)[]>([]);
  const leds = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const e = useEase(p.active);
  useFrame(({ clock }) => {
    refs.current.forEach((m, i) => {
      if (!m) return;
      m.position.y = (i - 1) * (0.34 + e.current * 0.3);
      m.rotation.y = (i - 1) * e.current * 0.18;
    });
    leds.current.forEach((m, i) => {
      if (m) m.color.copy(PALETTE.jade).multiplyScalar(0.55 + e.current * 0.6 + (p.still ? 0 : Math.sin(clock.elapsedTime * 2 + i) * 0.15));
    });
  });
  return (
    <>
      <Turntable {...p} yaw={0.7}>
        {[0, 1, 2].map((i) => (
          <group key={i} ref={(el) => { refs.current[i] = el; }}>
            <mesh geometry={slab}>{i === 2 ? <Glass tint={PALETTE.jade} opacity={0.42} /> : <Graphite />}</mesh>
            {/* status light along the front edge */}
            <mesh position={[-0.55, 0, 0.73]}>
              <boxGeometry args={[0.6, 0.03, 0.01]} />
              <meshBasicMaterial ref={(el) => { leds.current[i] = el; }} color={PALETTE.jade} toneMapped={false} />
            </mesh>
            {i === 2 && [0, 1, 2].map((l) => (
              <mesh key={l} geometry={line} position={[-0.35 + (l === 2 ? -0.2 : 0), 0.115, -0.35 + l * 0.22]} scale={[l === 2 ? 0.6 : 1, 1, 1]}>
                <meshStandardMaterial color={PALETTE.mist} emissive={PALETTE.mist} emissiveIntensity={0.25} roughness={0.4} />
              </mesh>
            ))}
          </group>
        ))}
      </Turntable>
      <ContactShadow y={-1.05} width={3.2} depth={2} />
    </>
  );
};

/** Branches: a chrome trunk, lacquered branches, a lit glass commit at every tip. */
const Branches: React.FC<SceneProps> = (p) => {
  const geo = useMemo(() => ({
    trunk: tube([[0, -1.3, 0], [0.06, -0.3, 0.02], [-0.04, 0.6, 0], [0, 1.35, 0]], 0.06),
    a: tube([[0.02, -0.6, 0.01], [0.38, -0.32, 0.22], [0.72, 0.05, 0.4], [0.9, 0.55, 0.5]], 0.045),
    b: tube([[0, 0.15, 0], [-0.35, 0.42, -0.2], [-0.62, 0.8, -0.38], [-0.78, 1.15, -0.46]], 0.045),
  }), []);
  const halos = useRef<(THREE.Sprite | null)[]>([]);
  const e = useEase(p.active);
  useFrame(() => halos.current.forEach((h) => h && h.scale.setScalar(0.9 + e.current * 0.7)));
  return (
    <>
      <Turntable {...p} speed={0.22} tilt={0.12} yaw={0.3} rock={0.6}>
        <group scale={0.82} position={[0, -0.2, 0]}>
        <mesh geometry={geo.trunk}><Chrome /></mesh>
        <mesh geometry={geo.a}><Lacquer /></mesh>
        <mesh geometry={geo.b}><Lacquer /></mesh>
        <GlassNode position={[0, -1.3, 0]} r={0.13} core={PALETTE.mist} glow={0.35} />
        <GlassNode position={[0, 1.35, 0]} r={0.13} core={PALETTE.mist} glow={0.35} />
        <GlassNode position={[0.9, 0.55, 0.5]} r={0.16} haloRef={(el) => { halos.current[0] = el; }} />
        <GlassNode position={[-0.78, 1.15, -0.46]} r={0.16} haloRef={(el) => { halos.current[1] = el; }} />
        </group>
      </Turntable>
      <ContactShadow y={-1.4} width={2.2} depth={1.4} />
    </>
  );
};

const PR_PATH: [number, number, number][] = [[-1.35, 0.75, 0.25], [-0.3, 0.82, 0.35], [0.45, 0.35, 0.2], [0.8, -0.55, 0]];

/** Pull requests: a lacquered branch curving down into a chrome main line, a lit commit riding it home. */
const Pulls: React.FC<SceneProps> = (p) => {
  const geo = useMemo(() => ({
    main: tube([[-1.6, -0.55, 0], [0, -0.55, 0], [1.25, -0.55, 0]], 0.065),
    side: tube(PR_PATH, 0.05),
  }), []);
  const curve = useMemo(() => new THREE.CatmullRomCurve3(PR_PATH.map((q) => new THREE.Vector3(...q))), []);
  const rider = useRef<THREE.Group>(null);
  const trail = useRef<(THREE.Sprite | null)[]>([]);
  const e = useEase(p.active);
  useFrame(({ clock }) => {
    const t = p.still ? 0.55 : (clock.elapsedTime * (0.22 + e.current * 0.4)) % 1;
    rider.current?.position.copy(curve.getPointAt(t));
    trail.current.forEach((s, i) => { if (s) s.position.copy(curve.getPointAt(Math.max(0, t - (i + 1) * 0.035))); });
  });
  return (
    <>
      <Turntable {...p} speed={0.15} tilt={0.22} yaw={-0.25} rock={0.35}>
        <mesh geometry={geo.main}><Chrome /></mesh>
        <mesh geometry={geo.side}><Lacquer /></mesh>
        <mesh position={[1.42, -0.55, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.16, 0.36, 48]} />
          <Chrome />
        </mesh>
        <GlassNode position={[-1.35, 0.75, 0.25]} r={0.14} glow={0.4} />
        <GlassNode position={[0.8, -0.55, 0]} r={0.19} core={PALETTE.plum} glow={0.8} />
        <group ref={rider}>
          <mesh><sphereGeometry args={[0.06, 24, 24]} /><meshBasicMaterial color={PALETTE.jade} toneMapped={false} /></mesh>
          <Glow size={0.55} opacity={0.9} />
        </group>
        {[0, 1, 2, 3].map((i) => <Glow key={i} ref={(el) => { trail.current[i] = el; }} size={0.35 - i * 0.06} opacity={0.5 - i * 0.1} />)}
      </Turntable>
      <ContactShadow y={-1.25} width={3.4} depth={1.4} />
    </>
  );
};

/** Live reviews: message cards orbiting a lit glass change; a ring pulses out with each reply. */
const Reviews: React.FC<SceneProps> = (p) => {
  const card = useMemo(() => new RoundedBoxGeometry(0.62, 0.4, 0.06, 3, 0.05), []);
  const line = useMemo(() => new RoundedBoxGeometry(0.36, 0.035, 0.012, 2, 0.015), []);
  const orbit = useRef<THREE.Group>(null);
  const cards = useRef<(THREE.Group | null)[]>([]);
  const ring = useRef<THREE.Mesh>(null);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const e = useEase(p.active);
  useFrame(({ clock, camera }, dt) => {
    if (orbit.current && !p.still) orbit.current.rotation.y += dt * (0.35 + e.current * 0.8);
    // Cards keep facing the viewer as they orbit, like notes held up to read.
    if (orbit.current) {
      const inv = orbit.current.getWorldQuaternion(tmpQ).invert();
      cards.current.forEach((c) => c && c.quaternion.copy(inv).multiply(camera.quaternion));
    }
    if (ring.current) {
      const t = p.still ? 0.4 : (clock.elapsedTime * 0.55) % 1;
      ring.current.scale.setScalar(0.5 + t * 1.5);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.6;
    }
  });
  const accents = [PALETTE.jade, PALETTE.plum, PALETTE.mist];
  return (
    <>
      <group rotation={[0.28, 0, 0]}>
        <GlassNode r={0.5} glow={0.9} />
        <mesh ref={ring} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.75, 0.01, 8, 128]} />
          <meshBasicMaterial color={PALETTE.jade} transparent opacity={0.5} toneMapped={false} />
        </mesh>
        <group ref={orbit}>
          {[0, 1, 2].map((i) => {
            const a = (i / 3) * Math.PI * 2;
            return (
              <group key={i} position={[Math.cos(a) * 1.4, (i - 1) * 0.22, Math.sin(a) * 1.4]} ref={(el) => { cards.current[i] = el; }}>
                <mesh geometry={card}><Graphite /></mesh>
                <mesh position={[-0.22, 0.1, 0.035]}><circleGeometry args={[0.05, 24]} /><meshBasicMaterial color={accents[i]} toneMapped={false} /></mesh>
                <mesh geometry={line} position={[0.04, 0.1, 0.036]}><meshBasicMaterial color={PALETTE.mist} /></mesh>
                <mesh geometry={line} position={[-0.03, -0.02, 0.036]} scale={[1.2, 1, 1]}><meshBasicMaterial color={'#7d918c'} /></mesh>
                <mesh geometry={line} position={[-0.08, -0.11, 0.036]} scale={[0.9, 1, 1]}><meshBasicMaterial color={'#7d918c'} /></mesh>
              </group>
            );
          })}
        </group>
      </group>
      <ContactShadow y={-1.15} width={3.2} depth={1.6} opacity={0.45} />
    </>
  );
};

/** Issues: the open-issue mark as an object, a lacquered ring around a lit glass dot. */
const Issues: React.FC<SceneProps> = (p) => {
  const ring = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Sprite>(null);
  const e = useEase(p.active);
  useFrame(({ clock }, dt) => {
    if (ring.current && !p.still) ring.current.rotation.z += dt * (0.2 + e.current * 0.8);
    if (halo.current) halo.current.scale.setScalar(1.6 + e.current * 0.9 + (p.still ? 0 : Math.sin(clock.elapsedTime * 2.2) * 0.12));
  });
  return (
    <>
      <Turntable {...p} speed={0.16} tilt={0.18} yaw={0.5}>
        <group ref={ring}>
          <mesh><torusGeometry args={[0.95, 0.13, 48, 160]} /><Lacquer color={PALETTE.jadeDeep} /></mesh>
          {/* a fine chrome bezel on the inner edge */}
          <mesh><torusGeometry args={[0.8, 0.018, 16, 160]} /><Chrome /></mesh>
        </group>
        <GlassNode r={0.32} glow={0} />
        <Glow ref={halo} size={1.6} opacity={0.8} />
      </Turntable>
      <ContactShadow y={-1.3} width={2.6} depth={1.2} />
    </>
  );
};

/** Stars and forks: a bevelled gold star, polished. */
const Stars: React.FC<SceneProps> = (p) => {
  const geo = useMemo(() => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 1.05 : 0.46;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 8, curveSegments: 1 });
    g.center();
    g.computeVertexNormals();
    return g;
  }, []);
  const e = useEase(p.active);
  const halo = useRef<THREE.Sprite>(null);
  useFrame(() => { if (halo.current) (halo.current.material as THREE.SpriteMaterial).opacity = 0.18 + e.current * 0.3; });
  return (
    <>
      <Turntable {...p} speed={0.4} tilt={0.1} yaw={0.4}>
        <mesh geometry={geo}><Gold /></mesh>
      </Turntable>
      <Glow ref={halo} color={PALETTE.gold} size={3} opacity={0.18} position={[0, 0, -0.6]} />
      <ContactShadow y={-1.3} width={2.2} depth={1} opacity={0.5} />
    </>
  );
};

const SCENES: Record<FeatureKind, React.FC<SceneProps>> = { repos: Repos, branches: Branches, pulls: Pulls, reviews: Reviews, issues: Issues, stars: Stars };

const FeatureScene: React.FC<{ kind: FeatureKind; active: boolean; still: boolean; zoom?: number }> = ({ kind, active, still, zoom = 4.3 }) => {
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
        camera={{ position: [0, 0.35, zoom], fov: 38 }}
        dpr={[1, 2]}
        gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
        frameloop={visible && !still ? 'always' : 'demand'}
        aria-hidden
      >
        <StudioEnv intensity={0.9} />
        <StudioLights />
        <Scene active={activeRef} still={still} />
      </Canvas>
    </div>
  );
};

export default FeatureScene;
