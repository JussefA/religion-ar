import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { start8thWallAR } from './8thwall-ar.js';

const DEMO_MODEL = 'https://modelviewer.dev/shared-assets/models/Astronaut.glb';
const state = {
  lesson: { titulo: 'El templo de Salomón', descripcion: 'Una introducción al templo y su significado.', modelo: DEMO_MODEL, textos: [] },
  modelUrl: DEMO_MODEL,
  modelName: 'Usando modelo de demostración',
  modelFile: null,
  selectedAnnotation: null,
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const loader = new GLTFLoader();

function normalizeAnnotations(annotations = []) {
  return annotations.map((item, index) => {
    const legacy = String(item.contenido || '');
    const separator = legacy.indexOf(':');
    const referencia = String(item.referencia ?? (separator >= 0 ? `${legacy.slice(0, separator + 1)}` : legacy));
    const texto = String(item.texto ?? (separator >= 0 ? legacy.slice(separator + 1).trim() : ''));
    return {
      ...item,
      id: item.id || `texto-${index + 1}`,
      referencia,
      texto,
      contenido: `${referencia}${texto ? ` ${texto}` : ''}`,
      posicion: Array.isArray(item.posicion) ? item.posicion : [0, 1.5, 0],
    };
  });
}

function annotationLabel(item) {
  return item.referencia || item.contenido || 'Sin referencia';
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove('is-visible'), 2600);
}

function setupStage(element, { editor = false } = {}) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef4f8);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
  camera.position.set(0, 1.15, 4.1);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  element.appendChild(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 1, 0);
  controls.minDistance = 1.5;
  controls.maxDistance = 8;
  const root = new THREE.Group();
  scene.add(root);
  const labels = new THREE.Group();
  root.add(labels);
  const overlayLayer = document.createElement('div');
  overlayLayer.className = 'annotation-overlay-layer';
  document.body.appendChild(overlayLayer);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8da4b8, 2.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 5, 4);
  scene.add(key);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 64), new THREE.MeshBasicMaterial({ color: 0xdde8ef, transparent: true, opacity: .65 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.9;
  scene.add(floor);
  const raycaster = new THREE.Raycaster();
  let currentModel = null;
  let loadRequest = 0;
  let draggedLabel = null;
  let lastPointer = null;
  let hitTestSource = null;
  let viewerReferenceSpace = null;
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.08, 0.1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x2169d3 })
  );
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  function resize() {
    const { width, height } = element.getBoundingClientRect();
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function clearLabels() {
    while (labels.children.length) labels.remove(labels.children[0]);
    overlayLayer.replaceChildren();
  }

  function fitToContent() {
    const annotations = state.lesson.textos || [];
    const maxHorizontal = Math.max(1.9, ...annotations.map((item) => Math.abs(item.posicion?.[0] || 0) + 0.55));
    const maxVertical = Math.max(2.1, ...annotations.map((item) => Math.abs(item.posicion?.[1] || 0) + 0.45));
    const verticalAngle = THREE.MathUtils.degToRad(camera.fov / 2);
    const horizontalAngle = Math.atan(Math.tan(verticalAngle) * camera.aspect);
    const distanceForWidth = maxHorizontal / Math.max(Math.tan(horizontalAngle), 0.1);
    const distanceForHeight = maxVertical / Math.max(Math.tan(verticalAngle), 0.1);
    const distance = Math.max(4.1, distanceForWidth, distanceForHeight);
    camera.position.set(0, Math.max(1.15, maxVertical * 0.45), distance);
    controls.target.set(0, Math.max(0.8, maxVertical * 0.42), 0);
    controls.update();
  }

  function addLabel(annotation, index) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    context.fillStyle = `${annotation.color || '#2169D3'}E8`;
    context.beginPath();
    context.moveTo(30, 10);
    context.lineTo(482, 10);
    context.quadraticCurveTo(502, 10, 502, 30);
    context.lineTo(502, 98);
    context.quadraticCurveTo(502, 118, 482, 118);
    context.lineTo(30, 118);
    context.quadraticCurveTo(10, 118, 10, 98);
    context.lineTo(10, 30);
    context.quadraticCurveTo(10, 10, 30, 10);
    context.closePath();
    context.fill();
    context.fillStyle = '#ffffff';
    context.font = '700 34px Arial';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(annotation.referencia || annotation.contenido, 256, 64, 450);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
    const [x, y, z] = annotation.posicion || [0, 1, 0];
    sprite.position.set(x, y, z);
    sprite.scale.set(annotation.tamano * 3.2, annotation.tamano * .8, 1);
    sprite.userData.annotationId = annotation.id;
    sprite.userData.index = index;
    labels.add(sprite);

    const overlay = document.createElement('button');
    overlay.type = 'button';
    overlay.className = 'annotation-overlay';
    overlay.textContent = [annotation.referencia, annotation.texto].filter(Boolean).join(' ');
    overlay.dataset.annotationId = annotation.id;
    overlay.style.backgroundColor = `${annotation.color || '#2169D3'}E8`;
    overlay.style.display = 'block';
    overlay.style.visibility = 'visible';
    overlay.style.left = '50%';
    overlay.style.top = '28%';
    overlay.addEventListener('pointerdown', (event) => {
      if (!editor) return;
      event.preventDefault();
      event.stopPropagation();
      draggedLabel = sprite;
      lastPointer = { x: event.clientX, y: event.clientY };
      controls.enabled = false;
      overlay.setPointerCapture?.(event.pointerId);
      selectAnnotation(annotation.id);
    });
    overlayLayer.appendChild(overlay);
  }

  function updateOverlayPositions() {
    const rect = element.getBoundingClientRect();
    const owningView = element.closest('.view');
    if (!owningView?.classList.contains('is-visible') || rect.width < 1 || rect.height < 1) {
      overlayLayer.style.display = 'none';
      return;
    }
    overlayLayer.style.display = 'block';
    overlayLayer.style.left = `${rect.left}px`;
    overlayLayer.style.top = `${rect.top}px`;
    overlayLayer.style.width = `${rect.width}px`;
    overlayLayer.style.height = `${rect.height}px`;
    const projected = new THREE.Vector3();
    labels.children.forEach((sprite) => {
      const overlay = overlayLayer.querySelector(`[data-annotation-id="${CSS.escape(sprite.userData.annotationId)}"]`);
      if (!overlay) return;
      sprite.getWorldPosition(projected);
      projected.project(camera);
      const rawX = Number.isFinite(projected.x) ? (projected.x * 0.5 + 0.5) * rect.width : rect.width * 0.5;
      const rawY = Number.isFinite(projected.y) ? (-projected.y * 0.5 + 0.5) * rect.height : rect.height * 0.5;
      const margin = 24;
      overlay.hidden = false;
      overlay.style.left = `${Math.min(rect.width - margin, Math.max(margin, rawX))}px`;
      overlay.style.top = `${Math.min(rect.height - margin, Math.max(margin, rawY))}px`;
    });
  }

  function loadModel(url) {
    const requestId = ++loadRequest;
    if (currentModel) root.remove(currentModel);
    clearLabels();
    currentModel = null;
    loader.load(url, (gltf) => {
      if (requestId !== loadRequest) return;
      currentModel = gltf.scene;
      const box = new THREE.Box3().setFromObject(currentModel);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const scale = 2.1 / Math.max(size.x, size.y, size.z);
      currentModel.scale.setScalar(scale);
      currentModel.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      root.add(currentModel);
      setAnnotations(state.lesson.textos);
    }, undefined, () => {
      showToast('No se pudo cargar el modelo. Revisa el archivo o la conexión.');
    });
  }

  function setAnnotations(annotations) {
    clearLabels();
    annotations.forEach(addLabel);
    fitToContent();
  }

  renderer.domElement.addEventListener('pointerdown', (event) => {
    if (!editor) return;
    const rect = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1), camera);
    const hit = raycaster.intersectObjects(labels.children)[0];
    if (hit) {
      event.preventDefault();
      draggedLabel = hit.object;
      lastPointer = { x: event.clientX, y: event.clientY };
      controls.enabled = false;
      renderer.domElement.setPointerCapture?.(event.pointerId);
      selectAnnotation(hit.object.userData.annotationId);
    }
  });

  const moveDraggedLabel = (event) => {
    if (!editor || !draggedLabel || !lastPointer) return;
    const rect = element.getBoundingClientRect();
    const cameraDistance = camera.position.distanceTo(controls.target);
    const worldPerPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * cameraDistance) / Math.max(rect.height, 1);
    draggedLabel.position.x += (event.clientX - lastPointer.x) * worldPerPixel;
    draggedLabel.position.y -= (event.clientY - lastPointer.y) * worldPerPixel;
    lastPointer = { x: event.clientX, y: event.clientY };
    const annotation = state.lesson.textos.find((item) => item.id === draggedLabel.userData.annotationId);
    if (annotation) {
      annotation.posicion = [Number(draggedLabel.position.x.toFixed(2)), Number(draggedLabel.position.y.toFixed(2)), Number(draggedLabel.position.z.toFixed(2))];
      syncEditorAnnotationInputs(annotation);
    }
  };
  renderer.domElement.addEventListener('pointermove', moveDraggedLabel);
  element.addEventListener('pointermove', moveDraggedLabel);
  window.addEventListener('pointermove', moveDraggedLabel);

  const stopDragging = (event) => {
    if (!draggedLabel) return;
    renderer.domElement.releasePointerCapture?.(event.pointerId);
    draggedLabel = null;
    lastPointer = null;
    controls.enabled = true;
  };
  renderer.domElement.addEventListener('pointerup', stopDragging);
  renderer.domElement.addEventListener('pointercancel', stopDragging);
  element.addEventListener('pointerup', stopDragging);
  element.addEventListener('pointercancel', stopDragging);
  window.addEventListener('pointerup', stopDragging);
  window.addEventListener('pointercancel', stopDragging);

  function selectAnnotation(id) {
    state.selectedAnnotation = id;
    $$('.editor-annotation').forEach((item) => item.classList.toggle('is-selected', item.dataset.id === id));
  }

  function reset() {
    camera.position.set(0, 1.15, 4.1);
    controls.target.set(0, 1, 0);
    controls.update();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(element);
  resize();
  loadModel(state.modelUrl);
  function animate() { requestAnimationFrame(animate); controls.update(); updateOverlayPositions(); renderer.render(scene, camera); }
  animate();
  return {
    loadModel,
    setAnnotations,
    reset,
    enterAR: async () => {
      if (editor) return;
      try {
        await start8thWallAR({ modelUrl: state.modelUrl, annotations: state.lesson.textos, links: state.lesson.links || [] });
      } catch (error) {
        console.error(error);
        showToast('No se pudo iniciar AR. Revisa permisos de cámara y HTTPS.');
      }
    },
  };
}

const viewerStage = setupStage($('#viewer-stage'));
const editorStage = setupStage($('#editor-stage'), { editor: true });

function renderLesson() {
  $('#lesson-title').textContent = state.lesson.titulo;
  $('#lesson-description').textContent = state.lesson.descripcion;
  $('#edit-title').value = state.lesson.titulo;
  $('#edit-description').value = state.lesson.descripcion;
  $('#annotation-count').textContent = `Escrituras (${state.lesson.textos.length})`;
  $('.count-badge').textContent = String(state.lesson.textos.length).padStart(2, '0');
  $('#annotation-list').innerHTML = state.lesson.textos.map((item, index) => `<div class="annotation-item"><span class="annotation-number">${String(index + 1).padStart(2, '0')}</span><div><strong>${escapeHtml(annotationLabel(item))}</strong>${item.texto ? `<span>${escapeHtml(item.texto)}</span>` : '<span>Texto flotante alrededor del modelo</span>'}</div></div>`).join('');
  renderResourceLinks();
  renderEditorLinks();
  viewerStage.setAnnotations(state.lesson.textos);
  editorStage.setAnnotations(state.lesson.textos);
  renderEditorAnnotations();
}

function renderEditorAnnotations() {
  $('#editor-annotations').innerHTML = state.lesson.textos.map((item, index) => `<div class="editor-annotation" data-id="${item.id}"><div class="annotation-row"><label>Referencia<input data-field="referencia" data-id="${item.id}" value="${escapeAttribute(item.referencia)}" aria-label="Referencia ${index + 1}" /></label><button class="delete-button" data-delete="${item.id}" title="Eliminar texto">×</button></div><label>Texto de la escritura<textarea rows="3" data-field="texto" data-id="${item.id}" aria-label="Texto de la escritura ${index + 1}">${escapeHtml(item.texto)}</textarea></label><div class="position-grid"><label>X<input type="number" step="0.1" data-field="x" data-id="${item.id}" value="${item.posicion[0]}" /></label><label>Y<input type="number" step="0.1" data-field="y" data-id="${item.id}" value="${item.posicion[1]}" /></label><label>Z<input type="number" step="0.1" data-field="z" data-id="${item.id}" value="${item.posicion[2]}" /></label></div></div>`).join('');
}

function syncEditorAnnotationInputs(annotation) {
  const card = $(`.editor-annotation[data-id="${CSS.escape(annotation.id)}"]`);
  if (!card) return;
  ['x', 'y', 'z'].forEach((axis, index) => {
    const input = card.querySelector(`[data-field="${axis}"]`);
    if (input && document.activeElement !== input) input.value = annotation.posicion[index];
  });
}

function renderEditorLinks() {
  const container = $('#editor-links');
  if (!container) return;
  container.innerHTML = (state.lesson.links || []).map((link, index) => `<div class="editor-link" data-link-index="${index}"><div class="annotation-row"><label>Nombre<input data-link-field="titulo" data-link-index="${index}" value="${escapeAttribute(link.titulo || '')}" /></label><button class="delete-button" data-delete-link="${index}" title="Eliminar enlace">×</button></div><label>URL<input type="url" data-link-field="url" data-link-index="${index}" value="${escapeAttribute(link.url || '')}" placeholder="https://..." /></label></div>`).join('');
}

function renderResourceLinks() {
  const links = state.lesson.links || [];
  $('#resource-dock').hidden = !links.length;
  $('#resource-links').innerHTML = links.map((link) => `<a class="resource-link" href="${escapeAttribute(link.url)}" target="_blank" rel="noreferrer">${escapeHtml(link.titulo || 'Abrir recurso')} ↗</a>`).join('');
}

function escapeHtml(value) { return String(value).replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char])); }
function escapeAttribute(value) { return escapeHtml(value); }

async function loadLesson() {
  try {
    const response = await fetch('content/leccion.json');
    if (!response.ok) throw new Error('lesson');
    state.lesson = await response.json();
    state.lesson.textos = normalizeAnnotations(state.lesson.textos);
    state.modelUrl = /^https?:\/\//.test(state.lesson.modelo) || state.lesson.modelo.startsWith('/')
      ? state.lesson.modelo
      : `content/${state.lesson.modelo}`;
    viewerStage.loadModel(state.modelUrl);
    editorStage.loadModel(state.modelUrl);
  } catch { /* The demo state keeps the prototype usable from a static copy. */ }
  renderLesson();
}

function download(name, content, type = 'application/json') {
  const blob = new Blob([content], { type });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

$$('.tab').forEach((tab) => tab.addEventListener('click', () => {
  $$('.tab').forEach((item) => item.classList.toggle('is-active', item === tab));
  $$('.view').forEach((view) => view.classList.toggle('is-visible', view.id === tab.dataset.view));
}));

$('#reset-view').addEventListener('click', () => viewerStage.reset());
$('#enter-ar').addEventListener('click', () => viewerStage.enterAR());
$('#edit-title').addEventListener('input', (event) => { state.lesson.titulo = event.target.value; renderLesson(); });
$('#edit-description').addEventListener('input', (event) => { state.lesson.descripcion = event.target.value; renderLesson(); });
$('#add-annotation').addEventListener('click', () => {
  state.lesson.textos.push({ id: crypto.randomUUID(), referencia: 'Nueva referencia:', texto: 'Escribe aquí el texto de la escritura.', contenido: 'Nueva referencia: Escribe aquí el texto de la escritura.', posicion: [0, 1.5, 0], color: '#2169D3', tamano: 0.16 });
  renderLesson();
});
$('#editor-annotations').addEventListener('click', (event) => {
  const id = event.target.dataset.delete;
  if (!id) return;
  state.lesson.textos = state.lesson.textos.filter((item) => item.id !== id);
  renderLesson();
});
$('#editor-annotations').addEventListener('input', (event) => {
  const id = event.target.dataset.id;
  const item = state.lesson.textos.find((entry) => entry.id === id);
  if (!item) return;
  const field = event.target.dataset.field;
  if (field === 'referencia') item.referencia = event.target.value;
  if (field === 'texto') item.texto = event.target.value;
  if (field === 'x') item.posicion[0] = Number(event.target.value);
  if (field === 'y') item.posicion[1] = Number(event.target.value);
  if (field === 'z') item.posicion[2] = Number(event.target.value);
  item.contenido = `${item.referencia || ''}${item.texto ? ` ${item.texto}` : ''}`.trim();
  viewerStage.setAnnotations(state.lesson.textos);
  editorStage.setAnnotations(state.lesson.textos);
});
$('#editor-links').addEventListener('click', (event) => {
  const index = event.target.dataset.deleteLink;
  if (index === undefined) return;
  state.lesson.links.splice(Number(index), 1);
  renderLesson();
});
$('#editor-links').addEventListener('input', (event) => {
  const index = Number(event.target.dataset.linkIndex);
  const field = event.target.dataset.linkField;
  if (!field || !state.lesson.links[index]) return;
  state.lesson.links[index][field] = event.target.value;
  renderResourceLinks();
});
$('#add-link').addEventListener('click', () => {
  state.lesson.links = state.lesson.links || [];
  state.lesson.links.push({ titulo: 'Nuevo recurso', url: 'https://' });
  renderLesson();
});
$('#model-file').addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (!file) return;
  state.modelUrl = URL.createObjectURL(file);
  state.modelName = file.name;
  state.modelFile = file;
  state.lesson.modelo = file.name;
  $('#model-name').textContent = file.name;
  viewerStage.loadModel(state.modelUrl);
  editorStage.loadModel(state.modelUrl);
  showToast('Modelo cargado en la vista previa.');
});
$('#export-lesson').addEventListener('click', () => {
  download('leccion.json', JSON.stringify(state.lesson, null, 2));
  if (state.modelFile) download(state.modelFile.name, state.modelFile, state.modelFile.type || 'model/gltf-binary');
  showToast(state.modelFile ? 'Lección y modelo exportados.' : 'Lección exportada. Usa un modelo local para exportarlo también.');
});

loadLesson();
