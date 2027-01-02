let running = false;

function waitForEngine() {
  if (window.XR8) return Promise.resolve(window.XR8);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('8th Wall no cargo a tiempo.')), 15000);
    window.addEventListener('xrloaded', () => { window.clearTimeout(timeout); resolve(window.XR8); }, { once: true });
  });
}

function waitForAFrame() {
  if (window.AFRAME) return Promise.resolve(window.AFRAME);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('A-Frame no cargo a tiempo.')), 15000);
    const check = () => {
      if (window.AFRAME) { window.clearTimeout(timeout); resolve(window.AFRAME); }
    };
    window.addEventListener('load', check, { once: true });
    window.setTimeout(check, 0);
  });
}

function escapeAttribute(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function registerReligionComponents(AFRAME) {
  if (!AFRAME.components['religion-model-normalizer']) {
    AFRAME.registerComponent('religion-model-normalizer', {
      init() {
        this.el.addEventListener('model-loaded', () => {
          const THREE = window.THREE || AFRAME.THREE;
          const mesh = this.el.getObject3D('mesh');
          if (!mesh || !THREE) return;
          const box = new THREE.Box3().setFromObject(mesh);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const scale = 2.1 / Math.max(size.x, size.y, size.z);
          mesh.scale.setScalar(scale);
          mesh.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        });
      },
    });
  }
}

function markerMarkup(annotation) {
  const reference = annotation.referencia || annotation.contenido || 'Escritura';
  const width = Math.min(3.2, Math.max(1.1, reference.length * 0.045));
  const color = escapeAttribute(annotation.color || '#2169D3');
  const position = (annotation.posicion || [0, 1.5, 0]).join(' ');
  return `<a-entity class="ar-marker" position="${escapeAttribute(position)}" look-at="#ar-camera"><a-plane width="${width.toFixed(2)}" height="0.34" material="color: ${color}; transparent: true; opacity: 0.9; side: double"></a-plane><a-text value="${escapeAttribute(reference)}" align="center" color="#FFFFFF" width="${Math.max(2, width * 1.8).toFixed(2)}" wrap-count="28" position="0 0 0.02"></a-text></a-entity>`;
}

function createScene({ modelUrl, annotations }) {
  const scene = document.createElement('a-scene');
  scene.id = 'religion-ar-scene';
  scene.setAttribute('xrconfig', 'cameraDirection: back;');
  scene.setAttribute('xrweb', 'scale: absolute;');
  scene.setAttribute('renderer', 'colorManagement: true; antialias: true; alpha: true;');
  scene.setAttribute('embedded', '');
  scene.innerHTML = `<a-assets timeout="15000"><a-asset-item id="religion-model-asset" src="${escapeAttribute(modelUrl)}"></a-asset-item></a-assets><a-entity id="ar-root" position="0 0 0"><a-entity id="ar-model" gltf-model="#religion-model-asset" religion-model-normalizer></a-entity>${annotations.map(markerMarkup).join('')}</a-entity><a-entity light="type: ambient; color: #ffffff; intensity: 1.5"></a-entity><a-entity light="type: directional; color: #ffffff; intensity: 1.8" position="3 5 4"></a-entity><a-camera id="ar-camera" position="0 2 2" camera="active: true" look-controls-enabled="false"></a-camera>`;
  document.body.appendChild(scene);
  return scene;
}

function setupGestures(scene) {
  const canvas = scene.canvas;
  const root = document.getElementById('ar-root');
  if (!canvas || !root) return;
  const rootObject = root.object3D;
  let gesture = null;
  let placed = false;
  const distance = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  const angle = (touches) => Math.atan2(touches[1].clientY - touches[0].clientY, touches[1].clientX - touches[0].clientX);
  const placeAt = (touch) => {
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (touch.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (touch.clientY - rect.top) / rect.height));
    try {
      const hits = window.XR8.XrController.hitTest(x, y, ['FEATURE_POINT', 'ESTIMATED_SURFACE', 'DETECTED_SURFACE']);
      const hit = hits?.[0];
      if (hit?.position) {
        rootObject.position.set(hit.position.x, 0, hit.position.z);
        placed = true;
      }
    } catch (error) { console.warn('No se pudo colocar el modelo sobre la superficie.', error); }
  };
  canvas.addEventListener('touchstart', (event) => {
    event.preventDefault();
    if (event.touches.length === 1) {
      if (!placed) { placeAt(event.touches[0]); gesture = { mode: 'tap' }; return; }
      gesture = { mode: 'move', startX: event.touches[0].clientX, startY: event.touches[0].clientY, x: event.touches[0].clientX, y: event.touches[0].clientY, active: false, rootX: rootObject.position.x, rootZ: rootObject.position.z };
    } else if (event.touches.length >= 2) {
      gesture = { mode: 'two', distance: distance(event.touches), angle: angle(event.touches), scale: rootObject.scale.x, rotation: rootObject.rotation.y };
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (event) => {
    event.preventDefault();
    if (!gesture || gesture.mode === 'tap') return;
    if (gesture.mode === 'move' && event.touches.length === 1) {
      const dx = event.touches[0].clientX - gesture.startX;
      const dy = event.touches[0].clientY - gesture.startY;
      if (!gesture.active && Math.hypot(dx, dy) < 10) return;
      gesture.active = true;
      rootObject.position.x = gesture.rootX + dx * 0.004;
      rootObject.position.z = gesture.rootZ + dy * 0.004;
    } else if (gesture.mode === 'two' && event.touches.length >= 2) {
      rootObject.scale.setScalar(Math.max(0.45, Math.min(2.8, gesture.scale * distance(event.touches) / gesture.distance)));
      rootObject.rotation.y = gesture.rotation + angle(event.touches) - gesture.angle;
    }
  }, { passive: false });
  canvas.addEventListener('touchend', () => { gesture = null; }, { passive: false });
}

export async function start8thWallAR({ modelUrl, annotations, links = [] }) {
  if (running) return;
  const [XR8, AFRAME] = await Promise.all([waitForEngine(), waitForAFrame()]);
  registerReligionComponents(AFRAME);
  running = true;
  document.body.classList.add('ar-active');
  const resourceMarkup = links.length ? `<div id="ar-resources" class="ar-resources"><span>Recursos</span>${links.map((link, index) => `<div class="ar-resource-row"><button class="ar-resource-number" type="button" data-resource-index="${index}">${index + 1}</button><a href="${escapeAttribute(link.url)}" target="_blank" rel="noreferrer">${String(link.titulo || 'Abrir recurso').replace(/</g, '&lt;')} ↗</a></div>`).join('')}</div>` : '';
  const panelMarkup = '<aside id="ar-annotation-panel" class="ar-annotation-panel" hidden><div class="ar-panel-heading"><strong id="ar-panel-reference"></strong><button id="ar-panel-close" type="button" aria-label="Cerrar escritura">×</button></div><p id="ar-panel-text"></p></aside>';
  document.body.insertAdjacentHTML('beforeend', `<button id="exit-ar" type="button">Salir de AR</button>${panelMarkup}${resourceMarkup}`);
  const scene = createScene({ modelUrl, annotations });
  scene.addEventListener('renderstart', () => setupGestures(scene), { once: true });
  document.getElementById('ar-panel-close')?.addEventListener('click', () => { document.getElementById('ar-annotation-panel').hidden = true; });
  document.querySelectorAll('[data-resource-index]').forEach((button) => button.addEventListener('click', () => {
    const index = Number(button.dataset.resourceIndex);
    const link = links[index];
    if (!link) return;
    document.getElementById('ar-panel-reference').textContent = link.titulo || `Escritura ${index + 1}`;
    document.getElementById('ar-panel-text').textContent = link.texto || annotations[index]?.texto || '';
    document.getElementById('ar-annotation-panel').hidden = false;
  }));
  const exitButton = document.getElementById('exit-ar');
  exitButton.addEventListener('click', () => {
    if (XR8.stop) XR8.stop();
    scene.remove();
    document.getElementById('ar-annotation-panel')?.remove();
    document.getElementById('ar-resources')?.remove();
    exitButton.remove();
    document.body.classList.remove('ar-active');
    running = false;
  }, { once: true });
}
