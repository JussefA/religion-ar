import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

window.THREE = THREE;
let running = false;

function waitForEngine() {
  if (window.XR8) return Promise.resolve(window.XR8);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('8th Wall no cargo a tiempo.')), 15000);
    window.addEventListener('xrloaded', () => { window.clearTimeout(timeout); resolve(window.XR8); }, { once: true });
  });
}

function createCanvasSprite(text, color, width = 512, height = 128, fontSize = 32) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  context.fillStyle = `${color || '#2169D3'}E8`;
  context.beginPath();
  context.roundRect?.(10, 10, width - 20, height - 20, 20);
  if (!context.roundRect) context.fillRect(10, 10, width - 20, height - 20);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = `700 ${fontSize}px Arial`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  const maxWidth = width - 48;
  words.forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width > maxWidth && line) { lines.push(line); line = word; } else line = next;
  });
  if (line) lines.push(line);
  const visibleLines = lines.slice(0, 6);
  const lineHeight = fontSize * 1.25;
  const startY = height / 2 - ((visibleLines.length - 1) * lineHeight) / 2;
  visibleLines.forEach((entry, index) => context.fillText(entry, width / 2, startY + index * lineHeight, maxWidth));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
}

function createLabel(annotation) {
  const group = new THREE.Group();
  const size = annotation.tamano || 0.16;
  const reference = annotation.referencia || annotation.contenido || 'Escritura';
  const headerWidth = Math.min(960, Math.max(512, reference.length * 18 + 100));
  const header = createCanvasSprite(reference, annotation.color, headerWidth, 150, 25);
  header.scale.set(size * 3.0 * (headerWidth / 512), size * 0.9, 1);
  header.position.x = -size * 0.2;
  group.position.fromArray(annotation.posicion || [0, 1.5, 0]);
  group.userData.annotationId = annotation.id;
  group.add(header);
  return { group, title: header, annotation };
}

function initScenePipelineModule({ modelUrl, annotations }) {
  const loader = new GLTFLoader();
  return {
    name: 'religion-ar-scene',
    onStart: ({ canvas }) => {
      const { scene, camera, renderer } = window.XR8.Threejs.xrScene();
      const isAndroid = /Android/i.test(navigator.userAgent);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isAndroid ? 1.25 : 1.75));
      renderer.shadowMap.enabled = !isAndroid;
      scene.add(new THREE.HemisphereLight(0xffffff, 0x7890a4, 2.2));
      const key = new THREE.DirectionalLight(0xffffff, 2.4);
      key.position.set(3, 5, 4);
      key.castShadow = !isAndroid;
      scene.add(key);

      const root = new THREE.Group();
      scene.add(root);
      const labelEntries = [];
      annotations.forEach((annotation) => {
        const label = createLabel(annotation);
        labelEntries.push(label);
        root.add(label.group);
      });
      loader.load(modelUrl, (gltf) => {
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const scale = 2.1 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        model.traverse((node) => { if (node.isMesh) { node.castShadow = !isAndroid; node.receiveShadow = !isAndroid; } });
        root.add(model);
      });
      if (!isAndroid) {
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.28 }));
        ground.receiveShadow = true;
        scene.add(ground);
      }
      camera.position.set(0, 2, 2);
      window.XR8.XrController.updateCameraProjectionMatrix({ origin: camera.position, facing: camera.quaternion });

      let gesture = null;
      let moved = false;
      let placed = false;
      const panel = document.getElementById('ar-annotation-panel');
      const panelReference = document.getElementById('ar-panel-reference');
      const panelText = document.getElementById('ar-panel-text');
      const showAnnotationPanel = (annotation) => {
        if (!panel || !panelReference || !panelText) return;
        panelReference.textContent = annotation.referencia || annotation.contenido || 'Escritura';
        panelText.textContent = annotation.texto || '';
        panel.hidden = false;
      };
      const pointer = (touch) => {
        const rect = canvas.getBoundingClientRect();
        return { x: ((touch.clientX - rect.left) / rect.width) * 2 - 1, y: -((touch.clientY - rect.top) / rect.height) * 2 + 1 };
      };
      const distance = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
      const angle = (touches) => Math.atan2(touches[1].clientY - touches[0].clientY, touches[1].clientX - touches[0].clientX);
      const placeAtScreenPoint = (touch) => {
        const rect = canvas.getBoundingClientRect();
        const x = THREE.MathUtils.clamp((touch.clientX - rect.left) / rect.width, 0, 1);
        const y = THREE.MathUtils.clamp((touch.clientY - rect.top) / rect.height, 0, 1);
        try {
          const hits = window.XR8.XrController.hitTest(x, y, ['FEATURE_POINT', 'ESTIMATED_SURFACE', 'DETECTED_SURFACE']);
          const hit = hits?.[0];
          if (hit?.position) {
            // El modelo se normaliza con la base en Y=0; usamos el punto detectado solo para X/Z.
            root.position.set(hit.position.x, 0, hit.position.z);
            placed = true;
            return true;
          }
        } catch (error) { console.warn('No se pudo estimar la superficie.', error); }
        return false;
      };
      const tappedTitle = (touch) => {
        const rect = canvas.getBoundingClientRect();
        const tx = touch.clientX - rect.left;
        const ty = touch.clientY - rect.top;
        const projected = new THREE.Vector3();
        let selected = null;
        let bestDistance = Infinity;
        // El modelo puede haberse movido, rotado o escalado entre dos frames.
        // Actualizamos las matrices antes de proyectar los títulos a la pantalla.
        root.updateMatrixWorld(true);
        camera.updateMatrixWorld(true);
        labelEntries.forEach((entry) => {
          entry.title.getWorldPosition(projected);
          projected.project(camera);
          const centerX = (projected.x * 0.5 + 0.5) * rect.width;
          const centerY = (-projected.y * 0.5 + 0.5) * rect.height;
          const rightEdge = new THREE.Vector3(entry.title.scale.x / 2, 0, 0).applyMatrix4(entry.title.matrixWorld).project(camera);
          const topEdge = new THREE.Vector3(0, entry.title.scale.y / 2, 0).applyMatrix4(entry.title.matrixWorld).project(camera);
          const halfWidth = Math.max(42, Math.abs((rightEdge.x * 0.5 + 0.5) * rect.width - centerX));
          const halfHeight = Math.max(30, Math.abs((-topEdge.y * 0.5 + 0.5) * rect.height - centerY));
          const normalizedDistance = ((tx - centerX) ** 2) / (halfWidth * halfWidth) + ((ty - centerY) ** 2) / (halfHeight * halfHeight);
          if (normalizedDistance <= 1.35 && normalizedDistance < bestDistance) {
            bestDistance = normalizedDistance;
            selected = entry;
          }
        });
        return selected;
      };
      canvas.addEventListener('touchstart', (event) => {
        event.preventDefault();
        moved = false;
        if (event.touches.length === 1) {
          const title = tappedTitle(event.touches[0]);
          if (title) {
            showAnnotationPanel(title.annotation);
            gesture = { mode: 'tap' };
          } else if (!placed) {
            placeAtScreenPoint(event.touches[0]);
            gesture = { mode: 'tap' };
          } else gesture = { mode: 'move', startX: event.touches[0].clientX, startY: event.touches[0].clientY, x: event.touches[0].clientX, y: event.touches[0].clientY, rootX: root.position.x, rootZ: root.position.z, active: false };
        } else if (event.touches.length >= 2) {
          gesture = { mode: 'two', distance: distance(event.touches), angle: angle(event.touches), scale: root.scale.x, rotation: root.rotation.y };
        }
      }, { passive: false });
      canvas.addEventListener('touchmove', (event) => {
        event.preventDefault();
        if (!gesture || gesture.mode === 'tap') return;
        if (gesture.mode === 'move' && event.touches.length === 1) {
          const totalMovement = Math.hypot(event.touches[0].clientX - gesture.startX, event.touches[0].clientY - gesture.startY);
          if (!gesture.active && totalMovement < 10) return;
          gesture.active = true;
          moved = true;
          root.position.x = gesture.rootX + (event.touches[0].clientX - gesture.x) * 0.004;
          root.position.z = gesture.rootZ + (event.touches[0].clientY - gesture.y) * 0.004;
          gesture.rootX = root.position.x;
          gesture.rootZ = root.position.z;
          gesture.x = event.touches[0].clientX;
          gesture.y = event.touches[0].clientY;
        } else if (gesture.mode === 'two' && event.touches.length >= 2) {
          moved = true;
          root.scale.setScalar(THREE.MathUtils.clamp(gesture.scale * distance(event.touches) / gesture.distance, 0.45, 2.8));
          root.rotation.y = gesture.rotation + angle(event.touches) - gesture.angle;
        }
      }, { passive: false });
      canvas.addEventListener('touchend', (event) => {
        event.preventDefault();
        gesture = null;
      }, { passive: false });
    },
  };
}

export async function start8thWallAR({ modelUrl, annotations, links = [] }) {
  if (running) return;
  const XR8 = await waitForEngine();
  running = true;
  document.body.classList.add('ar-active');
  const resourceMarkup = links.length ? `<div id="ar-resources" class="ar-resources"><span>Recursos</span>${links.map((link) => `<a href="${String(link.url).replace(/"/g, '&quot;')}" target="_blank" rel="noreferrer">${String(link.titulo || 'Abrir recurso').replace(/</g, '&lt;')} ↗</a>`).join('')}</div>` : '';
  const panelMarkup = '<aside id="ar-annotation-panel" class="ar-annotation-panel" hidden><div class="ar-panel-heading"><strong id="ar-panel-reference"></strong><button id="ar-panel-close" type="button" aria-label="Cerrar escritura">×</button></div><p id="ar-panel-text"></p></aside>';
  document.body.insertAdjacentHTML('beforeend', `<canvas id="camerafeed"></canvas><button id="exit-ar" type="button">Salir de AR</button>${panelMarkup}${resourceMarkup}`);
  document.getElementById('ar-panel-close')?.addEventListener('click', () => { document.getElementById('ar-annotation-panel').hidden = true; });
  const exitButton = document.getElementById('exit-ar');
  exitButton.addEventListener('click', () => {
    if (XR8.stop) XR8.stop();
    document.getElementById('camerafeed')?.remove();
    document.getElementById('ar-annotation-panel')?.remove();
    document.getElementById('ar-resources')?.remove();
    exitButton.remove();
    document.body.classList.remove('ar-active');
    running = false;
  }, { once: true });
  const modules = [XR8.GlTextureRenderer.pipelineModule(), XR8.Threejs.pipelineModule(), XR8.XrController.pipelineModule(), window.LandingPage?.pipelineModule?.(), window.XRExtras?.FullWindowCanvas?.pipelineModule?.(), window.XRExtras?.Loading?.pipelineModule?.(), window.XRExtras?.RuntimeError?.pipelineModule?.(), initScenePipelineModule({ modelUrl, annotations })].filter(Boolean);
  XR8.addCameraPipelineModules(modules);
  XR8.run({ canvas: document.getElementById('camerafeed'), allowedDevices: XR8.XrConfig.device().ANY });
}
