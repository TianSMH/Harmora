import * as THREE from "three";

export const PIXEL_PALETTE = {
  voidNavy: 0x09112d,
  interiorNavy: 0x0f1735,
  ink: 0x181828,
  inkShadow: 0x272032,
  cream: 0xf7f1e3,
  calloutWhite: 0xfef6fb,
  yellow: 0xf8c018,
  yellowBright: 0xf8d858,
  signalRed: 0xf9674b,
  crimson: 0xd93829,
  skyBlue: 0x6899fe,
  skyLight: 0x9fc8f3,
  pcbEmerald: 0x48b078,
  pcbBright: 0x60b47b,
  gold: 0xe4af4c,
  copper: 0xd97736,
  sparkGreen: 0x50e8a0,
  steelMid: 0xc8d4e6,
  steelShadow: 0x6e7b96,
  white: 0xffffff,
} as const;

let sharedToonGrad4: THREE.DataTexture | null = null;

/**
 * 4-band stepped toon gradient map with NearestFilter so curved 3D meshes
 * render with hard cel-shaded pixel bands instead of smooth PBR gradients.
 */
export function createToonGradient4(): THREE.DataTexture {
  if (sharedToonGrad4) return sharedToonGrad4;
  const bands = new Uint8Array([
    55, 55, 55, 255,
    125, 125, 125, 255,
    200, 200, 200, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGrad4 = tex;
  return tex;
}

export function createPixelToonMaterial(
  color: THREE.ColorRepresentation,
  opts?: {
    emissive?: THREE.ColorRepresentation;
    emissiveIntensity?: number;
    transparent?: boolean;
    opacity?: number;
    side?: THREE.Side;
  }
): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: createToonGradient4(),
    emissive: opts?.emissive ?? 0x000000,
    emissiveIntensity: opts?.emissiveIntensity ?? 1,
    transparent: opts?.transparent ?? false,
    opacity: opts?.opacity ?? 1,
    side: opts?.side ?? THREE.FrontSide,
  });
}

export interface GhostShellHandle {
  group: THREE.Group;
  solidMesh: THREE.Mesh;
  xrayMesh: THREE.Mesh;
  edgeLines: THREE.LineSegments;
  /** t = 0 -> solid opaque shell; t = 1 -> translucent X-Ray + wireframe contour. */
  setXRay: (t: number) => void;
  dispose: () => void;
}

export function createGhostShell(
  geometry: THREE.BufferGeometry,
  solidColor: THREE.ColorRepresentation,
  opts?: {
    xrayColor?: THREE.ColorRepresentation;
    edgeColor?: THREE.ColorRepresentation;
    xrayOpacity?: number;
    edgeOpacity?: number;
    thresholdAngle?: number;
  }
): GhostShellHandle {
  const group = new THREE.Group();
  const maxXrayOpacity = opts?.xrayOpacity ?? 0.13;
  const maxEdgeOpacity = opts?.edgeOpacity ?? 0.62;

  const solidMat = createPixelToonMaterial(solidColor, {
    transparent: true,
    opacity: 1,
  });
  const solidMesh = new THREE.Mesh(geometry, solidMat);

  const xrayMat = new THREE.MeshBasicMaterial({
    color: opts?.xrayColor ?? PIXEL_PALETTE.skyLight,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const xrayMesh = new THREE.Mesh(geometry, xrayMat);

  const edgesGeo = new THREE.EdgesGeometry(geometry, opts?.thresholdAngle ?? 20);
  const edgeMat = new THREE.LineBasicMaterial({
    color: opts?.edgeColor ?? 0xc8d8f8,
    transparent: true,
    opacity: 0,
  });
  const edgeLines = new THREE.LineSegments(edgesGeo, edgeMat);

  group.add(solidMesh, xrayMesh, edgeLines);

  const setXRay = (rawT: number) => {
    const t = Math.max(0, Math.min(1, rawT));
    const solidOp = 1 - t;
    solidMat.opacity = solidOp;
    solidMat.depthWrite = solidOp > 0.6;
    solidMesh.visible = solidOp > 0.02;

    xrayMat.opacity = t * maxXrayOpacity;
    xrayMesh.visible = t > 0.02;

    edgeMat.opacity = t * maxEdgeOpacity;
    edgeLines.visible = t > 0.02;
  };

  const dispose = () => {
    geometry.dispose();
    edgesGeo.dispose();
    solidMat.dispose();
    xrayMat.dispose();
    edgeMat.dispose();
  };

  return { group, solidMesh, xrayMesh, edgeLines, setXRay, dispose };
}

export interface PixelLightsRig {
  key: THREE.DirectionalLight;
  fill: THREE.HemisphereLight;
  rim: THREE.DirectionalLight;
  sparkLight: THREE.PointLight;
}

export function createPixelLights(
  scene: THREE.Scene,
  opts?: { rimColor?: THREE.ColorRepresentation }
): PixelLightsRig {
  const key = new THREE.DirectionalLight(0xfff6e5, 2.4);
  key.position.set(-4, 7, 5);

  const fill = new THREE.HemisphereLight(0x9fc8f3, 0x181838, 0.95);

  const rim = new THREE.DirectionalLight(opts?.rimColor ?? 0xffd875, 0.85);
  rim.position.set(5, 2, -6);

  const sparkLight = new THREE.PointLight(PIXEL_PALETTE.sparkGreen, 0, 4.5, 1.5);

  scene.add(key, fill, rim, sparkLight);
  return { key, fill, rim, sparkLight };
}

class HelixCurve extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly radius: number,
    private readonly height: number,
    private readonly turns: number
  ) {
    super();
  }
  getPoint(t: number, optionalTarget = new THREE.Vector3()): THREE.Vector3 {
    const angle = t * Math.PI * 2 * this.turns;
    const x = Math.cos(angle) * this.radius;
    const z = Math.sin(angle) * this.radius;
    const y = (t - 0.5) * this.height;
    return optionalTarget.set(x, y, z);
  }
}

export function createHelicalSpringGeometry(
  radius: number,
  height: number,
  turns: number,
  tubeRadius: number,
  tubularSegments = 96,
  radialSegments = 8
): THREE.TubeGeometry {
  const curve = new HelixCurve(radius, height, turns);
  return new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, radialSegments, false);
}

export function projectWorldToScreen(
  worldPos: THREE.Vector3,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number
): { x: number; y: number; visible: boolean } {
  const projected = worldPos.clone().project(camera);
  const visible = projected.z >= -1 && projected.z <= 1;
  return {
    x: (projected.x * 0.5 + 0.5) * width,
    y: (-projected.y * 0.5 + 0.5) * height,
    visible,
  };
}
