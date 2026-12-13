import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Rotate3d } from 'lucide-react';
import { formatTransferSpeed } from '../utils/formatters';

interface SpatialDeckStageProps {
  darkMode: boolean;
  inspecting: boolean;
  activeDownloads: number;
  currentSpeedBytesPerSec: number;
  hasLoadedMedia: boolean;
}

const _dummyObj = new THREE.Object3D();
const _targetBg = new THREE.Color();
const _lightBg = new THREE.Color('#EEF1F6');
const _darkBg = new THREE.Color('#0C111C');
const _emissiveIdle = new THREE.Color('#5A1212');
const _emissiveActive = new THREE.Color('#EF4444');

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 12, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(0, 0, 0, 0.42)');
    grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.16)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  s.moveTo(x + radius, y);
  s.lineTo(x + width - radius, y);
  s.quadraticCurveTo(x + width, y, x + width, y + radius);
  s.lineTo(x + width, y + height - radius);
  s.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  s.lineTo(x + radius, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - radius);
  s.lineTo(x, y + radius);
  s.quadraticCurveTo(x, y, x + radius, y);
  return s;
}

function createPlayTriangleShape(size: number): THREE.Shape {
  const s = new THREE.Shape();
  const h = size * 0.86;
  s.moveTo(-size * 0.38, -h * 0.56);
  s.lineTo(size * 0.62, 0);
  s.lineTo(-size * 0.38, h * 0.56);
  s.closePath();
  return s;
}

function buildCinemaReel(
  flangeMat: THREE.Material,
  hubMat: THREE.Material,
  tapeMat: THREE.Material,
  accentMat: THREE.Material
): THREE.Group {
  const reel = new THREE.Group();

  // Core magnetic spool
  const coreGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.16, 32);
  const core = new THREE.Mesh(coreGeo, tapeMat);
  reel.add(core);

  // Bottom and top machined flange rings
  const flangeGeo = new THREE.CylinderGeometry(0.64, 0.64, 0.032, 40);
  const bottomFlange = new THREE.Mesh(flangeGeo, flangeMat);
  bottomFlange.position.y = -0.095;
  reel.add(bottomFlange);

  const topRingGeo = new THREE.RingGeometry(0.24, 0.64, 40);
  const topFlange = new THREE.Mesh(topRingGeo, flangeMat);
  topFlange.rotation.x = -Math.PI / 2;
  topFlange.position.y = 0.1;
  reel.add(topFlange);

  const rimGeo = new THREE.TorusGeometry(0.635, 0.018, 12, 40);
  const rim = new THREE.Mesh(rimGeo, flangeMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.098;
  reel.add(rim);

  // 3 precision spokes for clear rotation readability
  const spokeGeo = new THREE.BoxGeometry(0.06, 0.03, 0.44);
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const spoke = new THREE.Mesh(spokeGeo, flangeMat);
    spoke.position.set(Math.sin(angle) * 0.35, 0.098, Math.cos(angle) * 0.35);
    spoke.rotation.y = angle;
    reel.add(spoke);
  }

  // Machined spindle hub + crimson lock cap
  const hubGeo = new THREE.CylinderGeometry(0.18, 0.21, 0.24, 24);
  const hub = new THREE.Mesh(hubGeo, hubMat);
  hub.position.y = 0.04;
  reel.add(hub);

  const capGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.04, 20);
  const cap = new THREE.Mesh(capGeo, accentMat);
  cap.position.y = 0.165;
  reel.add(cap);

  return reel;
}

export function SpatialDeckStage({
  darkMode,
  inspecting,
  activeDownloads,
  currentSpeedBytesPerSec,
  hasLoadedMedia,
}: SpatialDeckStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  const stateRef = useRef({
    darkMode,
    inspecting,
    activeDownloads,
    currentSpeedBytesPerSec,
  });
  stateRef.current = {
    darkMode,
    inspecting,
    activeDownloads,
    currentSpeedBytesPerSec,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 220);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.cursor = 'grab';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Scene & Environment
    const scene = new THREE.Scene();
    const initialBg = stateRef.current.darkMode ? _darkBg.clone() : _lightBg.clone();
    scene.background = initialBg;
    scene.fog = new THREE.FogExp2(initialBg.getHex(), 0.065);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 60);
    camera.position.set(0, 2.55, 5.95);
    camera.lookAt(0, 0.55, 0);

    // 3-Point Studio Lighting Rig (warm key, cool hemisphere fill, crisp rim)
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.0);
    keyLight.position.set(4.5, 6.8, 5.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 20;
      keyLight.shadow.camera.left = -4;
      keyLight.shadow.camera.right = 4;
      keyLight.shadow.camera.top = 4;
      keyLight.shadow.camera.bottom = -4;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xfca5a5, 0.95);
    rimLight.position.set(-4.6, 3.2, -4.4);
    scene.add(rimLight);

    // Subtle Studio Floor Grid + Contact Shadow Grounding
    const gridLight = new THREE.GridHelper(18, 22, 0x94a3b8, 0xcbd5e1);
    gridLight.position.y = -0.02;
    (gridLight.material as THREE.Material).transparent = true;
    (gridLight.material as THREE.Material).opacity = 0.38;
    scene.add(gridLight);

    const gridDark = new THREE.GridHelper(18, 22, 0x334155, 0x1e293b);
    gridDark.position.y = -0.02;
    (gridDark.material as THREE.Material).transparent = true;
    (gridDark.material as THREE.Material).opacity = 0.42;
    scene.add(gridDark);

    const shadowTex = createContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(5.6, 3.8),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.005;
    scene.add(shadowPlane);

    // PBR Material Library (varied roughness >= 0.25 & metalness contrast)
    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x1e2433,
      metalness: 0.78,
      roughness: 0.28,
    });

    const deckPlateMat = new THREE.MeshStandardMaterial({
      color: 0x10141f,
      metalness: 0.22,
      roughness: 0.72,
    });

    const brushedSteelMat = new THREE.MeshStandardMaterial({
      color: 0xd8dee9,
      metalness: 0.92,
      roughness: 0.18,
    });

    const reelTapeMat = new THREE.MeshStandardMaterial({
      color: 0x18181b,
      metalness: 0.15,
      roughness: 0.82,
    });

    const crimsonMat = new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      metalness: 0.25,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.12,
      emissive: _emissiveIdle.clone(),
      emissiveIntensity: 0.45,
    });

    const frameTileMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      metalness: 0.55,
      roughness: 0.22,
      clearcoat: 0.8,
      transparent: true,
      opacity: 0.85,
    });

    // Composite 10-Part Procedural 3D Cinema Media Deck Group (bottom-center grounded at y = 0)
    const deckRoot = new THREE.Group();
    scene.add(deckRoot);

    // 1. Machined Beveled Chassis Base
    const baseShape = createRoundedRectShape(3.5, 2.0, 0.24);
    const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
      depth: 0.34,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.055,
      bevelSegments: 4,
    });
    baseGeo.rotateX(-Math.PI / 2);
    const baseMesh = new THREE.Mesh(baseGeo, chassisMat);
    baseMesh.position.y = 0.06;
    baseMesh.castShadow = !isSoftwareGl;
    baseMesh.receiveShadow = !isSoftwareGl;
    deckRoot.add(baseMesh);

    // 2. Matte Graphite Recessed Deck Top Plate
    const plateShape = createRoundedRectShape(3.12, 1.62, 0.14);
    const plateGeo = new THREE.ExtrudeGeometry(plateShape, {
      depth: 0.04,
      bevelEnabled: false,
    });
    plateGeo.rotateX(-Math.PI / 2);
    const plateMesh = new THREE.Mesh(plateGeo, deckPlateMat);
    plateMesh.position.y = 0.445;
    plateMesh.receiveShadow = !isSoftwareGl;
    deckRoot.add(plateMesh);

    // 3. Front Bevel Crimson Tally Bar + Chrome Trim Feet
    const tallyBar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.045, 0.05), crimsonMat);
    tallyBar.position.set(0, 0.26, 1.055);
    deckRoot.add(tallyBar);

    const footGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.06, 20);
    const footOffsets: Array<[number, number]> = [
      [-1.38, -0.68],
      [1.38, -0.68],
      [-1.38, 0.68],
      [1.38, 0.68],
    ];
    for (const [fx, fz] of footOffsets) {
      const foot = new THREE.Mesh(footGeo, brushedSteelMat);
      foot.position.set(fx, 0.03, fz);
      deckRoot.add(foot);
    }

    // 4 & 5. Dual Precision Cinema Reels
    const leftReel = buildCinemaReel(brushedSteelMat, chassisMat, reelTapeMat, crimsonMat);
    leftReel.position.set(-0.82, 0.59, 0.02);
    deckRoot.add(leftReel);

    const rightReel = buildCinemaReel(brushedSteelMat, chassisMat, reelTapeMat, crimsonMat);
    rightReel.position.set(0.82, 0.59, 0.02);
    deckRoot.add(rightReel);

    // 6. Stainless Steel Guide Rollers + Tension Bridge
    const rollerGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.22, 20);
    for (const rx of [-0.46, 0.46]) {
      const roller = new THREE.Mesh(rollerGeo, brushedSteelMat);
      roller.position.set(rx, 0.58, 0.54);
      deckRoot.add(roller);
    }

    const headBlock = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.24), chassisMat);
    headBlock.position.set(0, 0.56, 0.56);
    deckRoot.add(headBlock);

    const streamStrip = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.015), crimsonMat);
    streamStrip.position.set(0, 0.57, 0.45);
    deckRoot.add(streamStrip);

    // 7. Floating 4K Optical Frame Prism Assembly
    const prismGroup = new THREE.Group();
    prismGroup.position.set(0, 1.38, 0.05);
    deckRoot.add(prismGroup);

    const frameOuter = createRoundedRectShape(1.52, 0.94, 0.16);
    const frameHole = createRoundedRectShape(1.22, 0.66, 0.09);
    frameOuter.holes.push(frameHole);
    const frameGeo = new THREE.ExtrudeGeometry(frameOuter, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 3,
    });
    frameGeo.center();
    const frameMesh = new THREE.Mesh(frameGeo, brushedSteelMat);
    frameMesh.castShadow = !isSoftwareGl;
    prismGroup.add(frameMesh);

    const playShape = createPlayTriangleShape(0.46);
    const playGeo = new THREE.ExtrudeGeometry(playShape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.022,
      bevelSegments: 3,
    });
    playGeo.center();
    const playMesh = new THREE.Mesh(playGeo, crimsonMat);
    playMesh.position.set(0.03, 0, 0.02);
    prismGroup.add(playMesh);

    // Subtle precision ring behind the play prism
    const collarGeo = new THREE.TorusGeometry(0.36, 0.016, 12, 36);
    const collarMesh = new THREE.Mesh(collarGeo, chassisMat);
    collarMesh.position.set(0, 0, -0.06);
    prismGroup.add(collarMesh);

    // 8. Orbiting Spatial Frame Tiles (InstancedMesh)
    const TILE_COUNT = 12;
    const tileGeo = new THREE.BoxGeometry(0.24, 0.14, 0.024);
    const tileInstanced = new THREE.InstancedMesh(tileGeo, frameTileMat, TILE_COUNT);
    tileInstanced.frustumCulled = false;
    deckRoot.add(tileInstanced);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Interactive Pointer Drag + Hover Tilt
    let targetYaw = -0.22;
    let targetPitch = 0.06;
    let currentYaw = targetYaw;
    let currentPitch = targetPitch;
    let dragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let hoverYawOffset = 0;
    let hoverPitchOffset = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
      renderer.domElement.setPointerCapture?.(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (dragging) {
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        targetYaw += dx * 0.0085;
        targetPitch = THREE.MathUtils.clamp(targetPitch + dy * 0.0055, -0.28, 0.34);
      } else {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
          const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
          hoverYawOffset = nx * 0.18;
          hoverPitchOffset = ny * 0.08;
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      renderer.domElement.style.cursor = 'grab';
      renderer.domElement.releasePointerCapture?.(e.pointerId);
    };

    const onPointerLeave = () => {
      hoverYawOffset = 0;
      hoverPitchOffset = 0;
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    const onContextRestored = () => {
      // Renderer resumes automatically on next frame
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 280);
        const h = Math.max(Math.floor(entry.contentRect.height), 200);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(container);

    // Animation loop (paced via fenceSync afterDraw on software WebGL)
    let disposed = false;
    let frameId = 0;
    let elapsed = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const delta = Math.min(0.08, (now - lastTime) / 1000);
      lastTime = now;
      elapsed += delta;

      const s = stateRef.current;

      // Sync studio background, fog, and floor grids with Light/Dark theme smoothly
      _targetBg.copy(s.darkMode ? _darkBg : _lightBg);
      (scene.background as THREE.Color).lerp(_targetBg, Math.min(1, delta * 8));
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
      }
      gridLight.visible = !s.darkMode;
      gridDark.visible = s.darkMode;

      // Activity-driven angular velocity
      const speedFactor =
        s.activeDownloads > 0
          ? 2.2 + Math.min(5.0, s.currentSpeedBytesPerSec / (2 * 1024 * 1024))
          : s.inspecting
            ? 3.2
            : 0.45;

      const spinDelta = prefersReducedMotion ? 0 : delta * speedFactor;
      leftReel.rotation.y -= spinDelta;
      rightReel.rotation.y -= spinDelta * 1.15;

      // Emissive state response (subtle studio tally illumination)
      const isBusy = s.activeDownloads > 0 || s.inspecting;
      crimsonMat.emissive.lerp(isBusy ? _emissiveActive : _emissiveIdle, Math.min(1, delta * 5));
      crimsonMat.emissiveIntensity = THREE.MathUtils.damp(
        crimsonMat.emissiveIntensity,
        isBusy ? 0.95 : 0.32,
        5,
        delta
      );

      // Gentle damped prism float & yaw oscillation
      if (!prefersReducedMotion) {
        prismGroup.position.y = 1.38 + Math.sin(elapsed * 1.7) * 0.065;
        prismGroup.rotation.y = Math.sin(elapsed * 0.85) * 0.14;
      }

      // Orbiting spatial media frame slices
      const orbitSpeed = prefersReducedMotion ? 0 : 0.24 + (isBusy ? 0.35 : 0);
      for (let i = 0; i < TILE_COUNT; i++) {
        const theta = (i / TILE_COUNT) * Math.PI * 2 + elapsed * orbitSpeed;
        const radius = 2.15 + (i % 3) * 0.18;
        const yOff = 0.85 + Math.sin(theta * 2 + i) * 0.28;
        _dummyObj.position.set(Math.cos(theta) * radius, yOff, Math.sin(theta) * (radius * 0.68));
        _dummyObj.rotation.set(0.12 * Math.sin(theta), -theta + Math.PI / 2, 0.06 * Math.cos(theta));
        const sc = 0.85 + (i % 3) * 0.12;
        _dummyObj.scale.set(sc, sc, 1);
        _dummyObj.updateMatrix();
        tileInstanced.setMatrixAt(i, _dummyObj.matrix);
      }
      tileInstanced.instanceMatrix.needsUpdate = true;

      // Smooth exponential damping on deck orientation
      const gentleDrift = !dragging && !prefersReducedMotion ? Math.sin(elapsed * 0.45) * 0.08 : 0;
      currentYaw = THREE.MathUtils.damp(currentYaw, targetYaw + hoverYawOffset + gentleDrift, 6, delta);
      currentPitch = THREE.MathUtils.damp(currentPitch, targetPitch + hoverPitchOffset, 6, delta);
      deckRoot.rotation.y = currentYaw;
      deckRoot.rotation.x = currentPitch;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material?.dispose();
          }
        }
      });
      shadowTex.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, []);

  const statusText =
    activeDownloads > 0
      ? `${activeDownloads} streaming · ${formatTransferSpeed(currentSpeedBytesPerSec)}`
      : inspecting
        ? 'Inspecting streams...'
        : hasLoadedMedia
          ? 'Media loaded · drag to orbit'
          : 'Drag to orbit 3D deck';

  return (
    <div className="surface-3d relative overflow-hidden rounded-2xl">
      <div className="relative h-[220px] sm:h-[248px] w-full">
        {webglUnavailable ? (
          <div className="flex h-full w-full items-center justify-center bg-neutral-100 dark:bg-neutral-900 px-6 text-center">
            <div className="space-y-1">
              <p className="font-display text-sm font-bold text-neutral-800 dark:text-neutral-200">
                FramePull 3D Media Deck
              </p>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                4K adaptive muxing &amp; high-bitrate extraction ready
              </p>
            </div>
          </div>
        ) : (
          <div ref={mountRef} className="h-full w-full" aria-label="Interactive 3D FramePull media deck" />
        )}

        {/* Quiet Corner Caption (No backdrop-blur over WebGL) */}
        <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 flex items-center justify-between gap-2 text-[11px] font-medium">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/90 dark:bg-[#0D111A]/90 px-2.5 py-1 text-neutral-700 dark:text-neutral-300 border border-neutral-200/80 dark:border-neutral-800">
            <Rotate3d className="h-3.5 w-3.5 text-red-600 shrink-0" />
            <span className="font-mono tabular-nums">{statusText}</span>
          </span>
          <span className="hidden sm:inline rounded-md bg-white/90 dark:bg-[#0D111A]/90 px-2.5 py-1 font-mono text-neutral-600 dark:text-neutral-400 border border-neutral-200/80 dark:border-neutral-800 tabular-nums">
            4K60 · FFmpeg
          </span>
        </div>
      </div>
    </div>
  );
}
