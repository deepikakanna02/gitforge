import React, { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * Shared look for every 3D model on the site: a studio environment for reflections,
 * a handful of physical materials (chrome, lacquer, graphite, glass, gold), a soft
 * additive glow sprite for lit cores, and a blurred contact shadow.
 */

export const PALETTE = {
  jade: new THREE.Color('#34d399'),
  jadeDeep: new THREE.Color('#0d8a5f'),
  mist: new THREE.Color('#e6f2ef'),
  plum: new THREE.Color('#b794ff'),
  gold: new THREE.Color('#f2c14e'),
  graphite: new THREE.Color('#1a2321'),
};

/** Studio reflections from three's RoomEnvironment, prefiltered once per canvas. */
export const StudioEnv: React.FC<{ intensity?: number }> = ({ intensity = 1 }) => {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.035).texture;
    scene.environment = env;
    scene.environmentIntensity = intensity;
    return () => { scene.environment = null; env.dispose(); pmrem.dispose(); };
  }, [gl, scene, intensity]);
  return null;
};

type MatProps = Partial<THREE.MeshPhysicalMaterialParameters> & { materialRef?: React.Ref<THREE.MeshPhysicalMaterial> };

export const Chrome: React.FC<MatProps> = ({ materialRef, ...p }) => (
  <meshPhysicalMaterial ref={materialRef} color={PALETTE.mist} metalness={1} roughness={0.16} clearcoat={0.6} clearcoatRoughness={0.1} {...p} />
);

export const Lacquer: React.FC<MatProps & { color?: THREE.Color }> = ({ materialRef, color = PALETTE.jadeDeep, ...p }) => (
  <meshPhysicalMaterial ref={materialRef} color={color} metalness={0.15} roughness={0.32} clearcoat={1} clearcoatRoughness={0.08} sheen={0.3} sheenColor={PALETTE.jade} {...p} />
);

export const Graphite: React.FC<MatProps> = ({ materialRef, ...p }) => (
  <meshPhysicalMaterial ref={materialRef} color={PALETTE.graphite} metalness={0.65} roughness={0.38} clearcoat={0.8} clearcoatRoughness={0.25} {...p} />
);

/** Glass without a transmission pass: clear, reflective, see-through. Cheap enough for many canvases. */
export const Glass: React.FC<MatProps & { tint?: THREE.Color }> = ({ materialRef, tint = PALETTE.mist, ...p }) => (
  <meshPhysicalMaterial
    ref={materialRef}
    color={tint}
    metalness={0}
    roughness={0.04}
    clearcoat={1}
    clearcoatRoughness={0.02}
    transparent
    opacity={0.28}
    depthWrite={false}
    envMapIntensity={1.6}
    {...p}
  />
);

export const Gold: React.FC<MatProps> = ({ materialRef, ...p }) => (
  <meshPhysicalMaterial ref={materialRef} color={PALETTE.gold} metalness={1} roughness={0.22} clearcoat={0.4} {...p} />
);

let glowTex: THREE.Texture | null = null;
const glowTexture = () => {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
};

/** A soft halo around a lit point. Additive, so overlapping glows read as light, not paint. */
export const Glow = React.forwardRef<THREE.Sprite, { color?: THREE.Color; size?: number; opacity?: number; position?: [number, number, number] | THREE.Vector3 }>(
  ({ color = PALETTE.jade, size = 0.8, opacity = 0.75, position }, ref) => {
    const map = useMemo(glowTexture, []);
    return (
      <sprite ref={ref} position={position as THREE.Vector3} scale={[size, size, size]}>
        <spriteMaterial map={map} color={color} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
    );
  },
);
Glow.displayName = 'Glow';

/** A lit core inside a glass shell: the house style for commits and nodes. */
export const GlassNode: React.FC<{
  position?: THREE.Vector3 | [number, number, number];
  r?: number;
  core?: THREE.Color;
  glow?: number;
  coreRef?: React.Ref<THREE.MeshBasicMaterial>;
  haloRef?: React.Ref<THREE.Sprite>;
}> = ({ position, r = 0.16, core = PALETTE.jade, glow = 0.7, coreRef, haloRef }) => (
  <group position={position as THREE.Vector3}>
    <mesh>
      <sphereGeometry args={[r, 48, 48]} />
      <Glass />
    </mesh>
    <mesh>
      <sphereGeometry args={[r * 0.45, 24, 24]} />
      <meshBasicMaterial ref={coreRef} color={core} toneMapped={false} />
    </mesh>
    <Glow ref={haloRef} color={core} size={r * 6} opacity={glow} />
  </group>
);

let shadowTex: THREE.Texture | null = null;
const shadowTexture = () => {
  if (shadowTex) return shadowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.35)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  shadowTex = new THREE.CanvasTexture(c);
  return shadowTex;
};

/** A soft blurred shadow on an invisible floor, so models sit somewhere instead of floating in a void. */
export const ContactShadow: React.FC<{ y?: number; width?: number; depth?: number; opacity?: number }> = ({ y = -1.2, width = 3, depth = 1.6, opacity = 0.6 }) => {
  const map = useMemo(shadowTexture, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]}>
      <planeGeometry args={[width, depth]} />
      <meshBasicMaterial map={map} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
};

/** Key, fill and a jade rim: the same light on every model. */
export const StudioLights: React.FC = () => (
  <>
    <ambientLight intensity={0.15} />
    <directionalLight position={[3, 5, 4]} intensity={1.4} />
    <directionalLight position={[-4, 1, -2]} intensity={0.5} color={'#9fe8d0'} />
    <pointLight position={[-2.6, 0.4, -2]} intensity={6} distance={8} color={PALETTE.jade} />
  </>
);
