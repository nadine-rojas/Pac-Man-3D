/**
 * Renderizador 3D completo de Pac-Man con Three.js:
 * - Iluminación PBR de estudio (RoomEnvironment + ACESFilmicToneMapping + luz cálida/fría)
 * - Laberinto 3D biselado con molduras neón azul/violeta, portales en túneles y suelo con cuadrícula
 * - Pac-Man 3D compuesto (mandíbula superior/inferior animada, cavidad interior, ojos y sombra de contacto)
 * - 4 Fantasmas 3D compuestos (campana Lathe, falda ondulada de 6 lóbulos y ojos direccionales)
 * - Selector de 2 cámaras suavizadas (Vista Clásica 3D y Vista Dinámica en Tercera Persona)
 * - Pool de partículas sin garbage collection y adaptación automática para Software WebGL
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  MAZE_COLS,
  MAZE_ROWS,
  TUNNEL_ROW,
  gridToWorld,
} from './maze';
import {
  DIR_VECTORS,
  type CameraMode,
  type CardinalDirection,
  type GameEvent,
  type GhostName,
} from './types';
import type { PacManEngine } from './engine';

const GHOST_COLORS: Record<GhostName, number> = {
  blinky: 0xef4444, // Rojo
  pinky: 0xf472b6, // Rosa
  inky: 0x22d3ee, // Cian
  clyde: 0xfb923c, // Naranja
};

const MAX_PARTICLES = 140;

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

interface GhostVisual {
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  skirtGroup: THREE.Group;
  skirtLobes: THREE.Mesh[];
  eyesGroup: THREE.Group;
  pupils: THREE.Mesh[];
  frightMouth: THREE.Mesh;
  bodyMat: THREE.MeshPhysicalMaterial;
  baseColor: THREE.Color;
  shadowDisc: THREE.Mesh;
}

interface PelletVisual {
  gx: number;
  gz: number;
  group: THREE.Group;
  core: THREE.Mesh;
  ring: THREE.Mesh;
}

// Objetos temporales preasignados fuera del bucle de render (cero GC por fotograma)
const _dummy = new THREE.Object3D();
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _color = new THREE.Color();

/** Detecta WebGL por software (SwiftShader, llvmpipe, WARP) para adaptar el coste de render */
function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/** Genera textura procedural para el suelo oscuro con cuadrícula arcade sutil */
function createFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#090d1f';
  ctx.fillRect(0, 0, size, size);

  // Líneas de subcuadrícula muy sutiles
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.10)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Borde principal de celda
  ctx.strokeStyle = 'rgba(99, 102, 241, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  // Pequeños nodos en las esquinas
  ctx.fillStyle = 'rgba(129, 140, 248, 0.35)';
  ctx.fillRect(0, 0, 5, 5);
  ctx.fillRect(size - 5, 0, 5, 5);
  ctx.fillRect(0, size - 5, 5, 5);
  ctx.fillRect(size - 5, size - 5, 5, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(MAZE_COLS, MAZE_ROWS);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Genera un mapa de micro-relieve metálico para las paredes 3D */
function createWallBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Líneas horizontales cepilladas sutiles
  for (let y = 0; y < size; y += 2) {
    const v = 116 + ((y * 17) % 24);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }
  ctx.strokeStyle = '#b4b4b4';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Genera textura radial suave para sombras de contacto bajo los personajes */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    6,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, 'rgba(2, 4, 14, 0.85)');
  grad.addColorStop(0.55, 'rgba(2, 4, 14, 0.42)');
  grad.addColorStop(1, 'rgba(2, 4, 14, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Construye la geometría biselada compartida de cada bloque de pared 3D */
function createBeveledWallGeometry(): THREE.ExtrudeGeometry {
  const w = 0.82;
  const h = 0.82;
  const r = 0.14;
  const hw = w / 2;
  const hh = h / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.07,
    bevelSegments: 2,
    curveSegments: 4,
  });
  // Orientar la extrusión hacia arriba (+Y) con base apoyada en y = 0
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.08, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Construye el perfil de campana de los fantasmas mediante LatheGeometry (de abajo hacia arriba para normales exteriores correctas) */
function createGhostBellGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.43, 0.14),
    new THREE.Vector2(0.42, 0.26),
    new THREE.Vector2(0.41, 0.48),
    new THREE.Vector2(0.38, 0.65),
    new THREE.Vector2(0.30, 0.80),
    new THREE.Vector2(0.16, 0.90),
    new THREE.Vector2(0.001, 0.93),
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.computeVertexNormals();
  return geo;
}

export class PacManScene3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private cameraMode: CameraMode = 'classic';
  private cameraPos = new THREE.Vector3(0, 33.5, 16.5);
  private cameraTarget = new THREE.Vector3(0, 0, 1.0);
  private thirdPersonHeading = Math.PI; // Mira hacia la dirección inicial LEFT
  private titleAngle = 0;
  private cameraTrauma = 0;

  // Actores 3D
  private pacmanGroup!: THREE.Group;
  private pacUpperJaw!: THREE.Group;
  private pacLowerJaw!: THREE.Group;
  private pacShadow!: THREE.Mesh;
  private pacYaw = Math.PI;
  private pacLight!: THREE.PointLight;
  private centerLight!: THREE.PointLight;

  private ghostVisuals!: Record<GhostName, GhostVisual>;
  private dotMesh!: THREE.InstancedMesh;
  private dotIndexMap = new Map<string, number>();
  private pelletVisuals: PelletVisual[] = [];
  private fruitGroup!: THREE.Group;

  // Pool de partículas sin GC
  private particleMesh!: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Referencias para limpieza y redimensionamiento
  private resizeObserver: ResizeObserver;
  private frameId = 0;
  private destroyed = false;
  private lastTime = 0;
  private elapsedVisual = 0;
  private contextLostHandler: (e: Event) => void;
  private contextRestoredHandler: () => void;

  // Bucle de actualización proporcionado por React/controlador
  private onTick: (dt: number) => void;
  private engine: PacManEngine;

  constructor(
    container: HTMLElement,
    engine: PacManEngine,
    onTick: (dt: number) => void,
  ) {
    this.container = container;
    this.engine = engine;
    this.onTick = onTick;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    // 1. Configurar WebGLRenderer con estándar PBR moderno
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'pacman-canvas');
    container.appendChild(this.renderer.domElement);

    // 2. Escena, niebla atmosférica y entorno PBR procedural (RoomEnvironment)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060814);
    this.scene.fog = new THREE.FogExp2(0x060814, 0.011);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    );
    this.scene.environment = this.envRenderTarget.texture;
    pmremGenerator.dispose();

    // 3. Cámara principal
    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 160);
    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraTarget);

    // 4. Construir iluminación, laberinto, personajes y partículas
    this.setupLighting();
    this.buildStageAndMaze();
    this.buildCollectibles();
    this.buildPacMan();
    this.buildGhosts();
    this.buildFruit();
    this.buildParticlePool();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 5. Observador de tamaño y eventos de contexto WebGL
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      this.stopLoop();
    };
    this.contextRestoredHandler = () => {
      this.startLoop();
    };
    this.renderer.domElement.addEventListener(
      'webglcontextlost',
      this.contextLostHandler,
    );
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.contextRestoredHandler,
    );

    this.syncFromEngine(0.016);
    this.startLoop();
  }

  private setupLighting(): void {
    // Relleno frío cielo/suelo para contraste cromático
    const hemi = new THREE.HemisphereLight(0x7c9eff, 0x10152b, 0.9);
    hemi.position.set(0, 30, 0);
    this.scene.add(hemi);

    // Luz clave direccional cálida con frustum ajustado al tablero
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.75);
    keyLight.position.set(11, 26, 14);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 6;
    keyLight.shadow.camera.far = 55;
    keyLight.shadow.camera.left = -18;
    keyLight.shadow.camera.right = 18;
    keyLight.shadow.camera.top = 19;
    keyLight.shadow.camera.bottom = -19;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    // Luz de recorte azul-violeta desde atrás para destacar biseles neón
    const rimLight = new THREE.DirectionalLight(0x818cf8, 0.72);
    rimLight.position.set(-14, 14, -18);
    this.scene.add(rimLight);

    // Luz cálida suave que acompaña a Pac-Man
    this.pacLight = new THREE.PointLight(0xfacc15, 2.2, 8.5, 2);
    this.pacLight.position.set(0, 1.2, 7.5);
    this.scene.add(this.pacLight);

    // Luz ambiental violeta en la cámara central de los fantasmas
    this.centerLight = new THREE.PointLight(0x6366f1, 2.0, 11, 2);
    this.centerLight.position.set(0, 1.8, -1.0);
    this.scene.add(this.centerLight);
  }

  private buildStageAndMaze(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const floorTex = createFloorTexture(maxAniso);
    const wallBump = createWallBumpTexture(maxAniso);

    // Plataforma exterior oscura para encuadrar el laberinto con profundidad
    const outerDeckGeo = new THREE.PlaneGeometry(96, 96);
    const outerDeckMat = new THREE.MeshStandardMaterial({
      color: 0x050712,
      roughness: 0.72,
      metalness: 0.2,
    });
    const outerDeck = new THREE.Mesh(outerDeckGeo, outerDeckMat);
    outerDeck.rotation.x = -Math.PI / 2;
    outerDeck.position.y = -0.04;
    this.scene.add(outerDeck);

    // Suelo principal del tablero con textura procedural de cuadrícula
    const boardFloorGeo = new THREE.PlaneGeometry(MAZE_COLS, MAZE_ROWS);
    const boardFloorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.34,
      metalness: 0.42,
    });
    const boardFloor = new THREE.Mesh(boardFloorGeo, boardFloorMat);
    boardFloor.rotation.x = -Math.PI / 2;
    boardFloor.position.y = 0;
    boardFloor.receiveShadow = true;
    this.scene.add(boardFloor);

    // Marco perimetral metálico biselado del tablero
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e2952,
      roughness: 0.35,
      metalness: 0.75,
    });
    const basePlinth = new THREE.Mesh(
      new THREE.BoxGeometry(MAZE_COLS + 1.2, 0.36, MAZE_ROWS + 1.2),
      frameMat,
    );
    basePlinth.position.y = -0.2;
    this.scene.add(basePlinth);

    // Recopilar celdas de pared '#' y puerta '-'
    const wallCoords: Array<{ x: number; z: number }> = [];
    const gateCoords: Array<{ x: number; z: number }> = [];
    const grid = this.engine.grid;

    for (let z = 0; z < MAZE_ROWS; z++) {
      for (let x = 0; x < MAZE_COLS; x++) {
        if (grid[z][x] === '#') {
          wallCoords.push({ x, z });
        } else if (grid[z][x] === '-') {
          gateCoords.push({ x, z });
        }
      }
    }

    // Paredes 3D biseladas oscuras instanciadas (alto contraste arcade)
    const wallGeo = createBeveledWallGeometry();
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x0b1230,
      emissive: 0x0a1130,
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.58,
      bumpMap: wallBump,
      bumpScale: 0.025,
    });
    const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, wallCoords.length);
    wallMesh.castShadow = !this.isSoftwareGl;
    wallMesh.receiveShadow = true;

    // Rieles luminosos neón azul/violeta SOLO en los bordes que miran hacia pasillos transitables
    const isWallAt = (x: number, z: number): boolean => {
      if (z < 0 || z >= MAZE_ROWS || x < 0 || x >= MAZE_COLS) return false;
      return grid[z][x] === '#';
    };

    const railTransforms: Array<{
      x: number;
      z: number;
      sx: number;
      sz: number;
    }> = [];

    wallCoords.forEach((cell, idx) => {
      const world = gridToWorld(cell.x, cell.z);
      _dummy.position.set(world.x, 0, world.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      wallMesh.setMatrixAt(idx, _dummy.matrix);

      // Agregar bordes luminosos en caras expuestas (arriba, abajo, izquierda, derecha)
      const edgeOffset = 0.43;
      if (!isWallAt(cell.x, cell.z - 1)) {
        railTransforms.push({ x: world.x, z: world.z - edgeOffset, sx: 0.96, sz: 0.11 });
      }
      if (!isWallAt(cell.x, cell.z + 1)) {
        railTransforms.push({ x: world.x, z: world.z + edgeOffset, sx: 0.96, sz: 0.11 });
      }
      if (!isWallAt(cell.x - 1, cell.z)) {
        railTransforms.push({ x: world.x - edgeOffset, z: world.z, sx: 0.11, sz: 0.96 });
      }
      if (!isWallAt(cell.x + 1, cell.z)) {
        railTransforms.push({ x: world.x + edgeOffset, z: world.z, sx: 0.11, sz: 0.96 });
      }
    });

    wallMesh.instanceMatrix.needsUpdate = true;
    wallMesh.computeBoundingSphere();
    this.scene.add(wallMesh);

    const railGeo = new THREE.BoxGeometry(1, 0.1, 1);
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x4f46e5,
      emissiveIntensity: 1.9,
      roughness: 0.18,
      metalness: 0.25,
    });
    const railMesh = new THREE.InstancedMesh(railGeo, railMat, railTransforms.length);
    railTransforms.forEach((r, idx) => {
      _dummy.position.set(r.x, 0.9, r.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(r.sx, 1, r.sz);
      _dummy.updateMatrix();
      railMesh.setMatrixAt(idx, _dummy.matrix);
    });
    railMesh.instanceMatrix.needsUpdate = true;
    railMesh.computeBoundingSphere();
    this.scene.add(railMesh);

    // Puerta energética de la casa de fantasmas
    const gateMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xec4899,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.82,
    });
    const gateGeo = new THREE.BoxGeometry(0.98, 0.16, 0.24);
    gateCoords.forEach((cell) => {
      const w = gridToWorld(cell.x, cell.z);
      const gate = new THREE.Mesh(gateGeo, gateMat);
      gate.position.set(w.x, 0.45, w.z);
      this.scene.add(gate);
    });

    // Portales neón en los túneles laterales de teletransporte (izquierda y derecha)
    this.buildTunnelPortal(-0.5, TUNNEL_ROW);
    this.buildTunnelPortal(MAZE_COLS - 0.5, TUNNEL_ROW);
  }

  private buildTunnelPortal(gx: number, gz: number): void {
    const world = gridToWorld(gx, gz);
    const portalGroup = new THREE.Group();
    portalGroup.position.set(world.x, 0, world.z);

    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.8,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.8,
      roughness: 0.15,
      metalness: 0.2,
    });

    const postGeo = new THREE.BoxGeometry(0.22, 1.25, 0.22);
    const leftPost = new THREE.Mesh(postGeo, pillarMat);
    leftPost.position.set(0, 0.625, -0.56);
    const rightPost = new THREE.Mesh(postGeo, pillarMat);
    rightPost.position.set(0, 0.625, 0.56);

    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.16, 1.38),
      glowMat,
    );
    lintel.position.set(0, 1.28, 0);

    portalGroup.add(leftPost, rightPost, lintel);
    this.scene.add(portalGroup);
  }

  private buildCollectibles(): void {
    const grid = this.engine.grid;
    const dotCoords: Array<{ x: number; z: number }> = [];
    const pelletCoords: Array<{ x: number; z: number }> = [];

    for (let z = 0; z < MAZE_ROWS; z++) {
      for (let x = 0; x < MAZE_COLS; x++) {
        if (grid[z][x] === '.') dotCoords.push({ x, z });
        else if (grid[z][x] === 'o') pelletCoords.push({ x, z });
      }
    }

    // Puntos pequeños instanciados
    const dotGeo = new THREE.SphereGeometry(0.14, 12, 10);
    const dotMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.15,
    });
    this.dotMesh = new THREE.InstancedMesh(dotGeo, dotMat, dotCoords.length);
    this.dotMesh.frustumCulled = false;

    this.dotIndexMap.clear();
    dotCoords.forEach((cell, idx) => {
      this.dotIndexMap.set(`${cell.x},${cell.z}`, idx);
      const w = gridToWorld(cell.x, cell.z);
      _dummy.position.set(w.x, 0.3, w.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      this.dotMesh.setMatrixAt(idx, _dummy.matrix);
    });
    this.dotMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.dotMesh);

    // 4 Power Pellets compuestos (núcleo luminoso + anillo orbital)
    const coreGeo = new THREE.SphereGeometry(0.26, 16, 14);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xfffbeb,
      emissive: 0xfbbf24,
      emissiveIntensity: 1.65,
      roughness: 0.15,
      metalness: 0.1,
    });
    const ringGeo = new THREE.TorusGeometry(0.36, 0.04, 10, 24);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x6366f1,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.4,
    });

    this.pelletVisuals = pelletCoords.map((cell) => {
      const w = gridToWorld(cell.x, cell.z);
      const group = new THREE.Group();
      group.position.set(w.x, 0.42, w.z);
      const core = new THREE.Mesh(coreGeo, coreMat);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2.4;
      group.add(core, ring);
      this.scene.add(group);
      return { gx: cell.x, gz: cell.z, group, core, ring };
    });
  }

  /** Modela a Pac-Man en 3D como grupo compuesto de 7 partes con boca animada */
  private buildPacMan(): void {
    this.pacmanGroup = new THREE.Group();

    const shellMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.32,
      roughness: 0.24,
      metalness: 0.08,
      clearcoat: 0.65,
      clearcoatRoughness: 0.22,
    });

    const mouthInsideMat = new THREE.MeshStandardMaterial({
      color: 0x090b1a,
      roughness: 0.9,
      metalness: 0.0,
    });

    const eyeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b0f1f,
      roughness: 0.12,
      metalness: 0.2,
      clearcoat: 1.0,
    });

    const radius = 0.44;
    const upperGeo = new THREE.SphereGeometry(
      radius,
      24,
      16,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2,
    );
    const lowerGeo = new THREE.SphereGeometry(
      radius,
      24,
      16,
      0,
      Math.PI * 2,
      Math.PI / 2,
      Math.PI / 2,
    );
    const capGeo = new THREE.CircleGeometry(radius * 0.99, 24);

    // Mandíbula superior (pivota en el centro de Pac-Man, mirando hacia +X)
    this.pacUpperJaw = new THREE.Group();
    const upperShell = new THREE.Mesh(upperGeo, shellMat);
    upperShell.castShadow = !this.isSoftwareGl;
    const upperCap = new THREE.Mesh(capGeo, mouthInsideMat);
    upperCap.rotation.x = Math.PI / 2;

    // Dos ojos expresivos en la parte superior frontal (+X)
    const eyeGeo = new THREE.SphereGeometry(0.068, 12, 10);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(0.24, 0.27, -0.17);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.24, 0.27, 0.17);

    this.pacUpperJaw.add(upperShell, upperCap, leftEye, rightEye);

    // Mandíbula inferior
    this.pacLowerJaw = new THREE.Group();
    const lowerShell = new THREE.Mesh(lowerGeo, shellMat);
    lowerShell.castShadow = !this.isSoftwareGl;
    const lowerCap = new THREE.Mesh(capGeo, mouthInsideMat);
    lowerCap.rotation.x = -Math.PI / 2;
    this.pacLowerJaw.add(lowerShell, lowerCap);

    // Elevar el cuerpo para descansar justo sobre el suelo
    const bodyRoot = new THREE.Group();
    bodyRoot.position.y = 0.48;
    bodyRoot.add(this.pacUpperJaw, this.pacLowerJaw);

    // Sombra radial de contacto pegada al suelo (sin Z-fighting)
    const shadowTex = createContactShadowTexture();
    this.pacShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.5, 20),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    this.pacShadow.rotation.x = -Math.PI / 2;
    this.pacShadow.position.y = 0.02;

    this.pacmanGroup.add(bodyRoot, this.pacShadow);
    this.scene.add(this.pacmanGroup);
  }

  /** Modela los 4 fantasmas 3D compuestos (campana Lathe + falda ondulada + ojos direccionales) */
  private buildGhosts(): void {
    const bellGeo = createGhostBellGeometry();
    const lobeGeo = new THREE.SphereGeometry(0.145, 12, 10);
    const scleraGeo = new THREE.SphereGeometry(0.12, 14, 12);
    const pupilGeo = new THREE.SphereGeometry(0.062, 12, 10);
    const mouthGeo = new THREE.BoxGeometry(0.05, 0.06, 0.34);

    const scleraMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe2e8f0,
      emissiveIntensity: 0.35,
      roughness: 0.15,
      metalness: 0.05,
    });
    const pupilMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.12,
      metalness: 0.3,
    });
    const frightMouthMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xfacc15,
      emissiveIntensity: 0.8,
      roughness: 0.4,
    });
    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.CircleGeometry(0.48, 20);

    const visuals = {} as Record<GhostName, GhostVisual>;

    (['blinky', 'pinky', 'inky', 'clyde'] as const).forEach((name) => {
      const baseColor = new THREE.Color(GHOST_COLORS[name]);
      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: baseColor.clone(),
        emissive: baseColor.clone().multiplyScalar(0.28),
        emissiveIntensity: 0.7,
        roughness: 0.28,
        metalness: 0.14,
        clearcoat: 0.55,
        clearcoatRoughness: 0.25,
      });

      const group = new THREE.Group();

      // Campana principal
      const bodyMesh = new THREE.Mesh(bellGeo, bodyMat);
      bodyMesh.castShadow = !this.isSoftwareGl;
      group.add(bodyMesh);

      // Base ondulada de 6 lóbulos alrededor del perímetro
      const skirtGroup = new THREE.Group();
      const skirtLobes: THREE.Mesh[] = [];
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const lobe = new THREE.Mesh(lobeGeo, bodyMat);
        lobe.position.set(
          Math.cos(angle) * 0.32,
          0.16,
          Math.sin(angle) * 0.32,
        );
        lobe.scale.set(1, 1.15, 1);
        skirtGroup.add(lobe);
        skirtLobes.push(lobe);
      }
      group.add(skirtGroup);

      // Grupo de ojos que se orientan hacia la dirección de movimiento (+X local)
      const eyesGroup = new THREE.Group();
      eyesGroup.position.set(0, 0.62, 0);

      const leftSclera = new THREE.Mesh(scleraGeo, scleraMat);
      leftSclera.position.set(0.32, 0, -0.14);
      const rightSclera = new THREE.Mesh(scleraGeo, scleraMat);
      rightSclera.position.set(0.32, 0, 0.14);

      const leftPupil = new THREE.Mesh(pupilGeo, pupilMat);
      leftPupil.position.set(0.41, 0, -0.14);
      const rightPupil = new THREE.Mesh(pupilGeo, pupilMat);
      rightPupil.position.set(0.41, 0, 0.14);

      const frightMouth = new THREE.Mesh(mouthGeo, frightMouthMat);
      frightMouth.position.set(0.4, -0.2, 0);
      frightMouth.visible = false;

      eyesGroup.add(leftSclera, rightSclera, leftPupil, rightPupil, frightMouth);
      group.add(eyesGroup);

      // Sombra de contacto
      const shadowDisc = new THREE.Mesh(
        shadowGeo,
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          opacity: 0.5,
          depthWrite: false,
        }),
      );
      shadowDisc.rotation.x = -Math.PI / 2;
      shadowDisc.position.y = 0.02;
      group.add(shadowDisc);

      this.scene.add(group);

      visuals[name] = {
        group,
        bodyMesh,
        skirtGroup,
        skirtLobes,
        eyesGroup,
        pupils: [leftPupil, rightPupil],
        frightMouth,
        bodyMat,
        baseColor,
        shadowDisc,
      };
    });

    this.ghostVisuals = visuals;
  }

  /** Modela la fruta de bonificación 3D compuesta (cerezas brillantes + tallos + hoja) */
  private buildFruit(): void {
    this.fruitGroup = new THREE.Group();

    const berryMat = new THREE.MeshPhysicalMaterial({
      color: 0xf43f5e,
      emissive: 0xbe123c,
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.1,
      clearcoat: 0.9,
    });
    const stemMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      roughness: 0.5,
      metalness: 0.1,
    });

    const berryGeo = new THREE.SphereGeometry(0.2, 14, 12);
    const b1 = new THREE.Mesh(berryGeo, berryMat);
    b1.position.set(-0.16, 0.25, 0.06);
    const b2 = new THREE.Mesh(berryGeo, berryMat);
    b2.position.set(0.16, 0.25, -0.06);

    const curve1 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.16, 0.4, 0.06),
      new THREE.Vector3(-0.08, 0.65, 0.02),
      new THREE.Vector3(0.02, 0.82, 0),
    ]);
    const curve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.16, 0.4, -0.06),
      new THREE.Vector3(0.1, 0.65, -0.02),
      new THREE.Vector3(0.02, 0.82, 0),
    ]);
    const stem1 = new THREE.Mesh(
      new THREE.TubeGeometry(curve1, 10, 0.028, 6, false),
      stemMat,
    );
    const stem2 = new THREE.Mesh(
      new THREE.TubeGeometry(curve2, 10, 0.028, 6, false),
      stemMat,
    );

    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 10, 8),
      stemMat,
    );
    leaf.scale.set(1.5, 0.35, 0.7);
    leaf.position.set(0.14, 0.78, 0.04);
    leaf.rotation.z = -0.35;

    this.fruitGroup.add(b1, b2, stem1, stem2, leaf);
    this.fruitGroup.visible = false;
    this.scene.add(this.fruitGroup);
  }

  /** Pool fijo de partículas instanciadas (cero asignaciones durante el juego) */
  private buildParticlePool(): void {
    const geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.1,
      roughness: 0.2,
      metalness: 0.2,
    });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.5,
        scale: 0,
      });
      _dummy.position.set(0, -10, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, _color.setHex(0xfacc15));
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.particleMesh);
  }

  private spawnBurst(
    gx: number,
    gz: number,
    count: number,
    hexColor: number,
    speed: number,
  ): void {
    const world = gridToWorld(gx, gz);
    _color.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

      const angle = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      slot.active = true;
      slot.x = world.x;
      slot.y = 0.45;
      slot.z = world.z;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = 1.6 + Math.random() * 2.4;
      slot.vz = Math.sin(angle) * spd;
      slot.life = 0;
      slot.maxLife = 0.35 + Math.random() * 0.3;
      slot.scale = 0.8 + Math.random() * 0.8;

      this.particleMesh.setColorAt(
        (this.particleCursor - 1 + MAX_PARTICLES) % MAX_PARTICLES,
        _color,
      );
    }
    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  /** Procesa eventos discretos emitidos por el motor para generar partículas y sacudida */
  public handleGameEvents(events: GameEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'dot':
          this.spawnBurst(ev.x, ev.z, 4, 0xfef08a, 2.2);
          break;
        case 'pellet':
          this.spawnBurst(ev.x, ev.z, 18, 0x38bdf8, 4.4);
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.25);
          break;
        case 'ghostEaten':
          this.spawnBurst(ev.x, ev.z, 24, 0x60a5fa, 5.2);
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.45);
          break;
        case 'fruitEaten':
          this.spawnBurst(ev.x, ev.z, 18, 0xf43f5e, 4.2);
          break;
        case 'lifeLost':
          this.spawnBurst(ev.x, ev.z, 32, 0xfacc15, 5.6);
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.75);
          break;
        case 'levelClear':
          this.spawnBurst(ev.x, ev.z, 36, 0x4ade80, 6.2);
          break;
      }
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  /**
   * Traduce la intención direccional de pantalla (ARRIBA/ABAJO/IZQUIERDA/DERECHA)
   * a una dirección cardinal de la cuadrícula de forma intuitiva para ambas cámaras.
   */
  public mapScreenInputToGridDirection(
    screenIntent: CardinalDirection,
  ): CardinalDirection {
    if (this.cameraMode === 'classic') {
      return screenIntent;
    }

    // En vista tercera persona, proyectar el vector de visión horizontal de la cámara
    this.camera.getWorldDirection(_vec3A);
    _vec3A.y = 0;
    if (_vec3A.lengthSq() < 1e-4) {
      _vec3A.set(0, 0, -1);
    } else {
      _vec3A.normalize();
    }
    // Vector hacia la derecha de pantalla = forward × up
    _vec3B.set(-_vec3A.z, 0, _vec3A.x);

    if (screenIntent === 'UP') {
      _vec3C.copy(_vec3A);
    } else if (screenIntent === 'DOWN') {
      _vec3C.copy(_vec3A).negate();
    } else if (screenIntent === 'RIGHT') {
      _vec3C.copy(_vec3B);
    } else {
      _vec3C.copy(_vec3B).negate();
    }

    // Elegir el eje cardinal de cuadrícula con mayor producto escalar
    if (Math.abs(_vec3C.x) >= Math.abs(_vec3C.z)) {
      return _vec3C.x >= 0 ? 'RIGHT' : 'LEFT';
    }
    return _vec3C.z >= 0 ? 'DOWN' : 'UP';
  }

  private directionToYaw(dir: CardinalDirection): number {
    const v = DIR_VECTORS[dir];
    return Math.atan2(-v.z, v.x);
  }

  private dampAngle(current: number, target: number, lambda: number, dt: number): number {
    let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return current + diff * (1 - Math.exp(-lambda * dt));
  }

  /** Sincroniza todos los modelos 3D, coleccionables, partículas y cámara con el estado lógico */
  public syncFromEngine(dt: number): void {
    this.elapsedVisual += dt;
    const grid = this.engine.grid;

    // 1. Sincronizar puntos instanciados (escala 0 cuando han sido comidos)
    let dotsUpdated = false;
    this.dotIndexMap.forEach((idx, key) => {
      const [gxStr, gzStr] = key.split(',');
      const gx = Number(gxStr);
      const gz = Number(gzStr);
      const present = grid[gz][gx] === '.';
      const w = gridToWorld(gx, gz);
      _dummy.position.set(w.x, 0.3, w.z);
      _dummy.rotation.set(0, 0, 0);
      if (present) {
        _dummy.scale.set(1, 1, 1);
      } else {
        _dummy.scale.set(0, 0, 0);
      }
      _dummy.updateMatrix();
      this.dotMesh.setMatrixAt(idx, _dummy.matrix);
      dotsUpdated = true;
    });
    if (dotsUpdated) {
      this.dotMesh.instanceMatrix.needsUpdate = true;
    }

    // 2. Animar los 4 Power Pellets (pulso luminoso y rotación orbital)
    for (const p of this.pelletVisuals) {
      const present = grid[p.gz][p.gx] === 'o';
      p.group.visible = present;
      if (present) {
        const pulse = 1 + Math.sin(this.elapsedVisual * 5.2 + p.gx) * 0.18;
        p.core.scale.setScalar(pulse);
        p.ring.rotation.z = this.elapsedVisual * 2.4;
        p.ring.rotation.y = this.elapsedVisual * 1.6;
      }
    }

    // 3. Sincronizar Pac-Man 3D y animación de boca
    const pac = this.engine.pacman;
    const pacWorld = gridToWorld(pac.x, pac.z);
    const pacTargetYaw = this.directionToYaw(pac.facing);
    this.pacYaw = this.dampAngle(this.pacYaw, pacTargetYaw, 18, dt);

    // Encogimiento suave si acaba de perder una vida
    const lifeScale =
      this.engine.lifeLostTimer > 0
        ? Math.max(0.05, this.engine.lifeLostTimer / 1.15)
        : 1;
    this.pacmanGroup.position.set(pacWorld.x, 0, pacWorld.z);
    this.pacmanGroup.rotation.y = this.pacYaw;
    this.pacmanGroup.scale.setScalar(lifeScale);

    // Apertura de boca amplia y reconocible (0.12 rad .. 0.78 rad)
    const chomp = 0.12 + Math.abs(Math.sin(pac.mouthPhase * Math.PI)) * 0.66;
    this.pacUpperJaw.rotation.z = chomp;
    this.pacLowerJaw.rotation.z = -chomp;

    this.pacLight.position.set(pacWorld.x, 1.35, pacWorld.z);

    // 4. Sincronizar los 4 fantasmas 3D compuestos
    const frightened = this.engine.frightenedRemaining;
    const flashWarning =
      frightened > 0 &&
      frightened <= 2.5 &&
      Math.floor(this.elapsedVisual * 8) % 2 === 0;

    (['blinky', 'pinky', 'inky', 'clyde'] as const).forEach((name, idx) => {
      const g = this.engine.ghosts[name];
      const vis = this.ghostVisuals[name];
      const gw = gridToWorld(g.x, g.z);
      const bob = Math.sin(this.elapsedVisual * 7 + idx * 1.4) * 0.04;

      vis.group.position.set(gw.x, bob, gw.z);

      // Orientar ojos hacia la dirección actual del fantasma
      const eyeYaw = this.directionToYaw(g.dir);
      vis.eyesGroup.rotation.y = this.dampAngle(
        vis.eyesGroup.rotation.y,
        eyeYaw,
        16,
        dt,
      );

      // Animación ondulada de los 6 lóbulos de la falda
      vis.skirtGroup.rotation.y = this.elapsedVisual * 2.2 + idx;
      for (let i = 0; i < vis.skirtLobes.length; i++) {
        vis.skirtLobes[i].position.y =
          0.16 + Math.sin(this.elapsedVisual * 11 + i * 1.1 + idx) * 0.035;
      }

      if (g.mode === 'EATEN') {
        vis.bodyMesh.visible = false;
        vis.skirtGroup.visible = false;
        vis.frightMouth.visible = false;
        vis.shadowDisc.visible = false;
      } else {
        vis.bodyMesh.visible = true;
        vis.skirtGroup.visible = true;
        vis.shadowDisc.visible = true;

        if (g.mode === 'FRIGHTENED') {
          vis.frightMouth.visible = true;
          if (flashWarning) {
            vis.bodyMat.color.setHex(0xe2e8f0);
            vis.bodyMat.emissive.setHex(0x60a5fa);
          } else {
            vis.bodyMat.color.setHex(0x1d4ed8);
            vis.bodyMat.emissive.setHex(0x1e40af);
          }
        } else {
          vis.frightMouth.visible = false;
          vis.bodyMat.color.copy(vis.baseColor);
          vis.bodyMat.emissive.copy(vis.baseColor).multiplyScalar(0.28);
        }
      }
    });

    // 5. Fruta de bonificación 3D
    if (this.engine.fruit.active) {
      const fw = gridToWorld(this.engine.fruit.x, this.engine.fruit.z);
      this.fruitGroup.visible = true;
      this.fruitGroup.position.set(
        fw.x,
        0.1 + Math.sin(this.elapsedVisual * 4.5) * 0.08,
        fw.z,
      );
      this.fruitGroup.rotation.y = this.elapsedVisual * 1.8;
    } else {
      this.fruitGroup.visible = false;
    }

    // 6. Actualizar partículas activas en el pool
    let anyParticle = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyParticle = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -10, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy -= 9.5 * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.06, p.y + p.vy * dt);
      p.z += p.vz * dt;
      const t = 1 - p.life / p.maxLife;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 7, p.life * 5, 0);
      _dummy.scale.setScalar(p.scale * t);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (anyParticle) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }

    // 7. Actualizar cámara (flyover de título, vista clásica 3D o tercera persona dinámica)
    this.updateCamera(dt, pacWorld.x, pacWorld.z, pacTargetYaw);
  }

  private updateCamera(
    dt: number,
    pacWorldX: number,
    pacWorldZ: number,
    pacTargetYaw: number,
  ): void {
    const dampFactor = 1 - Math.exp(-6.5 * dt);

    if (this.engine.phase === 'title') {
      // Vuelo orbital suave sobre el laberinto 3D iluminado
      this.titleAngle += dt * 0.16;
      const radius = 25;
      _vec3A.set(
        Math.sin(this.titleAngle) * radius,
        21 + Math.sin(this.titleAngle * 1.5) * 2.0,
        Math.cos(this.titleAngle) * radius + 2,
      );
      _vec3B.set(0, 0.2, 0.5);
      this.cameraPos.lerp(_vec3A, dampFactor);
      this.cameraTarget.lerp(_vec3B, dampFactor);
    } else if (this.cameraMode === 'classic') {
      // Vista Clásica 3D: encuadra las 31 filas completas del laberinto con margen limpio para el HUD
      const aspect = this.camera.aspect;
      const zoomAdjust = aspect < 1.2 ? 1.25 / Math.max(aspect, 0.65) : 1.0;
      _vec3A.set(0, 34.0 * zoomAdjust, 16.0 * zoomAdjust);
      _vec3B.set(0, -0.3, 0.9);
      this.cameraPos.lerp(_vec3A, dampFactor);
      this.cameraTarget.lerp(_vec3B, dampFactor);
    } else {
      // Vista Dinámica / Tercera Persona inmersiva detrás y ligeramente arriba de Pac-Man
      this.thirdPersonHeading = this.dampAngle(
        this.thirdPersonHeading,
        pacTargetYaw,
        5.5,
        dt,
      );
      const fwdX = Math.cos(this.thirdPersonHeading);
      const fwdZ = -Math.sin(this.thirdPersonHeading);

      _vec3A.set(
        pacWorldX - fwdX * 5.8,
        4.6,
        pacWorldZ - fwdZ * 5.8,
      );
      _vec3B.set(
        pacWorldX + fwdX * 4.2,
        0.55,
        pacWorldZ + fwdZ * 4.2,
      );
      const chaseDamp = 1 - Math.exp(-10.0 * dt);
      this.cameraPos.lerp(_vec3A, chaseDamp);
      this.cameraTarget.lerp(_vec3B, chaseDamp);
    }

    // Sacudida sutil con decaimiento cuadrático (trauma^2) ante impactos fuertes
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
    const shake = this.cameraTrauma * this.cameraTrauma * 0.42;
    const shakeX = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;
    const shakeY = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;

    this.camera.position.set(
      this.cameraPos.x + shakeX,
      this.cameraPos.y + shakeY,
      this.cameraPos.z,
    );
    this.camera.lookAt(this.cameraTarget);
  }

  /** Pausa controlada tras el dibujado en Software WebGL para no saturar la CPU */
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.destroyed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    this.lastTime = performance.now();
    const tick = () => {
      if (this.destroyed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const clampedTotal = Math.min(Math.max(rawDt, 0.001), 0.16);

      // Subpasos fijos <= 0.04s para mantener velocidad real incluso en Software WebGL sin atravesar muros
      let remaining = clampedTotal;
      while (remaining > 1e-5) {
        const subDt = Math.min(remaining, 0.04);
        this.onTick(subDt);
        remaining -= subDt;
      }

      this.syncFromEngine(clampedTotal);
      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  }

  private handleResize(): void {
    if (this.destroyed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
  }

  public dispose(): void {
    this.destroyed = true;
    this.stopLoop();
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.contextLostHandler,
    );
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.contextRestoredHandler,
    );

    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const mats = Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material];
        mats.forEach((m) => {
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.bumpMap?.dispose();
          m.dispose();
        });
      }
    });

    this.envRenderTarget?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
