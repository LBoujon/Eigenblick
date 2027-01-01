import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { computeCentroid, detectHydrogenBonds, getElement, inferBonds, resolveAtomicCharges } from '../chemistry/elements';
import { computeThreeAtomPlaneSlice, createCubeWorldSampler } from '../chemistry/elfSlicePlane';
import { elfValueToRgb } from '../chemistry/moEvaluator';
import { encodeAnimatedGif } from '../export/gifEncoder';
import type {
  Atom,
  Bond,
  CameraProjection,
  CubeVolume,
  ExportOptions,
  Measurement,
  OrbitalBasis,
  ProjectedLabel,
  RenderSettings,
  ThemeMode,
  ToolMode,
  Vec3,
  VibrationalMode,
} from '../types';
import { CLASSIC_SPLIT_COLORS, RENDER_PRESETS, resolveCanvasBgHex } from './presets';
import { runIsosurfaceInWorker } from '../workers/computeClient';

function makeToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([
    155, 155, 155, 255,
    220, 220, 220, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

export interface SelectionBoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SceneContextMenuInfo {
  atomIndex: number | null;
  x: number;
  y: number;
}

export interface SceneCallbacks {
  onAtomClick: (atomIndex: number, shiftKey: boolean, direction?: Vec3) => void;
  onAtomsMoveEnd: (updates: { idx: number; pos: Vec3 }[]) => void;
  onAddAtomEmpty: (pos: Vec3, direction?: Vec3) => void;
  onBoxSelectRect: (rect: SelectionBoxRect | null) => void;
  onBoxSelectEnd: (atomIndices: number[], additive: boolean) => void;
  onProjectedLabels: (labels: ProjectedLabel[]) => void;
  onContextMenu?: (info: SceneContextMenuInfo) => void;
  onCameraStart?: () => void;
  onEspRangeChange?: (range: [number, number] | null, extrema?: [number, number] | null) => void;
}

export class MoleculeScene {
  private container: HTMLElement;
  private callbacks: SceneCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private perspCamera: THREE.PerspectiveCamera;
  private orthoCamera: THREE.OrthographicCamera;
  private activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  private controls: OrbitControls;
  private projection: CameraProjection = 'perspective';

  private ambientLight: THREE.AmbientLight;
  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  private helpersGroup = new THREE.Group();
  private moleculeGroup = new THREE.Group();
  private superposeGroup = new THREE.Group();
  private contactShadowGroup = new THREE.Group();
  private overlayGroup = new THREE.Group();
  private isoGroup = new THREE.Group();
  private elfSliceGroup = new THREE.Group();
  private modeVecGroup = new THREE.Group();
  private selectionGroup = new THREE.Group();
  private previewGroup = new THREE.Group();
  private hoverGroup = new THREE.Group();

  private atomMeshes: THREE.Mesh[] = [];
  private atomOutlineMeshes: THREE.Mesh[] = [];
  private bondEntries: {
    a: number;
    b: number;
    meshes: THREE.Mesh[];
    outlines: THREE.Mesh[];
    aromaticDashes?: THREE.Mesh[];
    aromaticDashOutlines?: THREE.Mesh[];
    order: number;
    split: boolean;
  }[] = [];
  private partialBondEntries: { a: number; b: number; segments: THREE.Mesh[]; outlines: THREE.Mesh[] }[] = [];
  private hBondEntries: { a: number; b: number; segments: THREE.Mesh[] }[] = [];
  private resolvedCharges: number[] = [];
  private maxAbsCharge = 0.5;
  private toonGradient: THREE.DataTexture;
  private elfSliceTexture: THREE.DataTexture | null = null;
  private shadowDiscTexture: THREE.CanvasTexture | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private isSoftwareGl = false;

  private baseAtoms: Atom[] = [];
  private displacedAtoms: Atom[] = [];
  private overlayAtoms: Atom[] | null = null;
  private overlayColorHex = '#06b6d4';
  private bonds: Bond[] = [];
  private customBonds: Bond[] | null = null;
  private selectedAtoms: number[] = [];
  private frozenAtoms: number[] = [];
  private hoveredAtomIdx: number | null = null;
  private measurements: Measurement[] = [];
  private dipoleVector?: Vec3;
  private activeMode: VibrationalMode | null = null;
  private modePlaying = false;
  private modePhase = 0;

  private toolMode: ToolMode = 'orbit';
  private draggingAtomIdx: number | null = null;
  private draggingIndices: number[] = [];
  private dragStartPositions = new Map<number, Vec3>();
  private addingFromAtomIdx: number | null = null;
  private addingAtomOrigin = new THREE.Vector3();
  private addingAtomStart: THREE.Vector3 | null = null;
  private dragOriginHit = new THREE.Vector3();
  private dragPlane = new THREE.Plane();
  private dragHit = new THREE.Vector3();
  private boxSelecting = false;
  private boxStart = { x: 0, y: 0 };

  private cube: CubeVolume | null = null;
  private orbitalBasis: OrbitalBasis | null = null;
  private lastIsoKey = '';
  private lastIsoCube: CubeVolume | null = null;
  private isoRequestId = 0;

  private settings: RenderSettings;
  private rafId = 0;
  private afterDrawTimer = 0;
  private renderBusy = false;
  private renderDirty = false;
  private dampingFrames = 0;
  private lastTime = 0;
  private lastHoverRaycast = 0;
  private labelFrameCounter = 0;
  private lastLabelSignature = '';
  private resizeObserver: ResizeObserver;
  private pointerDownPos = { x: 0, y: 0 };
  private rightDownPos: { x: number; y: number } | null = null;
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private disposed = false;
  private lastViewportSize = { width: 1280, height: 720 };

  constructor(
    container: HTMLElement,
    initialSettings: RenderSettings,
    theme: ThemeMode,
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.settings = initialSettings;
    void theme;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.toonGradient = makeToonGradient();
    this.isSoftwareGl = detectSoftwareGl();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    if (container.clientWidth >= 2 && container.clientHeight >= 2) {
      this.lastViewportSize = { width, height };
    }

    const forceHq = initialSettings.renderPixelRatio === 2 || initialSettings.sphereQuality === 'high';
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl || forceHq,
      alpha: true,
      stencil: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(this.resolvePixelRatio(initialSettings.renderPixelRatio));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl || forceHq;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      this.scene.environmentIntensity = 0.58;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Fallback gracefully if PMREM is unavailable
    }

    this.perspCamera = new THREE.PerspectiveCamera(40, width / height, 0.05, 200);
    this.perspCamera.position.set(0, 1.5, 9.5);

    const frustum = 5.5;
    const aspect = width / height;
    this.orthoCamera = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      -200,
      200
    );
    this.orthoCamera.position.copy(this.perspCamera.position);
    this.activeCamera = this.perspCamera;

    this.controls = new OrbitControls(this.activeCamera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.9;
    this.controls.screenSpacePanning = true;

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.52);
    this.hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0x262d40, 0.48);
    this.keyLight = new THREE.DirectionalLight(0xfff9f0, 1.15);
    this.keyLight.position.set(7, 9, 10);
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 45;
    this.fillLight = new THREE.DirectionalLight(0xd6e4ff, 0.44);
    this.fillLight.position.set(-8, -3, 5);
    this.rimLight = new THREE.DirectionalLight(0xeef5ff, 0.52);
    this.rimLight.position.set(-5, 7, -11);

    this.scene.add(
      this.ambientLight,
      this.hemiLight,
      this.keyLight,
      this.keyLight.target,
      this.fillLight,
      this.rimLight
    );
    this.scene.add(
      this.helpersGroup,
      this.contactShadowGroup,
      this.moleculeGroup,
      this.superposeGroup,
      this.isoGroup,
      this.elfSliceGroup,
      this.modeVecGroup,
      this.overlayGroup,
      this.selectionGroup,
      this.hoverGroup,
      this.previewGroup
    );

    this.applyBackground();
    this.rebuildHelpers();

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.controls.addEventListener('change', this.handleControlsChange);
    this.controls.addEventListener('start', this.handleControlsStart);
    this.controls.addEventListener('end', this.handleControlsEnd);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.requestRender();
  }

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleControlsStart = () => {
    this.callbacks.onCameraStart?.();
    this.requestRender();
  };

  private handleControlsChange = () => {
    this.requestRender();
  };

  private handleControlsEnd = () => {
    if (this.controls.enableDamping) {
      this.dampingFrames = 26;
      this.requestRender();
    }
  };

  private setPointerNdc(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private getViewportSize(): { width: number; height: number } {
    const cw = this.container.clientWidth;
    const ch = this.container.clientHeight;
    if (cw >= 2 && ch >= 2) {
      this.lastViewportSize = { width: cw, height: ch };
      return { width: cw, height: ch };
    }
    return this.lastViewportSize;
  }

  private resolvePixelRatio(pref?: RenderSettings['renderPixelRatio']): number {
    if (pref === 1 || pref === 1.5 || pref === 2) return pref;
    if (this.isSoftwareGl) return 1;
    return Math.min(window.devicePixelRatio || 1, 2);
  }

  private handleResize() {
    if (this.disposed) return;
    if (this.container.clientWidth < 2 || this.container.clientHeight < 2) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.lastViewportSize = { width, height };
    this.renderer.setSize(width, height);
    this.perspCamera.aspect = width / height;
    this.perspCamera.updateProjectionMatrix();
    this.updateOrthoFrustum(width / height);
    this.emitLabels();
    this.requestRender();
  }

  private updateOrthoFrustum(aspect: number) {
    const dist = Math.max(0.5, this.activeCamera.position.distanceTo(this.controls.target));
    const viewHeight = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.perspCamera.fov * 0.5));
    const clipSpan = Math.max(200, dist * 4);
    this.orthoCamera.near = -clipSpan;
    this.orthoCamera.far = clipSpan;
    this.orthoCamera.left = (-viewHeight * aspect) / 2;
    this.orthoCamera.right = (viewHeight * aspect) / 2;
    this.orthoCamera.top = viewHeight / 2;
    this.orthoCamera.bottom = -viewHeight / 2;
    this.orthoCamera.updateProjectionMatrix();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private handleContextRestored = () => {
    if (this.disposed) return;
    this.applyBackground();
    this.rebuildHelpers();
    this.rebuildMolecule();
    this.rebuildSelection();
    this.rebuildModeVectors();
    this.rebuildOverlays();
    this.rebuildIsosurface(true);
    this.rebuildElfSlice();
    this.requestRender();
  };

  private clearHover() {
    if (this.hoveredAtomIdx !== null) {
      this.hoveredAtomIdx = null;
      this.clearGroup(this.hoverGroup);
      this.requestRender();
    }
  }

  private setHoverAtom(idx: number | null) {
    if (idx === this.hoveredAtomIdx) return;
    this.hoveredAtomIdx = idx;
    this.clearGroup(this.hoverGroup);
    if (idx === null || !this.displacedAtoms[idx]) return;

    const a = this.displacedAtoms[idx];
    const preset = RENDER_PRESETS[this.settings.preset] ?? RENDER_PRESETS['glossy-ball-stick'];
    const info = getElement(a.element);
    const radius =
      (preset.useVdw
        ? info.vdwRadius * this.settings.atomScale
        : preset.uniformLicorice
          ? this.settings.bondScale
          : Math.max(0.18, info.covalentRadius * 0.86 + 0.18) * this.settings.atomScale) + 0.06;

    const colorHex = this.toolMode === 'delete' ? '#e11d48' : this.getAccentColor();
    const geo = new THREE.SphereGeometry(radius, 16, 12);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex),
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(a.x, a.y, a.z);
    this.hoverGroup.add(mesh);
    this.requestRender();
  }

  private updateAddPreview(origin: THREE.Vector3, target: THREE.Vector3) {
    this.clearGroup(this.previewGroup);
    const dir = new THREE.Vector3().subVectors(target, origin);
    const rawLen = dir.length();
    if (rawLen < 0.12) return;

    const len = Math.min(2.1, Math.max(0.95, rawLen));
    const dirNorm = dir.clone().normalize();
    const tip = origin.clone().addScaledVector(dirNorm, len);
    const mid = origin.clone().addScaledVector(dirNorm, len * 0.5);
    const accent = new THREE.Color(this.getAccentColor());

    const cylGeo = new THREE.CylinderGeometry(0.065, 0.065, len, 12, 1);
    const cylMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const cyl = new THREE.Mesh(cylGeo, cylMat);
    cyl.position.copy(mid);
    cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirNorm);
    this.previewGroup.add(cyl);

    const sphereGeo = new THREE.SphereGeometry(0.28, 18, 14);
    const sphereMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const sphere = new THREE.Mesh(sphereGeo, sphereMat);
    sphere.position.copy(tip);
    this.previewGroup.add(sphere);
    this.requestRender();
  }

  private handlePointerLeave = () => {
    this.clearHover();
  };

  private handlePointerCancel = (e: PointerEvent) => {
    if (this.boxSelecting) {
      this.boxSelecting = false;
      this.callbacks.onBoxSelectRect(null);
    }
    if (this.draggingAtomIdx !== null) {
      this.draggingAtomIdx = null;
      this.draggingIndices = [];
      this.dragStartPositions.clear();
      this.controls.enabled = true;
    }
    if (this.addingFromAtomIdx !== null || this.addingAtomStart !== null) {
      this.addingFromAtomIdx = null;
      this.addingAtomStart = null;
      this.clearGroup(this.previewGroup);
      this.controls.enabled = true;
    }
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    if (e.button === 2) {
      this.rightDownPos = { x: e.clientX, y: e.clientY };
      return;
    }

    if (e.button === 0 && this.toolMode === 'select') {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.boxSelecting = true;
      this.boxStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 0 && this.toolMode === 'move') {
      this.setPointerNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
      const hits = this.raycaster.intersectObjects(this.atomMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.atomIndex;
        if (typeof idx === 'number' && this.baseAtoms[idx]) {
          e.stopPropagation();
          this.clearHover();
          this.draggingAtomIdx = idx;
          this.draggingIndices = this.selectedAtoms.includes(idx)
            ? this.selectedAtoms.filter((i) => Boolean(this.baseAtoms[i]))
            : [idx];
          this.dragStartPositions.clear();
          for (const mi of this.draggingIndices) {
            const a = this.baseAtoms[mi];
            this.dragStartPositions.set(mi, [a.x, a.y, a.z]);
          }
          const hitAtom = this.baseAtoms[idx];
          const anchor = new THREE.Vector3(hitAtom.x, hitAtom.y, hitAtom.z);
          const camDir = new THREE.Vector3();
          this.activeCamera.getWorldDirection(camDir);
          this.dragPlane.setFromNormalAndCoplanarPoint(camDir, anchor);
          if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.dragOriginHit)) {
            this.dragOriginHit.copy(anchor);
          }
          this.controls.enabled = false;
          this.renderer.domElement.setPointerCapture(e.pointerId);
        }
      }
      return;
    }

    if (e.button === 0 && this.toolMode === 'add') {
      e.stopPropagation();
      e.preventDefault();
      this.setPointerNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);

      const camDir = new THREE.Vector3();
      this.activeCamera.getWorldDirection(camDir);

      // Raycast existing atoms FIRST so click-on-atom & drag-from-atom work reliably
      const hits = this.raycaster.intersectObjects(this.atomMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.atomIndex;
        if (typeof idx === 'number' && this.baseAtoms[idx]) {
          this.clearHover();
          this.addingFromAtomIdx = idx;
          this.addingAtomStart = null;
          const a = this.baseAtoms[idx];
          this.addingAtomOrigin.set(a.x, a.y, a.z);
          this.dragPlane.setFromNormalAndCoplanarPoint(camDir, this.addingAtomOrigin);
          this.controls.enabled = false;
          this.renderer.domElement.setPointerCapture(e.pointerId);
          return;
        }
      }

      // Empty space click -> project onto camera-facing plane through molecular centroid (or origin if empty)
      const c = computeCentroid(this.baseAtoms);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, new THREE.Vector3(c[0], c[1], c[2]));
      const pt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, pt)) {
        this.addingFromAtomIdx = null;
        this.addingAtomStart = pt.clone();
        this.dragOriginHit.copy(pt);
        this.dragPlane.setFromNormalAndCoplanarPoint(camDir, pt);
        this.controls.enabled = false;
        this.renderer.domElement.setPointerCapture(e.pointerId);
      }
      return;
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.boxSelecting) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const x = Math.min(this.boxStart.x, cx);
      const y = Math.min(this.boxStart.y, cy);
      const w = Math.abs(cx - this.boxStart.x);
      const h = Math.abs(cy - this.boxStart.y);
      if (w > 4 || h > 4) {
        this.callbacks.onBoxSelectRect({ x, y, w, h });
      }
      return;
    }

    if (this.addingFromAtomIdx !== null) {
      e.stopPropagation();
      e.preventDefault();
      const pxDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (pxDist > 6) {
        this.setPointerNdc(e);
        this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
        if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragHit)) {
          this.updateAddPreview(this.addingAtomOrigin, this.dragHit);
        }
      } else {
        this.clearGroup(this.previewGroup);
      }
      return;
    }

    if (this.addingAtomStart !== null) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }

    if (this.draggingAtomIdx !== null) {
      this.setPointerNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
      if (this.raycaster.ray.intersectPlane(this.dragPlane, this.dragHit)) {
        const dx = this.dragHit.x - this.dragOriginHit.x;
        const dy = this.dragHit.y - this.dragOriginHit.y;
        const dz = this.dragHit.z - this.dragOriginHit.z;
        for (const mi of this.draggingIndices) {
          const start = this.dragStartPositions.get(mi);
          if (!start) continue;
          this.baseAtoms[mi].x = start[0] + dx;
          this.baseAtoms[mi].y = start[1] + dy;
          this.baseAtoms[mi].z = start[2] + dz;
          this.displacedAtoms[mi].x = start[0] + dx;
          this.displacedAtoms[mi].y = start[1] + dy;
          this.displacedAtoms[mi].z = start[2] + dz;
        }
        this.syncAtomPositions();
        this.rebuildSelection();
        this.rebuildOverlays();
        this.requestRender();
      }
      return;
    }

    // Subtle hover highlight in interactive editing tools when no button is pressed (throttled)
    if (
      e.buttons === 0 &&
      this.atomMeshes.length > 0 &&
      (this.toolMode === 'add' ||
        this.toolMode === 'move' ||
        this.toolMode === 'bond' ||
        this.toolMode === 'delete' ||
        this.toolMode === 'select')
    ) {
      const now = performance.now();
      if (now - this.lastHoverRaycast < 36) return;
      this.lastHoverRaycast = now;
      this.setPointerNdc(e);
      this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
      const hits = this.raycaster.intersectObjects(this.atomMeshes, false);
      const hitIdx = hits.length > 0 && typeof hits[0].object.userData.atomIndex === 'number'
        ? (hits[0].object.userData.atomIndex as number)
        : null;
      this.setHoverAtom(hitIdx);
    } else if (this.hoveredAtomIdx !== null) {
      this.clearHover();
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.boxSelecting) {
      this.boxSelecting = false;
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.callbacks.onBoxSelectRect(null);
      const rect = this.renderer.domElement.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const x1 = Math.min(this.boxStart.x, cx);
      const y1 = Math.min(this.boxStart.y, cy);
      const x2 = Math.max(this.boxStart.x, cx);
      const y2 = Math.max(this.boxStart.y, cy);

      if (x2 - x1 > 6 || y2 - y1 > 6) {
        const width = rect.width;
        const height = rect.height;
        const hits: number[] = [];
        this.displacedAtoms.forEach((a, idx) => {
          const v = new THREE.Vector3(a.x, a.y, a.z).project(this.activeCamera);
          if (v.z < -1 || v.z > 1) return;
          const sx = (v.x * 0.5 + 0.5) * width;
          const sy = (-v.y * 0.5 + 0.5) * height;
          if (sx >= x1 && sx <= x2 && sy >= y1 && sy <= y2) {
            hits.push(idx);
          }
        });
        this.callbacks.onBoxSelectEnd(hits, e.shiftKey);
        return;
      }
      // Small click in select mode falls through to atom raycast below
    }

    if (this.addingFromAtomIdx !== null) {
      e.stopPropagation();
      e.preventDefault();
      const idx = this.addingFromAtomIdx;
      const origin = this.addingAtomOrigin.clone();
      this.addingFromAtomIdx = null;
      this.clearGroup(this.previewGroup);
      this.controls.enabled = true;
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const pxDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (pxDist > 6) {
        this.setPointerNdc(e);
        this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
        const pt = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(this.dragPlane, pt)) {
          const dir = new THREE.Vector3().subVectors(pt, origin);
          if (dir.length() > 0.15) {
            this.callbacks.onAtomClick(idx, e.shiftKey, [dir.x, dir.y, dir.z]);
            return;
          }
        }
      }
      this.callbacks.onAtomClick(idx, e.shiftKey);
      return;
    }

    if (this.addingAtomStart !== null) {
      e.stopPropagation();
      e.preventDefault();
      const start = this.addingAtomStart.clone();
      this.addingAtomStart = null;
      this.controls.enabled = true;
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const pxDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (pxDist > 6) {
        this.setPointerNdc(e);
        this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
        const pt = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(this.dragPlane, pt)) {
          const direction = new THREE.Vector3().subVectors(pt, start);
          if (direction.length() > 0.15) {
            this.callbacks.onAddAtomEmpty([start.x, start.y, start.z], [direction.x, direction.y, direction.z]);
            return;
          }
        }
      }
      this.callbacks.onAddAtomEmpty([start.x, start.y, start.z]);
      return;
    }

    if (this.draggingAtomIdx !== null) {
      const moved = this.draggingIndices
        .filter((mi) => Boolean(this.baseAtoms[mi]))
        .map((mi) => ({ idx: mi, pos: [this.baseAtoms[mi].x, this.baseAtoms[mi].y, this.baseAtoms[mi].z] as Vec3 }));
      this.draggingAtomIdx = null;
      this.draggingIndices = [];
      this.dragStartPositions.clear();
      this.controls.enabled = true;
      try {
        this.renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      if (moved.length > 0) this.callbacks.onAtomsMoveEnd(moved);
      return;
    }

    if (e.button === 2) {
      const down = this.rightDownPos;
      this.rightDownPos = null;
      if (down && this.callbacks.onContextMenu) {
        const rdx = e.clientX - down.x;
        const rdy = e.clientY - down.y;
        if (rdx * rdx + rdy * rdy <= 25) {
          this.setPointerNdc(e);
          this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
          const hits = this.raycaster.intersectObjects(this.atomMeshes, false);
          const atomIndex =
            hits.length > 0 && typeof hits[0].object.userData.atomIndex === 'number'
              ? (hits[0].object.userData.atomIndex as number)
              : null;
          const rect = this.renderer.domElement.getBoundingClientRect();
          this.callbacks.onContextMenu({
            atomIndex,
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
          });
        }
      }
      return;
    }

    if (e.button !== 0) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 25) return;

    this.setPointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);

    const hits = this.raycaster.intersectObjects(this.atomMeshes, false);
    if (hits.length > 0) {
      const idx = hits[0].object.userData.atomIndex;
      if (typeof idx === 'number') {
        this.callbacks.onAtomClick(idx, e.shiftKey);
      }
      return;
    }

    // Clicked empty space in Select mode -> clear selection (unless holding shift)
    if (this.toolMode === 'select' && !e.shiftKey) {
      this.callbacks.onBoxSelectEnd([], false);
      return;
    }

    // Fallback: clicked empty space in Add mode
    if (this.toolMode === 'add') {
      const c = computeCentroid(this.baseAtoms);
      const camDir = new THREE.Vector3();
      this.activeCamera.getWorldDirection(camDir);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, new THREE.Vector3(c[0], c[1], c[2]));
      const pt = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, pt)) {
        this.callbacks.onAddAtomEmpty([pt.x, pt.y, pt.z]);
      }
    }
  };

  public setToolMode(mode: ToolMode) {
    this.toolMode = mode;
    this.clearHover();
    this.clearGroup(this.previewGroup);
    if (this.draggingAtomIdx !== null) {
      this.draggingAtomIdx = null;
      this.draggingIndices = [];
      this.dragStartPositions.clear();
      this.controls.enabled = true;
    }
    if (this.addingFromAtomIdx !== null || this.addingAtomStart !== null) {
      this.addingFromAtomIdx = null;
      this.addingAtomStart = null;
      this.controls.enabled = true;
    }

    if (mode === 'select' || mode === 'add') {
      // Left button dedicated to marquee selection or atom building; right-drag smoothly orbits!
      this.controls.enableRotate = true;
      this.controls.enablePan = false;
      this.controls.mouseButtons = {
        LEFT: null as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    } else if (mode === 'pan') {
      this.controls.enableRotate = true;
      this.controls.enablePan = true;
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    } else {
      this.controls.enableRotate = true;
      this.controls.enablePan = true;
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      };
    }

    this.renderer.domElement.style.cursor =
      mode === 'add'
        ? 'crosshair'
        : mode === 'delete'
          ? 'not-allowed'
          : mode === 'move'
            ? 'move'
            : mode === 'select'
              ? 'default'
              : 'grab';
  }

  public setProjection(proj: CameraProjection) {
    if (proj === this.projection) return;
    this.projection = proj;
    const prevPos = this.activeCamera.position.clone();
    const prevTarget = this.controls.target.clone();
    const prevUp = this.activeCamera.up.clone();
    const { width, height } = this.getViewportSize();

    if (proj === 'orthographic') {
      this.orthoCamera.zoom = 1;
      this.activeCamera = this.orthoCamera;
      this.activeCamera.position.copy(prevPos);
      this.activeCamera.up.copy(prevUp);
      this.controls.object = this.activeCamera;
      this.controls.target.copy(prevTarget);
      this.updateOrthoFrustum(width / height);
    } else {
      const orthoZoom = Math.max(0.05, this.orthoCamera.zoom || 1);
      const offset = prevPos.clone().sub(prevTarget).multiplyScalar(1 / orthoZoom);
      this.orthoCamera.zoom = 1;
      this.activeCamera = this.perspCamera;
      this.activeCamera.position.copy(prevTarget).add(offset);
      this.activeCamera.up.copy(prevUp);
      this.controls.object = this.activeCamera;
      this.controls.target.copy(prevTarget);
      this.perspCamera.aspect = width / height;
      this.perspCamera.updateProjectionMatrix();
    }
    this.controls.update();
    this.emitLabels();
    this.requestRender();
  }

  public setCameraAxis(axis: 'x' | 'y' | 'z' | 'fit') {
    if (this.baseAtoms.length === 0) return;
    const c = computeCentroid(this.baseAtoms);
    const target = new THREE.Vector3(c[0], c[1], c[2]);

    let maxR = 1.6;
    for (const a of this.baseAtoms) {
      const dx = a.x - c[0];
      const dy = a.y - c[1];
      const dz = a.z - c[2];
      maxR = Math.max(maxR, Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.8);
    }
    if (this.cube && this.settings.showIso) {
      maxR = Math.max(maxR, 3.3);
    }
    const dist = Math.max(4.5, maxR * 2.65);

    this.controls.target.copy(target);
    if (axis === 'x') {
      this.activeCamera.position.set(target.x + dist, target.y, target.z);
      this.activeCamera.up.set(0, 1, 0);
    } else if (axis === 'y') {
      this.activeCamera.position.set(target.x, target.y + dist, target.z + 0.001);
      this.activeCamera.up.set(0, 0, -1);
    } else if (axis === 'z') {
      this.activeCamera.position.set(target.x, target.y, target.z + dist);
      this.activeCamera.up.set(0, 1, 0);
    } else {
      this.activeCamera.position.set(target.x + dist * 0.28, target.y + dist * 0.22, target.z + dist * 0.94);
      this.activeCamera.up.set(0, 1, 0);
    }
    if (this.projection === 'orthographic') {
      const { width, height } = this.getViewportSize();
      this.orthoCamera.zoom = 1;
      this.updateOrthoFrustum(width / height);
    }
    this.controls.update();
    this.emitLabels();
    this.requestRender();
  }

  public getCameraPose(): { pos: Vec3; target: Vec3; up: Vec3; zoom?: number } {
    const p = this.activeCamera.position;
    const t = this.controls.target;
    const u = this.activeCamera.up;
    return {
      pos: [p.x, p.y, p.z],
      target: [t.x, t.y, t.z],
      up: [u.x, u.y, u.z],
      zoom: this.projection === 'orthographic' ? this.orthoCamera.zoom : undefined,
    };
  }

  public setCameraPose(pose: { pos: Vec3; target: Vec3; up: Vec3; zoom?: number }) {
    this.activeCamera.position.set(pose.pos[0], pose.pos[1], pose.pos[2]);
    this.controls.target.set(pose.target[0], pose.target[1], pose.target[2]);
    this.activeCamera.up.set(pose.up[0], pose.up[1], pose.up[2]);
    if (this.projection === 'orthographic' && typeof pose.zoom === 'number' && Number.isFinite(pose.zoom)) {
      this.orthoCamera.zoom = Math.max(0.05, pose.zoom);
      this.orthoCamera.updateProjectionMatrix();
    }
    this.controls.update();
    this.emitLabels();
    this.requestRender();
  }

  public focusAtom(idx: number) {
    const atom = this.displacedAtoms[idx];
    if (!atom) return;
    const target = new THREE.Vector3(atom.x, atom.y, atom.z);
    const offset = this.activeCamera.position.clone().sub(this.controls.target);
    const desiredDist = Math.min(Math.max(offset.length(), 3.6), 6.5);
    if (offset.lengthSq() < 0.01) offset.set(0.3, 0.25, 1);
    offset.normalize().multiplyScalar(desiredDist);
    this.controls.target.copy(target);
    this.activeCamera.position.copy(target).add(offset);
    if (this.projection === 'orthographic') {
      const { width, height } = this.getViewportSize();
      this.orthoCamera.zoom = 1;
      this.updateOrthoFrustum(width / height);
    }
    this.controls.update();
    this.emitLabels();
    this.requestRender();
  }

  public setTheme(_theme: 'dark' | 'light') {
    this.applyBackground();
    this.rebuildHelpers();
    this.rebuildMolecule();
    this.rebuildSelection();
    this.rebuildModeVectors();
    this.rebuildOverlays();
    this.requestRender();
  }

  public refreshAccent() {
    this.rebuildSelection();
    this.rebuildModeVectors();
    this.rebuildOverlays();
    this.requestRender();
  }

  private getEffectiveBgHex(): string {
    return resolveCanvasBgHex(this.settings.canvasBgId, this.settings.canvasBgOverride);
  }

  private isViewportLight(): boolean {
    const hex = this.getEffectiveBgHex();
    const c = new THREE.Color(hex);
    return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b > 0.55;
  }

  private getShadowDiscTexture(): THREE.CanvasTexture {
    if (this.shadowDiscTexture) return this.shadowDiscTexture;
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
      grad.addColorStop(0, 'rgba(12, 16, 26, 0.55)');
      grad.addColorStop(0.45, 'rgba(12, 16, 26, 0.22)');
      grad.addColorStop(0.78, 'rgba(12, 16, 26, 0.05)');
      grad.addColorStop(1, 'rgba(12, 16, 26, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.shadowDiscTexture = tex;
    return tex;
  }

  private getMoleculeBounds(): { centroid: Vec3; radius: number; minY: number } {
    if (this.displacedAtoms.length === 0) {
      return { centroid: [0, 0, 0], radius: 2.0, minY: -1.0 };
    }
    const c = computeCentroid(this.displacedAtoms);
    let maxR = 1.4;
    let minY = Infinity;
    for (const a of this.displacedAtoms) {
      const d = Math.hypot(a.x - c[0], a.y - c[1], a.z - c[2]) + 0.7;
      if (d > maxR) maxR = d;
      if (a.y < minY) minY = a.y;
    }
    return { centroid: c, radius: maxR, minY: Number.isFinite(minY) ? minY : -1.0 };
  }

  private syncDepthFog() {
    if (!this.settings.depthCueing || this.displacedAtoms.length === 0) {
      this.scene.fog = null;
      return;
    }
    const bgHex = this.getEffectiveBgHex();
    const { centroid, radius } = this.getMoleculeBounds();
    const centerVec = new THREE.Vector3(centroid[0], centroid[1], centroid[2]);
    const camDist = this.activeCamera.position.distanceTo(centerVec);
    const near = Math.max(0.4, camDist - radius * 0.45);
    const far = Math.max(near + 2.5, camDist + radius * 2.15);
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.set(bgHex);
      this.scene.fog.near = near;
      this.scene.fog.far = far;
    } else {
      this.scene.fog = new THREE.Fog(bgHex, near, far);
    }
  }

  private rebuildContactShadow() {
    this.clearGroup(this.contactShadowGroup);
    const { centroid, radius, minY } = this.getMoleculeBounds();
    // Keep studio key light centered on the active molecule even for off-origin structures
    const lightScale = Math.max(1, radius / 6);
    this.keyLight.target.position.set(centroid[0], centroid[1], centroid[2]);
    this.keyLight.target.updateMatrixWorld();
    this.keyLight.position.set(
      centroid[0] + 7 * lightScale,
      centroid[1] + 9 * lightScale,
      centroid[2] + 10 * lightScale
    );

    if (!this.settings.studioShadows || this.displacedAtoms.length === 0) return;
    const discSize = Math.max(2.6, radius * 2.5);
    const geo = new THREE.PlaneGeometry(discSize, discSize);
    const mat = new THREE.MeshBasicMaterial({
      map: this.getShadowDiscTexture(),
      transparent: true,
      opacity: this.isViewportLight() ? 0.36 : 0.48,
      depthWrite: false,
    });
    const plane = new THREE.Mesh(geo, mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(centroid[0], minY - 0.85, centroid[2]);
    this.contactShadowGroup.add(plane);

    // Update tight directional shadow camera frustum around molecule centroid
    const d = Math.max(3.5, radius * 1.45);
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = Math.max(45, radius * 6);
    this.keyLight.shadow.camera.updateProjectionMatrix();
  }

  private applyBackground() {
    const preset = RENDER_PRESETS[this.settings.preset] ?? RENDER_PRESETS['glossy-ball-stick'];
    this.scene.background = new THREE.Color(this.getEffectiveBgHex());
    this.ambientLight.intensity = preset.material === 'toon' ? 0.95 : this.settings.ambientIntensity;
    this.keyLight.intensity = preset.material === 'toon' ? 0.72 : this.settings.lightIntensity;
    this.fillLight.intensity = preset.material === 'matte' ? 0.56 : 0.42;
    this.rimLight.intensity = preset.material === 'toon' ? 0.2 : Math.max(0.28, this.settings.lightIntensity * 0.48);
    this.keyLight.castShadow = !this.isSoftwareGl && Boolean(this.settings.studioShadows) && preset.material !== 'toon';
    this.syncDepthFog();
  }

  private rebuildHelpers() {
    this.clearGroup(this.helpersGroup);
    const isLight = this.isViewportLight();
    if (this.settings.showGrid) {
      const gridColor = isLight ? 0xd0d6e2 : 0x2a3145;
      const grid = new THREE.GridHelper(12, 12, gridColor, gridColor);
      grid.position.y = -2.2;
      const mat = Array.isArray(grid.material) ? grid.material : [grid.material];
      mat.forEach((m) => {
        m.transparent = true;
        m.opacity = isLight ? 0.65 : 0.45;
      });
      this.helpersGroup.add(grid);
    }
    if (this.settings.showAxes) {
      const axes = new THREE.AxesHelper(2.2);
      this.helpersGroup.add(axes);
    }
  }

  public updateSettings(settings: RenderSettings) {
    const prevIsoKey = `${this.settings.isoValue}|${this.settings.showIso}|${this.settings.elfColorMode}`;
    const prevSliceKey = `${this.settings.showElfSlice}|${this.settings.elfSliceAxis}|${this.settings.elfSliceOffset}|${this.settings.elfSlicePalette ?? 'rainbow'}|${(this.settings.elfSliceAtoms ?? []).join(',')}|${this.settings.canvasBgId}|${this.settings.canvasBgOverride}`;
    const prevStyleKey = `${this.settings.preset}|${this.settings.canvasBgId}|${this.settings.canvasBgOverride}|${this.settings.atomScale}|${this.settings.bondScale}|${this.settings.outlineWidth}|${this.settings.showPartialBonds}|${this.settings.showHBonds}|${this.settings.colorByCharge}|${this.settings.sphereQuality}|${Boolean(this.settings.studioShadows)}|${JSON.stringify(this.settings.customColors)}`;
    const prevHelpersKey = `${this.settings.showAxes}|${this.settings.showGrid}|${this.settings.canvasBgOverride}|${this.settings.canvasBgId}`;
    const prevPr = this.settings.renderPixelRatio;
    this.settings = settings;

    if (prevPr !== settings.renderPixelRatio) {
      const { width, height } = this.getViewportSize();
      this.renderer.setPixelRatio(this.resolvePixelRatio(settings.renderPixelRatio));
      this.renderer.setSize(width, height);
    }

    this.applyBackground();

    const newHelpersKey = `${settings.showAxes}|${settings.showGrid}|${settings.canvasBgOverride}|${settings.canvasBgId}`;
    if (prevHelpersKey !== newHelpersKey) {
      this.rebuildHelpers();
    }

    const newStyleKey = `${settings.preset}|${settings.canvasBgId}|${settings.canvasBgOverride}|${settings.atomScale}|${settings.bondScale}|${settings.outlineWidth}|${settings.showPartialBonds}|${settings.showHBonds}|${settings.colorByCharge}|${settings.sphereQuality}|${Boolean(settings.studioShadows)}|${JSON.stringify(settings.customColors)}`;
    if (prevStyleKey !== newStyleKey) {
      this.rebuildMolecule();
      this.rebuildContactShadow();
      this.rebuildSuperposition();
      this.rebuildSelection();
    }

    const newIsoKey = `${settings.isoValue}|${settings.showIso}|${settings.elfColorMode}`;
    if (prevIsoKey !== newIsoKey) {
      this.rebuildIsosurface(false);
    } else {
      this.updateIsosurfaceAppearance();
    }

    const newSliceKey = `${settings.showElfSlice}|${settings.elfSliceAxis}|${settings.elfSliceOffset}|${settings.elfSlicePalette ?? 'rainbow'}|${(settings.elfSliceAtoms ?? []).join(',')}|${settings.canvasBgId}|${settings.canvasBgOverride}`;
    if (prevSliceKey !== newSliceKey) {
      this.rebuildElfSlice();
    }

    this.rebuildModeVectors();
    this.rebuildOverlays();
    this.emitLabels();
    this.requestRender();
  }

  public setGeometry(atoms: Atom[], dipoleVector?: Vec3, shouldFit = false, bondsOverride?: Bond[] | null) {
    this.clearHover();
    this.baseAtoms = atoms.map((a) => ({ ...a }));
    this.displacedAtoms = atoms.map((a) => ({ ...a }));
    this.customBonds = bondsOverride ? bondsOverride.map((b) => ({ ...b })) : null;
    this.bonds = this.customBonds ?? inferBonds(this.baseAtoms);
    this.dipoleVector = dipoleVector;
    this.rebuildMolecule();
    this.rebuildContactShadow();
    this.rebuildSelection();
    this.rebuildModeVectors();
    this.rebuildOverlays();
    if (this.settings.showElfSlice && this.settings.elfSliceAxis === 'atoms') {
      this.rebuildElfSlice();
    }
    if (shouldFit) this.setCameraAxis('fit');
    this.syncDepthFog();
    this.emitLabels();
    this.requestRender();
  }

  public setOverlayAtoms(atoms: Atom[] | null, colorHex = '#06b6d4') {
    this.overlayAtoms = atoms ? atoms.map((a) => ({ ...a })) : null;
    this.overlayColorHex = colorHex;
    this.rebuildSuperposition();
    this.requestRender();
  }

  private rebuildSuperposition() {
    this.clearGroup(this.superposeGroup);
    if (!this.overlayAtoms || this.overlayAtoms.length === 0) return;

    const color = new THREE.Color(this.overlayColorHex);
    const atomMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.35,
      metalness: 0.08,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    const bondMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.45,
      metalness: 0.05,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });

    for (const a of this.overlayAtoms) {
      const info = getElement(a.element);
      const radius = Math.max(0.14, info.covalentRadius * 0.72 + 0.14) * this.settings.atomScale;
      const geo = new THREE.SphereGeometry(radius, 18, 14);
      const mesh = new THREE.Mesh(geo, atomMat.clone());
      mesh.position.set(a.x, a.y, a.z);
      this.superposeGroup.add(mesh);
    }

    const overlayBonds = inferBonds(this.overlayAtoms);
    const up = new THREE.Vector3(0, 1, 0);
    const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 12, 1);
    const r = Math.max(0.045, this.settings.bondScale * 0.75);

    for (const b of overlayBonds) {
      const aa = this.overlayAtoms[b.a];
      const ab = this.overlayAtoms[b.b];
      if (!aa || !ab) continue;
      const p1 = new THREE.Vector3(aa.x, aa.y, aa.z);
      const p2 = new THREE.Vector3(ab.x, ab.y, ab.z);
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 1e-4) continue;
      const mid = new THREE.Vector3().addVectors(p1, p2).multiplyScalar(0.5);
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize());
      const mesh = new THREE.Mesh(cylGeo.clone(), bondMat.clone());
      mesh.position.copy(mid);
      mesh.quaternion.copy(quat);
      mesh.scale.set(r, len, r);
      this.superposeGroup.add(mesh);
    }

    cylGeo.dispose();
    atomMat.dispose();
    bondMat.dispose();
  }

  public setOrbitalBasis(basis: OrbitalBasis | null) {
    this.orbitalBasis = basis;
  }

  public setCube(cube: CubeVolume | null) {
    this.cube = cube;
    this.lastIsoKey = '';
    this.lastIsoCube = null;
    this.callbacks.onEspRangeChange?.(null, null);
    this.rebuildIsosurface(true);
    this.rebuildElfSlice();
    this.requestRender();
  }

  public setSelectedAtoms(indices: number[]) {
    this.selectedAtoms = indices;
    this.rebuildSelection();
    this.requestRender();
  }

  public setFrozenAtoms(indices: number[]) {
    this.frozenAtoms = indices;
    this.rebuildSelection();
    this.requestRender();
  }

  public setMeasurements(measurements: Measurement[]) {
    this.measurements = measurements;
    this.rebuildOverlays();
    this.emitLabels();
    this.requestRender();
  }

  public setVibrationalMode(mode: VibrationalMode | null, playing: boolean) {
    this.activeMode = mode;
    this.modePlaying = playing;
    if (!mode || !playing) {
      this.modePhase = 0;
      this.displacedAtoms = this.baseAtoms.map((a) => ({ ...a }));
      this.syncAtomPositions();
    }
    this.lastTime = performance.now();
    this.rebuildModeVectors();
    this.rebuildOverlays();
    this.emitLabels();
    this.requestRender();
  }

  private clearGroup(group: THREE.Group) {
    // Recursively dispose geometries & materials (including nested ArrowHelper line/cone children)
    group.traverse((obj) => {
      if (obj === group) return;
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => m?.dispose());
      }
    });
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  private getChargeColorHex(q: number): string {
    const norm = Math.max(-1, Math.min(1, q / Math.max(0.15, this.maxAbsCharge)));
    const neutral = new THREE.Color('#eef2f7');
    const neg = new THREE.Color('#dc2626');
    const pos = new THREE.Color('#2563eb');
    const c = norm < 0
      ? neutral.clone().lerp(neg, Math.min(1, -norm))
      : neutral.clone().lerp(pos, Math.min(1, norm));
    return `#${c.getHexString()}`;
  }

  private getAtomColor(element: string, atomIdx?: number): string {
    if (this.settings.colorByCharge && atomIdx !== undefined) {
      return this.getChargeColorHex(this.resolvedCharges[atomIdx] ?? 0);
    }
    const custom = this.settings.customColors[element];
    if (custom) return custom;
    const preset = RENDER_PRESETS[this.settings.preset] ?? RENDER_PRESETS['glossy-ball-stick'];
    if (preset.palette === 'classic-split') {
      return CLASSIC_SPLIT_COLORS[element] ?? getElement(element).cpkColor;
    }
    const info = getElement(element);
    if (preset.palette === 'pastel') return info.pastelColor;
    if (preset.palette === 'ink') return info.inkColor;
    return info.cpkColor;
  }

  /**
   * BackSide outline material for atom spheres in Paper & Ink mode.
   * Pulls the rear hemisphere forward toward the equatorial plane (z_back <= z_center <= z_front)
   * so bonds receding behind the atom cannot slice a thin gap inside the atom's ink ring.
   */
  private makeAtomOutlineMaterial(outlineRadius: number, colorHex = 0x11151e): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uOutlineRadius: { value: outlineRadius },
      },
      vertexShader: `
        uniform float uOutlineRadius;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vec3 vNorm = normalize(normalMatrix * normal);
          float behindCenter = max(0.0, -vNorm.z);
          mvPosition.z += behindCenter * uOutlineRadius * 0.98;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        void main() {
          gl_FragColor = vec4(uColor, 1.0);
        }
      `,
    });
  }

  /**
   * BackSide outline material for bond cylinders in Paper & Ink mode.
   * Uses the stencil buffer (stencil !== 1) so the bond outline never pokes through
   * FrontSide atom spheres or neighboring double/triple bond cylinders, while remaining
   * full-length so no concentric-tube seam can ever appear.
   */
  private makeBondOutlineMaterial(colorHex = 0x11151e): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.BackSide,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.NotEqualStencilFunc,
      stencilFail: THREE.KeepStencilOp,
      stencilZFail: THREE.KeepStencilOp,
      stencilZPass: THREE.KeepStencilOp,
    });
  }

  private enableBodyStencil(mat: THREE.Material): void {
    mat.stencilWrite = true;
    mat.stencilRef = 1;
    mat.stencilFunc = THREE.AlwaysStencilFunc;
    mat.stencilFail = THREE.KeepStencilOp;
    mat.stencilZFail = THREE.KeepStencilOp;
    mat.stencilZPass = THREE.ReplaceStencilOp;
  }

  private makeMaterial(colorHex: string): THREE.Material {
    const preset = RENDER_PRESETS[this.settings.preset] ?? RENDER_PRESETS['glossy-ball-stick'];
    if (preset.material === 'toon') {
      return new THREE.MeshToonMaterial({
        color: new THREE.Color(colorHex),
        gradientMap: this.toonGradient,
      });
    }
    if (preset.material === 'matte') {
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorHex),
        roughness: 0.76,
        metalness: 0.03,
      });
    }
    if (preset.material === 'ceramic') {
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colorHex),
        roughness: 0.36,
        metalness: 0.02,
        clearcoat: 0.72,
        clearcoatRoughness: 0.24,
        sheen: 0.28,
        sheenRoughness: 0.5,
      });
    }
    if (preset.material === 'metallic') {
      return new THREE.MeshStandardMaterial({
        color: new THREE.Color(colorHex),
        roughness: 0.2,
        metalness: 0.78,
      });
    }
    if (preset.material === 'glass') {
      return new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colorHex),
        roughness: 0.08,
        metalness: 0.02,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        transparent: true,
        opacity: 0.64,
        depthWrite: true,
      });
    }
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 0.55,
      clearcoatRoughness: 0.16,
    });
  }

  private rebuildMolecule() {
    this.clearGroup(this.moleculeGroup);
    this.atomMeshes = [];
    this.atomOutlineMeshes = [];
    this.bondEntries = [];
    this.partialBondEntries = [];
    this.hBondEntries = [];

    const { charges } = resolveAtomicCharges(this.displacedAtoms, this.bonds);
    this.resolvedCharges = charges;
    let maxQ = 0.15;
    for (const q of charges) {
      const aq = Math.abs(q);
      if (aq > maxQ) maxQ = aq;
    }
    this.maxAbsCharge = maxQ;

    const preset = RENDER_PRESETS[this.settings.preset] ?? RENDER_PRESETS['glossy-ball-stick'];
    const outlineWidth = preset.id === 'paper-ink' ? Math.max(0, this.settings.outlineWidth) : 0;
    const bondColor =
      this.settings.bondColorOverride ||
      (this.isViewportLight() ? preset.bondColorLight : preset.bondColorDark);

    const segs =
      this.settings.sphereQuality === 'low' ? [18, 14]
        : this.settings.sphereQuality === 'high' ? [48, 36]
          : [32, 24];

    this.displacedAtoms.forEach((atom, idx) => {
      const info = getElement(atom.element);
      const radius = preset.useVdw
        ? info.vdwRadius * this.settings.atomScale
        : preset.uniformLicorice
          ? this.settings.bondScale
          : Math.max(0.18, info.covalentRadius * 0.86 + 0.18) * this.settings.atomScale;

      const geo = new THREE.SphereGeometry(radius, segs[0], segs[1]);
      const mat = this.makeMaterial(this.getAtomColor(atom.element, idx));
      if (outlineWidth > 0) this.enableBodyStencil(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(atom.x, atom.y, atom.z);
      mesh.renderOrder = 0;
      mesh.castShadow = !this.isSoftwareGl && Boolean(this.settings.studioShadows);
      mesh.receiveShadow = !this.isSoftwareGl && Boolean(this.settings.studioShadows);
      mesh.userData = { atomIndex: idx };
      this.moleculeGroup.add(mesh);
      this.atomMeshes.push(mesh);

      if (outlineWidth > 0) {
        const outRadius = radius + outlineWidth;
        const outGeo = new THREE.SphereGeometry(outRadius, segs[0], segs[1]);
        const outMat = this.makeAtomOutlineMaterial(outRadius, 0x11151e);
        const outMesh = new THREE.Mesh(outGeo, outMat);
        outMesh.position.copy(mesh.position);
        outMesh.renderOrder = 1;
        this.moleculeGroup.add(outMesh);
        this.atomOutlineMeshes.push(outMesh);
      }
    });

    if (preset.showBonds && this.settings.bondScale > 0.01) {
      const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1);
      const outCylGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
      const dashCount = 6;
      const splitBonds = Boolean(preset.splitBonds || this.settings.colorByCharge);
      for (const bond of this.bonds) {
        const colA = this.displacedAtoms[bond.a] ? this.getAtomColor(this.displacedAtoms[bond.a].element, bond.a) : bondColor;
        const colB = this.displacedAtoms[bond.b] ? this.getAtomColor(this.displacedAtoms[bond.b].element, bond.b) : bondColor;

        if (bond.partial) {
          if (!this.settings.showPartialBonds) continue;
          const segments: THREE.Mesh[] = [];
          const outlines: THREE.Mesh[] = [];
          for (let s = 0; s < dashCount; s += 1) {
            const segColor = splitBonds ? (s < dashCount / 2 ? colA : colB) : bondColor;
            const mat = this.makeMaterial(segColor);
            if ('transparent' in mat) {
              mat.transparent = true;
              mat.opacity = 0.85;
            }
            if (outlineWidth > 0) this.enableBodyStencil(mat);
            const seg = new THREE.Mesh(cylGeo.clone(), mat);
            seg.renderOrder = 0;
            this.moleculeGroup.add(seg);
            segments.push(seg);

            if (outlineWidth > 0) {
              const outMat = this.makeBondOutlineMaterial(0x11151e);
              const outSeg = new THREE.Mesh(outCylGeo.clone(), outMat);
              outSeg.renderOrder = 1;
              this.moleculeGroup.add(outSeg);
              outlines.push(outSeg);
            }
          }
          this.partialBondEntries.push({ a: bond.a, b: bond.b, segments, outlines });
          continue;
        }

        const rawOrder = bond.order ?? 1;
        const isAromatic = Math.abs(rawOrder - 1.5) < 0.05;
        const order = isAromatic ? 1.5 : Math.max(1, Math.min(3, Math.round(rawOrder)));
        const solidCount = isAromatic ? 1 : order;
        const meshes: THREE.Mesh[] = [];
        const outlines: THREE.Mesh[] = [];
        const halves = splitBonds ? 2 : 1;
        for (let k = 0; k < solidCount; k += 1) {
          for (let h = 0; h < halves; h += 1) {
            const cHex = splitBonds ? (h === 0 ? colA : colB) : bondColor;
            const mat = this.makeMaterial(cHex);
            if (outlineWidth > 0) this.enableBodyStencil(mat);
            const mesh = new THREE.Mesh(cylGeo.clone(), mat);
            mesh.renderOrder = 0;
            mesh.castShadow = !this.isSoftwareGl && Boolean(this.settings.studioShadows);
            mesh.receiveShadow = !this.isSoftwareGl && Boolean(this.settings.studioShadows);
            this.moleculeGroup.add(mesh);
            meshes.push(mesh);

            if (outlineWidth > 0) {
              const outMat = this.makeBondOutlineMaterial(0x11151e);
              const outline = new THREE.Mesh(outCylGeo.clone(), outMat);
              outline.renderOrder = 1;
              this.moleculeGroup.add(outline);
              outlines.push(outline);
            }
          }
        }

        let aromaticDashes: THREE.Mesh[] | undefined;
        let aromaticDashOutlines: THREE.Mesh[] | undefined;
        if (isAromatic) {
          const aroDashCount = 5;
          aromaticDashes = [];
          aromaticDashOutlines = [];
          for (let s = 0; s < aroDashCount; s += 1) {
            const segColor = splitBonds ? (s < aroDashCount / 2 ? colA : colB) : bondColor;
            const mat = this.makeMaterial(segColor);
            if (outlineWidth > 0) this.enableBodyStencil(mat);
            const seg = new THREE.Mesh(cylGeo.clone(), mat);
            seg.renderOrder = 0;
            seg.castShadow = !this.isSoftwareGl && Boolean(this.settings.studioShadows);
            seg.receiveShadow = !this.isSoftwareGl && Boolean(this.settings.studioShadows);
            this.moleculeGroup.add(seg);
            aromaticDashes.push(seg);

            if (outlineWidth > 0) {
              const outMat = this.makeBondOutlineMaterial(0x11151e);
              const outSeg = new THREE.Mesh(outCylGeo.clone(), outMat);
              outSeg.renderOrder = 1;
              this.moleculeGroup.add(outSeg);
              aromaticDashOutlines.push(outSeg);
            }
          }
        }

        this.bondEntries.push({
          a: bond.a,
          b: bond.b,
          meshes,
          outlines,
          aromaticDashes,
          aromaticDashOutlines,
          order,
          split: splitBonds,
        });
      }

      // Non-covalent hydrogen bonds (D–H···A) as subtle turquoise dashed cylinders
      if (this.settings.showHBonds) {
        const hbonds = detectHydrogenBonds(this.displacedAtoms, this.bonds);
        const hBondColor = this.isViewportLight() ? '#0d9488' : '#2dd4bf';
        const hDashCount = 7;
        for (const hb of hbonds) {
          const segments: THREE.Mesh[] = [];
          for (let s = 0; s < hDashCount; s += 1) {
            const mat = new THREE.MeshBasicMaterial({
              color: new THREE.Color(hBondColor),
              transparent: true,
              opacity: 0.78,
            });
            const seg = new THREE.Mesh(cylGeo.clone(), mat);
            this.moleculeGroup.add(seg);
            segments.push(seg);
          }
          this.hBondEntries.push({ a: hb.hydrogen, b: hb.acceptor, segments });
        }
      }

      cylGeo.dispose();
      outCylGeo.dispose();
    }

    this.syncBondTransforms();
  }

  private syncAtomPositions() {
    for (let i = 0; i < this.displacedAtoms.length; i += 1) {
      const a = this.displacedAtoms[i];
      if (this.atomMeshes[i]) this.atomMeshes[i].position.set(a.x, a.y, a.z);
      if (this.atomOutlineMeshes[i]) this.atomOutlineMeshes[i].position.set(a.x, a.y, a.z);
    }
    this.syncBondTransforms();
  }

  private syncBondTransforms() {
    const preset = RENDER_PRESETS[this.settings.preset] ?? RENDER_PRESETS['glossy-ball-stick'];
    const outlineWidth = preset.id === 'paper-ink' ? Math.max(0, this.settings.outlineWidth) : 0;
    const up = new THREE.Vector3(0, 1, 0);

    for (const entry of this.bondEntries) {
      const aa = this.displacedAtoms[entry.a];
      const ab = this.displacedAtoms[entry.b];
      if (!aa || !ab) continue;

      const p1 = new THREE.Vector3(aa.x, aa.y, aa.z);
      const p2 = new THREE.Vector3(ab.x, ab.y, ab.z);
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 1e-4) continue;

      const dirNorm = dir.clone().normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(up, dirNorm);

      // Compute in-plane perpendicular axis for double/triple/aromatic bonds.
      // For aromatic bonds (1.5), sum aromatic neighbor directions so +perp points cleanly INSIDE the ring.
      const isAromatic = Math.abs(entry.order - 1.5) < 0.05;
      let perp: THREE.Vector3 | null = null;
      if (entry.order > 1) {
        if (isAromatic) {
          const acc = new THREE.Vector3();
          for (const b of this.bonds) {
            if (b.partial || Math.abs((b.order ?? 1) - 1.5) >= 0.05) continue;
            const sharesA = (b.a === entry.a && b.b !== entry.b) || (b.b === entry.a && b.a !== entry.b);
            const sharesB = (b.a === entry.b && b.b !== entry.a) || (b.b === entry.b && b.a !== entry.a);
            if (!sharesA && !sharesB) continue;
            const anchorIdx = sharesA ? entry.a : entry.b;
            const otherIdx = b.a === anchorIdx ? b.b : b.a;
            const anchor = this.displacedAtoms[anchorIdx];
            const other = this.displacedAtoms[otherIdx];
            if (!anchor || !other) continue;
            const vNbr = new THREE.Vector3(other.x - anchor.x, other.y - anchor.y, other.z - anchor.z);
            vNbr.addScaledVector(dirNorm, -vNbr.dot(dirNorm));
            if (vNbr.lengthSq() > 1e-4) acc.add(vNbr.normalize());
          }
          if (acc.lengthSq() > 1e-4) perp = acc.normalize();
        }
        if (!perp) {
          const nbrBond = this.bonds.find(
            (b) =>
              !b.partial &&
              ((b.a === entry.a && b.b !== entry.b) ||
                (b.b === entry.a && b.a !== entry.b) ||
                (b.a === entry.b && b.b !== entry.a) ||
                (b.b === entry.b && b.a !== entry.a))
          );
          if (nbrBond) {
            const anchorIdx = nbrBond.a === entry.a || nbrBond.b === entry.a ? entry.a : entry.b;
            const otherIdx = nbrBond.a === anchorIdx ? nbrBond.b : nbrBond.a;
            const anchor = this.displacedAtoms[anchorIdx];
            const other = this.displacedAtoms[otherIdx];
            if (anchor && other) {
              const vNbr = new THREE.Vector3(other.x - anchor.x, other.y - anchor.y, other.z - anchor.z);
              vNbr.addScaledVector(dirNorm, -vNbr.dot(dirNorm));
              if (vNbr.lengthSq() > 1e-4) {
                perp = vNbr.normalize();
              }
            }
          }
        }
      }
      if (!perp) {
        const ref = Math.abs(dirNorm.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
        perp = new THREE.Vector3().crossVectors(dirNorm, ref).normalize();
      }

      const r =
        entry.order === 1 ? this.settings.bondScale
          : (entry.order === 2 || isAromatic) ? this.settings.bondScale * 0.64
            : this.settings.bondScale * 0.52;
      const baseSpacing = r * 2.1;
      // In Paper & Ink mode, keep parallel double/triple/aromatic bond outlines from overlapping each other
      const bondOutline =
        entry.order === 1
          ? outlineWidth * 0.85
          : Math.min(outlineWidth * ((entry.order === 2 || isAromatic) ? 0.6 : 0.48), r * 0.48);
      const spacing = outlineWidth > 0 && entry.order > 1
        ? Math.max(baseSpacing, 2 * (r + bondOutline) + r * 0.16)
        : baseSpacing;
      const rOut = r + bondOutline;

      // In translucent glass mode, trim cylinders flush to the atom sphere surfaces
      // so bonds do not visibly poke into the center of spheres or flicker when orbiting.
      const isGlass = preset.material === 'glass';
      const getAtomRadius = (atom: Atom): number => {
        const info = getElement(atom.element);
        return preset.useVdw
          ? info.vdwRadius * this.settings.atomScale
          : preset.uniformLicorice
            ? this.settings.bondScale
            : Math.max(0.18, info.covalentRadius * 0.86 + 0.18) * this.settings.atomScale;
      };
      const computeTrimmedSpan = (offsetScalar: number): { start: THREE.Vector3; end: THREE.Vector3; spanLen: number } => {
        if (!isGlass) return { start: p1, end: p2, spanLen: len };
        const rA = getAtomRadius(aa);
        const rB = getAtomRadius(ab);
        const trimA = rA > Math.abs(offsetScalar)
          ? Math.sqrt(Math.max(0, rA * rA - offsetScalar * offsetScalar))
          : 0;
        const trimB = rB > Math.abs(offsetScalar)
          ? Math.sqrt(Math.max(0, rB * rB - offsetScalar * offsetScalar))
          : 0;
        const start = p1.clone().addScaledVector(dirNorm, trimA);
        const end = p2.clone().addScaledVector(dirNorm, -trimB);
        return { start, end, spanLen: Math.max(0, len - trimA - trimB) };
      };

      if (isAromatic) {
        const solidOffset = -0.5 * spacing;
        const dashOffset = 0.5 * spacing;
        const { start: sStart, end: sEnd, spanLen: sLen } = computeTrimmedSpan(solidOffset);
        const sMid = new THREE.Vector3().addVectors(sStart, sEnd).multiplyScalar(0.5);
        if (entry.split) {
          const midA = new THREE.Vector3().lerpVectors(sStart, sEnd, 0.25);
          const midB = new THREE.Vector3().lerpVectors(sStart, sEnd, 0.75);
          const halfLen = sLen * (isGlass ? 0.5 : 0.505);
          for (let h = 0; h < 2; h += 1) {
            const pos = (h === 0 ? midA : midB).clone().addScaledVector(perp, solidOffset);
            const mesh = entry.meshes[h];
            if (mesh) {
              mesh.visible = sLen > 0.01;
              mesh.position.copy(pos);
              mesh.quaternion.copy(quat);
              mesh.scale.set(r, Math.max(halfLen, 1e-4), r);
            }
            const outline = entry.outlines[h];
            if (outline) {
              outline.visible = sLen > 0.01;
              outline.position.copy(pos);
              outline.quaternion.copy(quat);
              outline.scale.set(rOut, Math.max(halfLen, 1e-4), rOut);
            }
          }
        } else {
          const pos = sMid.clone().addScaledVector(perp, solidOffset);
          const mesh = entry.meshes[0];
          if (mesh) {
            mesh.visible = sLen > 0.01;
            mesh.position.copy(pos);
            mesh.quaternion.copy(quat);
            mesh.scale.set(r, Math.max(sLen, 1e-4), r);
          }
          const outline = entry.outlines[0];
          if (outline) {
            outline.visible = sLen > 0.01;
            outline.position.copy(pos);
            outline.quaternion.copy(quat);
            outline.scale.set(rOut, Math.max(sLen, 1e-4), rOut);
          }
        }

        if (entry.aromaticDashes) {
          const nDash = entry.aromaticDashes.length;
          const rDash = r * 0.86;
          const rDashOut = rDash + bondOutline * 0.9;
          const marginStart = 0.16;
          const marginEnd = 0.84;
          const slot = (marginEnd - marginStart) / nDash;
          const segLen = slot * len * 0.58;
          for (let s = 0; s < nDash; s += 1) {
            const tMid = marginStart + (s + 0.5) * slot;
            const pos = new THREE.Vector3().lerpVectors(p1, p2, tMid).addScaledVector(perp, dashOffset);
            const seg = entry.aromaticDashes[s];
            seg.position.copy(pos);
            seg.quaternion.copy(quat);
            seg.scale.set(rDash, segLen, rDash);
            const segOut = entry.aromaticDashOutlines?.[s];
            if (segOut) {
              segOut.visible = true;
              segOut.position.copy(pos);
              segOut.quaternion.copy(quat);
              segOut.scale.set(rDashOut, segLen, rDashOut);
            }
          }
        }
      } else if (entry.split) {
        for (let k = 0; k < entry.order; k += 1) {
          const offsetScalar = entry.order === 1 ? 0 : (k - (entry.order - 1) / 2) * spacing;
          const { start: sStart, end: sEnd, spanLen: sLen } = computeTrimmedSpan(offsetScalar);
          const midA = new THREE.Vector3().lerpVectors(sStart, sEnd, 0.25);
          const midB = new THREE.Vector3().lerpVectors(sStart, sEnd, 0.75);
          const halfLen = sLen * (isGlass ? 0.5 : 0.505);
          for (let h = 0; h < 2; h += 1) {
            const idx = k * 2 + h;
            const pos = (h === 0 ? midA : midB).clone().addScaledVector(perp, offsetScalar);
            const mesh = entry.meshes[idx];
            if (mesh) {
              mesh.visible = sLen > 0.01;
              mesh.position.copy(pos);
              mesh.quaternion.copy(quat);
              mesh.scale.set(r, Math.max(halfLen, 1e-4), r);
            }
            const outline = entry.outlines[idx];
            if (outline) {
              outline.visible = sLen > 0.01;
              outline.position.copy(pos);
              outline.quaternion.copy(quat);
              outline.scale.set(rOut, Math.max(halfLen, 1e-4), rOut);
            }
          }
        }
      } else {
        for (let k = 0; k < entry.meshes.length; k += 1) {
          const offsetScalar = entry.order === 1 ? 0 : (k - (entry.order - 1) / 2) * spacing;
          const { start: sStart, end: sEnd, spanLen: sLen } = computeTrimmedSpan(offsetScalar);
          const sMid = new THREE.Vector3().addVectors(sStart, sEnd).multiplyScalar(0.5);
          const pos = sMid.clone().addScaledVector(perp, offsetScalar);
          const mesh = entry.meshes[k];
          mesh.visible = sLen > 0.01;
          mesh.position.copy(pos);
          mesh.quaternion.copy(quat);
          mesh.scale.set(r, Math.max(sLen, 1e-4), r);

          const outline = entry.outlines[k];
          if (outline) {
            outline.visible = sLen > 0.01;
            outline.position.copy(pos);
            outline.quaternion.copy(quat);
            outline.scale.set(rOut, Math.max(sLen, 1e-4), rOut);
          }
        }
      }
    }

    // Dashed partial / TS bonds
    for (const pEntry of this.partialBondEntries) {
      const aa = this.displacedAtoms[pEntry.a];
      const ab = this.displacedAtoms[pEntry.b];
      if (!aa || !ab) continue;

      const p1 = new THREE.Vector3(aa.x, aa.y, aa.z);
      const p2 = new THREE.Vector3(ab.x, ab.y, ab.z);
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 1e-4) continue;

      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
      const r = this.settings.bondScale * 0.62;
      const rOut = r + outlineWidth * 0.7;
      const n = pEntry.segments.length;
      const marginStart = 0.2;
      const marginEnd = 0.8;
      const slot = (marginEnd - marginStart) / n;
      const dashFrac = 0.56;

      for (let s = 0; s < n; s += 1) {
        const tMid = marginStart + (s + 0.5) * slot;
        const segLen = len * slot * dashFrac;
        const pos = new THREE.Vector3().lerpVectors(p1, p2, tMid);
        const seg = pEntry.segments[s];
        seg.position.copy(pos);
        seg.quaternion.copy(quat);
        seg.scale.set(r, segLen, r);
        const out = pEntry.outlines[s];
        if (out) {
          out.position.copy(pos);
          out.quaternion.copy(quat);
          out.scale.set(rOut, segLen, rOut);
        }
      }
    }

    // Hydrogen bond dashed cylinders (D–H···A)
    for (const hEntry of this.hBondEntries) {
      const aa = this.displacedAtoms[hEntry.a];
      const ab = this.displacedAtoms[hEntry.b];
      if (!aa || !ab) continue;

      const p1 = new THREE.Vector3(aa.x, aa.y, aa.z);
      const p2 = new THREE.Vector3(ab.x, ab.y, ab.z);
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 1e-4) continue;

      const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
      const r = Math.max(0.026, this.settings.bondScale * 0.34);
      const n = hEntry.segments.length;
      const marginStart = 0.14;
      const marginEnd = 0.86;
      const slot = (marginEnd - marginStart) / n;
      const dashFrac = 0.48;

      for (let s = 0; s < n; s += 1) {
        const tMid = marginStart + (s + 0.5) * slot;
        const segLen = len * slot * dashFrac;
        const pos = new THREE.Vector3().lerpVectors(p1, p2, tMid);
        const seg = hEntry.segments[s];
        seg.position.copy(pos);
        seg.quaternion.copy(quat);
        seg.scale.set(r, segLen, r);
      }
    }
  }

  private getAccentColor(): string {
    return (
      getComputedStyle(this.container).getPropertyValue('--accent').trim() ||
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() ||
      '#818cf8'
    );
  }

  private rebuildSelection() {
    this.clearGroup(this.selectionGroup);
    if (this.selectedAtoms.length === 0 && this.frozenAtoms.length === 0) return;

    const accent = this.getAccentColor();
    const preset = RENDER_PRESETS[this.settings.preset] ?? RENDER_PRESETS['glossy-ball-stick'];

    const addHalo = (idx: number, colorHex: string, extraRadius: number, opacity: number) => {
      const a = this.displacedAtoms[idx];
      if (!a) return;
      const info = getElement(a.element);
      const radius =
        (preset.useVdw
          ? info.vdwRadius * this.settings.atomScale
          : preset.uniformLicorice
            ? this.settings.bondScale
            : Math.max(0.18, info.covalentRadius * 0.86 + 0.18) * this.settings.atomScale) + extraRadius;

      const geo = new THREE.SphereGeometry(radius, 18, 14);
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        wireframe: true,
        transparent: true,
        opacity,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(a.x, a.y, a.z);
      this.selectionGroup.add(mesh);
    };

    for (const idx of this.selectedAtoms) addHalo(idx, accent, 0.08, 0.78);
    for (const idx of this.frozenAtoms) addHalo(idx, '#22d3ee', 0.13, 0.65);
  }

  private rebuildModeVectors() {
    this.clearGroup(this.modeVecGroup);
    if (!this.activeMode || !this.settings.showModeVectors) return;
    const isImag = this.activeMode.frequency < 0;
    const arrowColor = isImag ? 0xe11d48 : new THREE.Color(this.getAccentColor()).getHex();

    this.baseAtoms.forEach((a, i) => {
      const disp = this.activeMode?.displacements[i];
      if (!disp) return;
      const v = new THREE.Vector3(disp[0], disp[1], disp[2]);
      const mag = v.length();
      if (mag < 0.03) return;
      const dir = v.clone().normalize();
      const length = Math.max(0.35, mag * 2.1 * this.settings.modeAmplitude);
      const origin = new THREE.Vector3(a.x, a.y, a.z);
      const arrow = new THREE.ArrowHelper(dir, origin, length, arrowColor, Math.min(0.28, length * 0.35), 0.14);
      this.modeVecGroup.add(arrow);
    });
  }

  private rebuildOverlays() {
    this.clearGroup(this.overlayGroup);
    const isLight = this.isViewportLight();
    const accent = this.getAccentColor();

    for (const m of this.measurements) {
      if (!m.visible) continue;
      if (m.kind === 'distance' && m.atoms.length === 2) {
        const a = this.displacedAtoms[m.atoms[0]];
        const b = this.displacedAtoms[m.atoms[1]];
        if (!a || !b) continue;
        const pts = [new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)];
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineDashedMaterial({
          color: new THREE.Color(isLight ? '#1e293b' : '#e2e8f0'),
          dashSize: 0.14,
          gapSize: 0.09,
        });
        const line = new THREE.Line(geo, mat);
        line.computeLineDistances();
        this.overlayGroup.add(line);
      } else if (m.kind === 'angle' && m.atoms.length === 3) {
        const a = this.displacedAtoms[m.atoms[0]];
        const b = this.displacedAtoms[m.atoms[1]];
        const c = this.displacedAtoms[m.atoms[2]];
        if (!a || !b || !c) continue;
        const vb = new THREE.Vector3(b.x, b.y, b.z);
        const u1 = new THREE.Vector3(a.x, a.y, a.z).sub(vb).normalize();
        const u2 = new THREE.Vector3(c.x, c.y, c.z).sub(vb).normalize();
        const arcPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 20; i += 1) {
          arcPts.push(new THREE.Vector3().lerpVectors(u1, u2, i / 20).normalize().multiplyScalar(0.58).add(vb));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(arcPts);
        this.overlayGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: new THREE.Color(accent) })));
      } else if (m.kind === 'dihedral' && m.atoms.length === 4) {
        const pts = m.atoms
          .map((idx) => this.displacedAtoms[idx])
          .filter(Boolean)
          .map((a) => new THREE.Vector3(a.x, a.y, a.z));
        if (pts.length === 4) {
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          this.overlayGroup.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xf59e0b })));
        }
      }
    }

    if (this.settings.showDipole && this.dipoleVector) {
      const dv = new THREE.Vector3(this.dipoleVector[0], this.dipoleVector[1], this.dipoleVector[2]);
      const mag = dv.length();
      if (mag > 0.02) {
        const c = computeCentroid(this.displacedAtoms);
        const origin = new THREE.Vector3(c[0], c[1], c[2]);
        const len = Math.min(3.5, Math.max(0.85, mag * 0.55));
        this.overlayGroup.add(new THREE.ArrowHelper(dv.clone().normalize(), origin, len, 0xf59e0b, 0.3, 0.16));
      }
    }
  }

  private rebuildIsosurface(force: boolean) {
    if (!this.cube || !this.settings.showIso) {
      this.isoRequestId += 1;
      this.clearGroup(this.isoGroup);
      this.lastIsoKey = '';
      this.lastIsoCube = null;
      return;
    }
    const cube = this.cube;
    const isMappedEsp = Boolean(cube.espColorData && cube.espColorRange);
    const isElf = cube.kind === 'elf';
    const elfColorMode = this.settings.elfColorMode ?? 'basins';
    const key = `${cube.title}|${cube.kind ?? ''}|${cube.elfBasinSource ?? ''}|${isMappedEsp ? 'm' : isElf ? `elf:${elfColorMode}` : 'l'}|${cube.nx}x${cube.ny}x${cube.nz}|${cube.data.length}|${this.settings.isoValue.toFixed(6)}`;
    if (!force && cube === this.lastIsoCube && key === this.lastIsoKey) {
      this.updateIsosurfaceAppearance();
      return;
    }
    this.lastIsoKey = key;
    this.lastIsoCube = cube;
    const reqId = ++this.isoRequestId;
    const isoValue = this.settings.isoValue;

    const jobs: Array<{ sign: 1 | -1; colorHex: string }> = [{ sign: 1, colorHex: this.settings.isoPosColor }];
    if (!isMappedEsp && !isElf && cube.hasNegative) jobs.push({ sign: -1, colorHex: this.settings.isoNegColor });

    const espExactContext =
      cube.kind === 'esp-mapped' &&
      cube.espSource === 'qm-exact' &&
      this.orbitalBasis &&
      this.baseAtoms.length > 0
        ? {
            basis: this.orbitalBasis,
            atoms: this.baseAtoms,
            cacheKey: `${this.orbitalBasis.shells.length}:${this.orbitalBasis.mos.length}:${this.baseAtoms
              .map((a) => `${a.element}:${a.x.toFixed(3)},${a.y.toFixed(3)},${a.z.toFixed(3)},${a.effectiveZ ?? ''}`)
              .join('|')}`,
          }
        : undefined;

    void Promise.all(
      jobs.map((j) =>
        runIsosurfaceInWorker(
          cube,
          isoValue,
          j.sign,
          isElf ? elfColorMode : undefined,
          j.sign === 1 ? espExactContext : undefined,
        ),
      ),
    ).then((results) => {
      if (reqId !== this.isoRequestId) return;
      this.clearGroup(this.isoGroup);
      let updatedEspSpan: number | undefined;
      let updatedEspExtrema: [number, number] | null = null;
      results.forEach((data, idx) => {
        if (idx === 0 && data.espSpan !== undefined) {
          updatedEspSpan = data.espSpan;
          if (data.espMin !== undefined && data.espMax !== undefined) {
            updatedEspExtrema = [data.espMin, data.espMax];
          }
        }
        if (data.vertexCount === 0) return;
        const job = jobs[idx];
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
        const useVertexColors = Boolean(data.colors && data.colors.length === data.vertexCount * 3);
        if (useVertexColors && data.colors) {
          geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
        }
        const colorHex = job.sign === 1 ? this.settings.isoPosColor : this.settings.isoNegColor;
        const mat = new THREE.MeshPhysicalMaterial({
          color: useVertexColors ? new THREE.Color(0xffffff) : new THREE.Color(colorHex),
          vertexColors: useVertexColors,
          transparent: true,
          opacity: this.settings.isoOpacity,
          roughness: useVertexColors ? 0.34 : 0.35,
          metalness: 0.02,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.userData = { lobeSign: job.sign, mappedEsp: useVertexColors };
        this.isoGroup.add(mesh);
      });
      if (cube.kind === 'esp-mapped' && cube.espSource === 'qm-exact') {
        this.callbacks.onEspRangeChange?.(
          updatedEspSpan !== undefined ? [-updatedEspSpan, updatedEspSpan] : null,
          updatedEspExtrema,
        );
      }
      this.requestRender();
    });
  }

  private sampleCubeTrilinear(cube: CubeVolume, fx: number, fy: number, fz: number): number {
    const { nx, ny, nz, data } = cube;
    const x0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
    const z0 = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - x0));
    const ty = Math.max(0, Math.min(1, fy - y0));
    const tz = Math.max(0, Math.min(1, fz - z0));
    const at = (ix: number, iy: number, iz: number) => data[(ix * ny + iy) * nz + iz];
    const c00 = at(x0, y0, z0) * (1 - tx) + at(x0 + 1, y0, z0) * tx;
    const c10 = at(x0, y0 + 1, z0) * (1 - tx) + at(x0 + 1, y0 + 1, z0) * tx;
    const c01 = at(x0, y0, z0 + 1) * (1 - tx) + at(x0 + 1, y0, z0 + 1) * tx;
    const c11 = at(x0, y0 + 1, z0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1, z0 + 1) * tx;
    return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
  }

  private rebuildElfSlice() {
    this.clearGroup(this.elfSliceGroup);
    if (this.elfSliceTexture) {
      this.elfSliceTexture.dispose();
      this.elfSliceTexture = null;
    }
    const cube = this.cube;
    if (!cube || cube.kind !== 'elf' || !this.settings.showElfSlice) return;

    const axis = this.settings.elfSliceAxis ?? 'xy';
    const offset = Math.max(0, Math.min(1, this.settings.elfSliceOffset ?? 0.5));
    const { nx, ny, nz, origin, ax, ay, az } = cube;
    if (nx < 2 || ny < 2 || nz < 2) return;

    const toWorld = (fx: number, fy: number, fz: number): Vec3 => [
      origin[0] + fx * ax[0] + fy * ay[0] + fz * az[0],
      origin[1] + fx * ax[1] + fy * ay[1] + fz * az[1],
      origin[2] + fx * ax[2] + fy * ay[2] + fz * az[2],
    ];

    let p00: Vec3;
    let p10: Vec3;
    let p11: Vec3;
    let p01: Vec3;
    let nu: number;
    let nv: number;
    let sampleUV: (u: number, v: number) => number;

    const customPlane =
      axis === 'atoms'
        ? computeThreeAtomPlaneSlice(this.baseAtoms, cube, this.settings.elfSliceAtoms, offset)
        : null;

    if (customPlane) {
      p00 = customPlane.p00;
      p10 = customPlane.p10;
      p11 = customPlane.p11;
      p01 = customPlane.p01;
      const maxDim = Math.max(nx, ny, nz);
      nu = Math.max(72, Math.min(168, maxDim * 3));
      nv = Math.max(72, Math.min(168, maxDim * 3));
      const sampleWorld = createCubeWorldSampler(cube);
      const duX = p10[0] - p00[0], duY = p10[1] - p00[1], duZ = p10[2] - p00[2];
      const dvX = p01[0] - p00[0], dvY = p01[1] - p00[1], dvZ = p01[2] - p00[2];
      sampleUV = (u: number, v: number): number =>
        sampleWorld(
          p00[0] + u * duX + v * dvX,
          p00[1] + u * duY + v * dvY,
          p00[2] + u * duZ + v * dvZ,
        );
    } else if (axis === 'xy' || axis === 'atoms') {
      const fz = offset * (nz - 1);
      p00 = toWorld(0, 0, fz);
      p10 = toWorld(nx - 1, 0, fz);
      p11 = toWorld(nx - 1, ny - 1, fz);
      p01 = toWorld(0, ny - 1, fz);
      nu = Math.max(64, Math.min(160, nx * 3));
      nv = Math.max(64, Math.min(160, ny * 3));
      sampleUV = (u: number, v: number) =>
        this.sampleCubeTrilinear(cube, u * (nx - 1), v * (ny - 1), fz);
    } else if (axis === 'xz') {
      const fy = offset * (ny - 1);
      p00 = toWorld(0, fy, 0);
      p10 = toWorld(nx - 1, fy, 0);
      p11 = toWorld(nx - 1, fy, nz - 1);
      p01 = toWorld(0, fy, nz - 1);
      nu = Math.max(64, Math.min(160, nx * 3));
      nv = Math.max(64, Math.min(160, nz * 3));
      sampleUV = (u: number, v: number) =>
        this.sampleCubeTrilinear(cube, u * (nx - 1), fy, v * (nz - 1));
    } else {
      const fx = offset * (nx - 1);
      p00 = toWorld(fx, 0, 0);
      p10 = toWorld(fx, ny - 1, 0);
      p11 = toWorld(fx, ny - 1, nz - 1);
      p01 = toWorld(fx, 0, nz - 1);
      nu = Math.max(64, Math.min(160, ny * 3));
      nv = Math.max(64, Math.min(160, nz * 3));
      sampleUV = (u: number, v: number) =>
        this.sampleCubeTrilinear(cube, fx, u * (ny - 1), v * (nz - 1));
    }

    const rgba = new Uint8Array(nu * nv * 4);
    const palette = this.settings.elfSlicePalette ?? 'rainbow';
    let ptr = 0;
    for (let iv = 0; iv < nv; iv += 1) {
      const v = iv / (nv - 1);
      for (let iu = 0; iu < nu; iu += 1) {
        const u = iu / (nu - 1);
        const val = sampleUV(u, v);
        let [r, g, b] = elfValueToRgb(val, palette);
        // Subtle contour lines at classic ELF milestones (0.50 electron gas & 0.80 localization)
        if (Math.abs(val - 0.8) < 0.012) {
          r = Math.round(r * 0.45 + 255 * 0.55);
          g = Math.round(g * 0.45 + 255 * 0.55);
          b = Math.round(b * 0.45 + 255 * 0.55);
        } else if (Math.abs(val - 0.5) < 0.01) {
          r = Math.round(r * 0.72);
          g = Math.round(g * 0.72);
          b = Math.round(b * 0.72);
        }
        rgba[ptr++] = r;
        rgba[ptr++] = g;
        rgba[ptr++] = b;
        rgba[ptr++] = val < 0.025 ? 115 : 230;
      }
    }

    const tex = new THREE.DataTexture(rgba, nu, nv, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    tex.needsUpdate = true;
    this.elfSliceTexture = tex;

    const geo = new THREE.BufferGeometry();
    const verts = new Float32Array([
      ...p00, ...p10, ...p11,
      ...p00, ...p11, ...p01,
    ]);
    const uvs = new Float32Array([
      0, 0, 1, 0, 1, 1,
      0, 0, 1, 1, 0, 1,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.computeVertexNormals();

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: Math.max(0.42, Math.min(0.92, this.settings.isoOpacity + 0.14)),
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const planeMesh = new THREE.Mesh(geo, mat);
    planeMesh.userData = { elfSlice: true };
    this.elfSliceGroup.add(planeMesh);

    // Subtle crisp frame outline around the 2D ELF slice plane
    const frameGeo = new THREE.BufferGeometry();
    frameGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([...p00, ...p10, ...p11, ...p01, ...p00]), 3),
    );
    const frameMat = new THREE.LineBasicMaterial({
      color: this.isViewportLight() ? 0x475569 : 0x94a3b8,
      transparent: true,
      opacity: 0.45,
    });
    this.elfSliceGroup.add(new THREE.Line(frameGeo, frameMat));
  }

  private updateIsosurfaceAppearance() {
    for (const child of this.isoGroup.children) {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshPhysicalMaterial) {
        child.material.opacity = this.settings.isoOpacity;
        if (child.userData.mappedEsp) continue;
        if (child.userData.lobeSign === 1) child.material.color.set(this.settings.isoPosColor);
        else if (child.userData.lobeSign === -1) child.material.color.set(this.settings.isoNegColor);
      }
    }
    for (const child of this.elfSliceGroup.children) {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial && child.userData.elfSlice) {
        child.material.opacity = Math.max(0.42, Math.min(0.92, this.settings.isoOpacity + 0.14));
      }
    }
    this.requestRender();
  }

  private computeProjectedLabels(forcedSize?: { width: number; height: number }): ProjectedLabel[] {
    const width = forcedSize ? forcedSize.width : this.container.clientWidth;
    const height = forcedSize ? forcedSize.height : this.container.clientHeight;
    if (width <= 0 || height <= 0) return [];
    const labels: ProjectedLabel[] = [];

    const project = (p: Vec3): { x: number; y: number; visible: boolean } => {
      const v = new THREE.Vector3(p[0], p[1], p[2]);
      v.project(this.activeCamera);
      return {
        x: (v.x * 0.5 + 0.5) * width,
        y: (-v.y * 0.5 + 0.5) * height,
        visible: v.z >= -1 && v.z <= 1,
      };
    };

    if (this.settings.showLabels) {
      this.displacedAtoms.forEach((a, idx) => {
        const pr = project([a.x, a.y, a.z]);
        if (!pr.visible) return;
        let text = `${a.element}${idx + 1}`;
        let kind: ProjectedLabel['kind'] = 'atom';
        if (this.settings.labelMode === 'index') text = `${idx + 1}`;
        else if (this.settings.labelMode === 'symbol') text = a.element;
        else if (this.settings.labelMode === 'charge') {
          const q = a.charge ?? this.resolvedCharges[idx];
          if (q === undefined) return;
          text = `${q >= 0 ? '+' : ''}${q.toFixed(2)}`;
          kind = 'charge';
        }
        const qVal = a.charge ?? this.resolvedCharges[idx] ?? 0;
        labels.push({
          id: `atom-${idx}`,
          text,
          x: pr.x,
          y: pr.y,
          kind,
          color: kind === 'charge' ? (qVal >= 0 ? '#3b82f6' : '#ef4444') : undefined,
        });
      });
    }

    for (const m of this.measurements) {
      if (!m.visible) continue;
      let pos: Vec3 | null = null;
      let text = '';
      if (m.kind === 'distance' && m.atoms.length === 2) {
        const a = this.displacedAtoms[m.atoms[0]];
        const b = this.displacedAtoms[m.atoms[1]];
        if (a && b) {
          pos = [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
          text = `${m.value.toFixed(3)} Å`;
        }
      } else if (m.kind === 'angle' && m.atoms.length === 3) {
        const b = this.displacedAtoms[m.atoms[1]];
        if (b) {
          pos = [b.x, b.y + 0.52, b.z];
          text = `${m.value.toFixed(1)}°`;
        }
      } else if (m.kind === 'dihedral' && m.atoms.length === 4) {
        const b = this.displacedAtoms[m.atoms[1]];
        const c = this.displacedAtoms[m.atoms[2]];
        if (b && c) {
          pos = [(b.x + c.x) / 2, (b.y + c.y) / 2 + 0.55, (b.z + c.z) / 2];
          text = `${m.value.toFixed(1)}°`;
        }
      }
      if (pos) {
        const pr = project(pos);
        if (pr.visible) {
          labels.push({ id: `m-${m.id}`, text, x: pr.x, y: pr.y, kind: 'measurement' });
        }
      }
    }

    return labels;
  }

  private emitLabels() {
    const labels = this.computeProjectedLabels();
    // Skip React re-renders when labels are empty or unchanged at idle
    const sig = labels.length === 0
      ? ''
      : labels.map((l) => `${l.id}:${l.text}:${Math.round(l.x)},${Math.round(l.y)}`).join('|');
    if (sig === this.lastLabelSignature) return;
    this.lastLabelSignature = sig;
    this.callbacks.onProjectedLabels(labels);
  }

  private afterDraw(cb: () => void) {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.afterDrawTimer = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.afterDrawTimer = window.setTimeout(cb, 80);
        }
      };
      this.afterDrawTimer = window.setTimeout(poll, 5);
    } else {
      this.afterDrawTimer = window.setTimeout(cb, 80);
    }
  }

  private isModeAnimating(): boolean {
    return Boolean(
      this.activeMode &&
      this.modePlaying &&
      this.draggingAtomIdx === null &&
      this.activeMode.displacements.length === this.baseAtoms.length
    );
  }

  public requestRender = () => {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.rafId = requestAnimationFrame((now) => {
      if (this.disposed) return;
      this.renderDirty = false;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;

      const animatingMode = this.isModeAnimating();
      if (animatingMode && this.activeMode) {
        this.modePhase += dt * 4.2 * this.settings.modeSpeed;
        const amp = Math.sin(this.modePhase) * 0.65 * this.settings.modeAmplitude;
        for (let i = 0; i < this.baseAtoms.length; i += 1) {
          const b = this.baseAtoms[i];
          const d = this.activeMode.displacements[i];
          this.displacedAtoms[i].x = b.x + d[0] * amp;
          this.displacedAtoms[i].y = b.y + d[1] * amp;
          this.displacedAtoms[i].z = b.z + d[2] * amp;
        }
        this.syncAtomPositions();
        this.rebuildSelection();
      }

      this.controls.update();
      this.syncDepthFog();
      this.renderer.render(this.scene, this.activeCamera);

      this.labelFrameCounter += 1;
      if (!animatingMode || this.labelFrameCounter % 2 === 0) {
        this.emitLabels();
      }

      if (this.dampingFrames > 0) {
        this.dampingFrames -= 1;
        this.renderDirty = true;
      }

      const done = () => {
        if (this.disposed) return;
        this.renderBusy = false;
        if (this.renderDirty || this.isModeAnimating()) {
          this.requestRender();
        }
      };

      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  };

  public exportPng(options: ExportOptions): string {
    const { width: baseW, height: baseH } = this.getViewportSize();
    const scale = options.scale;
    const prevBg = this.scene.background;
    const prevFog = this.scene.fog;
    const prevShadowVis = this.contactShadowGroup.visible;
    const prevPR = this.renderer.getPixelRatio();
    const prevAlpha = this.renderer.getClearAlpha();

    if (options.transparent) {
      this.scene.background = null;
      this.scene.fog = null;
      this.contactShadowGroup.visible = false;
      this.renderer.setClearAlpha(0);
    } else {
      this.syncDepthFog();
    }

    this.renderer.setPixelRatio(scale);
    this.renderer.setSize(baseW, baseH, false);
    this.renderer.render(this.scene, this.activeCamera);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = baseW * scale;
    outCanvas.height = baseH * scale;
    const ctx = outCanvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(this.renderer.domElement, 0, 0, outCanvas.width, outCanvas.height);

      const isLight = options.transparent ? true : this.isViewportLight();
      if (options.includeLabels) {
        const labels = this.computeProjectedLabels({ width: baseW, height: baseH });
        ctx.save();
        ctx.scale(scale, scale);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const lbl of labels) {
          if (lbl.kind === 'measurement') {
            ctx.font = '700 12px "DM Sans", sans-serif';
            const w = ctx.measureText(lbl.text).width + 12;
            ctx.fillStyle = 'rgba(18, 21, 30, 0.88)';
            ctx.beginPath();
            ctx.roundRect(lbl.x - w / 2, lbl.y - 10, w, 20, 6);
            ctx.fill();
            ctx.fillStyle = '#f8fafc';
            ctx.fillText(lbl.text, lbl.x, lbl.y + 0.5);
          } else {
            ctx.font = '700 11px "DM Sans", sans-serif';
            ctx.strokeStyle = isLight ? '#ffffff' : '#12151e';
            ctx.lineWidth = 3;
            ctx.strokeText(lbl.text, lbl.x, lbl.y - 14);
            ctx.fillStyle = lbl.color ?? (isLight ? '#1e293b' : '#f1f5f9');
            ctx.fillText(lbl.text, lbl.x, lbl.y - 14);
          }
        }
        ctx.restore();
      }

      if (options.includeScaleBar && this.displacedAtoms.length > 0) {
        // Compute exact pixel width of 1 Å at the molecule centroid perpendicular to camera view
        const { centroid } = this.getMoleculeBounds();
        const p0 = new THREE.Vector3(centroid[0], centroid[1], centroid[2]);
        const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.activeCamera.quaternion).normalize();
        const p1 = p0.clone().add(camRight);
        const s0 = p0.clone().project(this.activeCamera);
        const s1 = p1.clone().project(this.activeCamera);
        const pxPerAng = Math.hypot((s1.x - s0.x) * 0.5 * baseW, (s1.y - s0.y) * 0.5 * baseH);
        if (pxPerAng > 4) {
          let angLen = 1;
          if (pxPerAng < 38) angLen = 2;
          if (pxPerAng < 18) angLen = 5;
          if (pxPerAng > 180) angLen = 0.5;
          const barPx = angLen * pxPerAng;
          const margin = 22;
          const x2 = baseW - margin;
          const x1 = x2 - barPx;
          const y = baseH - margin;
          const strokeCol = isLight ? '#0f172a' : '#f8fafc';
          const haloCol = isLight ? 'rgba(255,255,255,0.85)' : 'rgba(12,16,26,0.82)';

          ctx.save();
          ctx.scale(scale, scale);
          ctx.lineCap = 'round';
          // Subtle halo for crisp legibility on any background
          ctx.strokeStyle = haloCol;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(x2, y);
          ctx.moveTo(x1, y - 4);
          ctx.lineTo(x1, y + 4);
          ctx.moveTo(x2, y - 4);
          ctx.lineTo(x2, y + 4);
          ctx.stroke();

          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(x1, y);
          ctx.lineTo(x2, y);
          ctx.moveTo(x1, y - 4);
          ctx.lineTo(x1, y + 4);
          ctx.moveTo(x2, y - 4);
          ctx.lineTo(x2, y + 4);
          ctx.stroke();

          ctx.font = '700 12px "IBM Plex Mono", monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          const label = `${angLen} Å`;
          ctx.strokeStyle = haloCol;
          ctx.lineWidth = 3.2;
          ctx.strokeText(label, (x1 + x2) / 2, y - 7);
          ctx.fillStyle = strokeCol;
          ctx.fillText(label, (x1 + x2) / 2, y - 7);
          ctx.restore();
        }
      }

      if (
        this.settings.showIso &&
        this.cube &&
        (this.cube.kind === 'esp-mapped' || this.cube.kind === 'esp-lobes')
      ) {
        const isExactQm = this.cube.espSource === 'qm-exact' || this.cube.title.includes('exact QM');
        const isPauling = this.cube.espSource === 'pauling-estimated' || this.cube.title.includes('Pauling');
        const isExactRho = this.cube.title.includes('exact ρ');
        const espNote =
          this.cube.kind === 'esp-mapped'
            ? isExactQm
              ? 'Exact QM ESP (GTO integrals · exact ρ surface)'
              : isExactRho
                ? isPauling
                  ? 'Exact ρ surface · approx. V (Pauling point charges)'
                  : 'Exact ρ surface · approx. V (point charges)'
                : isPauling
                  ? 'Approx. V (Pauling point charges · promolecular ρ)'
                  : 'Approx. V (point charges · promolecular ρ)'
            : isPauling
              ? 'Approx. ESP (Pauling point charges)'
              : 'Approx. ESP (point charges)';
        ctx.save();
        ctx.scale(scale, scale);
        ctx.font = '600 11px "DM Sans", sans-serif';
        const tw = ctx.measureText(espNote).width + 16;
        const px = 16;
        const py = baseH - 34;
        ctx.fillStyle = isLight ? 'rgba(255, 255, 255, 0.88)' : 'rgba(15, 23, 42, 0.86)';
        ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(248, 250, 252, 0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(px, py, tw, 22, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isLight ? '#334155' : '#e2e8f0';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(espNote, px + 8, py + 11);
        ctx.restore();
      }
    }

    this.scene.background = prevBg;
    this.scene.fog = prevFog;
    this.contactShadowGroup.visible = prevShadowVis;
    this.renderer.setClearAlpha(prevAlpha);
    this.renderer.setPixelRatio(prevPR);
    this.renderer.setSize(baseW, baseH, true);
    this.renderer.render(this.scene, this.activeCamera);

    return outCanvas.toDataURL('image/png');
  }

  public exportGif(
    kind: 'rotate' | 'mode' | 'trajectory',
    trajFrames?: Atom[][],
    delayMs = 85
  ): Uint8Array {
    const gifW = 480;
    const gifH = 320;
    const { width: baseW, height: baseH } = this.getViewportSize();
    const prevPR = this.renderer.getPixelRatio();
    const prevPos = this.activeCamera.position.clone();
    const prevTarget = this.controls.target.clone();
    const prevAtoms = this.displacedAtoms.map((a) => ({ ...a }));

    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = gifW;
    captureCanvas.height = gifH;
    const ctx = captureCanvas.getContext('2d', { willReadFrequently: true })!;
    const framesRgba: Uint8ClampedArray[] = [];

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(gifW, gifH, false);
    const prevAspect = this.perspCamera.aspect;
    this.perspCamera.aspect = gifW / gifH;
    this.perspCamera.updateProjectionMatrix();
    if (this.projection === 'orthographic') {
      this.updateOrthoFrustum(gifW / gifH);
    }

    const snap = () => {
      this.renderer.render(this.scene, this.activeCamera);
      ctx.drawImage(this.renderer.domElement, 0, 0, gifW, gifH);
      framesRgba.push(new Uint8ClampedArray(ctx.getImageData(0, 0, gifW, gifH).data));
    };

    if (kind === 'mode' && this.activeMode && this.activeMode.displacements.length === this.baseAtoms.length) {
      const steps = 16;
      for (let i = 0; i < steps; i += 1) {
        const amp = Math.sin((i / steps) * Math.PI * 2) * 0.65 * this.settings.modeAmplitude;
        for (let k = 0; k < this.baseAtoms.length; k += 1) {
          const b = this.baseAtoms[k];
          const d = this.activeMode.displacements[k];
          this.displacedAtoms[k].x = b.x + d[0] * amp;
          this.displacedAtoms[k].y = b.y + d[1] * amp;
          this.displacedAtoms[k].z = b.z + d[2] * amp;
        }
        this.syncAtomPositions();
        snap();
      }
    } else if (kind === 'trajectory' && trajFrames && trajFrames.length > 1) {
      for (const fr of trajFrames) {
        this.displacedAtoms = fr.map((a) => ({ ...a }));
        this.bonds = inferBonds(this.displacedAtoms);
        this.rebuildMolecule();
        snap();
      }
      this.bonds = this.customBonds ?? inferBonds(this.baseAtoms);
    } else {
      // Smooth 360° orbit rotation
      const steps = 20;
      const offset = prevPos.clone().sub(prevTarget);
      const yAxis = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < steps; i += 1) {
        const angle = (i / steps) * Math.PI * 2;
        const rotated = offset.clone().applyAxisAngle(yAxis, angle);
        this.activeCamera.position.copy(prevTarget).add(rotated);
        this.activeCamera.lookAt(prevTarget);
        snap();
      }
    }

    // Restore live renderer state
    this.activeCamera.position.copy(prevPos);
    this.controls.target.copy(prevTarget);
    this.displacedAtoms = prevAtoms;
    this.rebuildMolecule();
    this.perspCamera.aspect = prevAspect;
    this.perspCamera.updateProjectionMatrix();
    if (this.projection === 'orthographic') {
      this.updateOrthoFrustum(baseW / baseH);
    }
    this.renderer.setPixelRatio(prevPR);
    this.renderer.setSize(baseW, baseH, true);
    this.renderer.render(this.scene, this.activeCamera);

    return encodeAnimatedGif(gifW, gifH, framesRgba, delayMs);
  }

  public dispose() {
    this.isoRequestId += 1;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.afterDrawTimer);
    this.resizeObserver.disconnect();
    this.controls.removeEventListener('change', this.handleControlsChange);
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.controls.removeEventListener('end', this.handleControlsEnd);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.handlePointerCancel);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.controls.dispose();
    this.clearGroup(this.helpersGroup);
    this.clearGroup(this.contactShadowGroup);
    this.clearGroup(this.moleculeGroup);
    this.clearGroup(this.superposeGroup);
    this.clearGroup(this.overlayGroup);
    this.clearGroup(this.isoGroup);
    this.clearGroup(this.elfSliceGroup);
    this.clearGroup(this.modeVecGroup);
    this.clearGroup(this.selectionGroup);
    this.clearGroup(this.hoverGroup);
    this.clearGroup(this.previewGroup);
    this.toonGradient.dispose();
    if (this.elfSliceTexture) {
      this.elfSliceTexture.dispose();
      this.elfSliceTexture = null;
    }
    if (this.shadowDiscTexture) {
      this.shadowDiscTexture.dispose();
      this.shadowDiscTexture = null;
    }
    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
