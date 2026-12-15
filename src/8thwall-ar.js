import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

window.THREE = THREE;

let running = false;

function waitForEngine() {
  if (window.XR8) return Promise.resolve(window.XR8);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => reject(new Error('8th Wall no cargo a tiempo.')), 15000);
    window.addEventListener('xrloaded', () => {
      window.clearTimeout(timeout);
      resolve(window.XR8);
    }, { once: true });
  });
}

function createLabel(annotation) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.fillStyle = annotation.color || '#2169D3';
  context.beginPath();
  context.roundRect?.(10, 10, 492, 108, 20);
  if (!context.roundRect) context.fillRect(10, 10, 492, 108);
  context.fill();
  context.fillStyle = '#ffffff';
  context.font = '700 32px Arial';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(annotation.contenido, 256, 64, 450);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.position.fromArray(annotation.posicion || [0, 1.5, 0]);
  const size = annotation.tamano || 0.16;
  sprite.scale.set(size * 3.2, size * 0.8, 1);
  return sprite;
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
      key.castShadow = true;
      scene.add(key);

      const root = new THREE.Group();
      root.position.set(0, 0, 0);
      scene.add(root);
      annotations.forEach((annotation) => root.add(createLabel(annotation)));

      loader.load(modelUrl, (gltf) => {
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const scale = 2.1 / Math.max(size.x, size.y, size.z);
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
        model.traverse((node) => {
          if (node.isMesh) {
            node.castShadow = !isAndroid;
            node.receiveShadow = !isAndroid;
          }
        });
        root.add(model);
      });

      if (!isAndroid) {
        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2),
          new THREE.ShadowMaterial({ opacity: 0.28 })
        );
        ground.receiveShadow = true;
        scene.add(ground);
      }
      camera.position.set(0, 2, 2);
      window.XR8.XrController.updateCameraProjectionMatrix({ origin: camera.position, facing: camera.quaternion });
      canvas.addEventListener('touchmove', (event) => event.preventDefault(), { passive: false });
      canvas.addEventListener('touchstart', (event) => {
        if (event.touches.length === 1) window.XR8.XrController.recenter();
      }, true);
    },
  };
}

export async function start8thWallAR({ modelUrl, annotations }) {
  if (running) return;
  const XR8 = await waitForEngine();
  running = true;
  document.body.classList.add('ar-active');
  document.body.insertAdjacentHTML('beforeend', '<canvas id="camerafeed"></canvas><button id="exit-ar" type="button">Salir de AR</button>');
  const exitButton = document.getElementById('exit-ar');
  exitButton.addEventListener('click', () => {
    if (XR8.stop) XR8.stop();
    document.getElementById('camerafeed')?.remove();
    exitButton.remove();
    document.body.classList.remove('ar-active');
    running = false;
  }, { once: true });

  const modules = [
    XR8.GlTextureRenderer.pipelineModule(),
    XR8.Threejs.pipelineModule(),
    XR8.XrController.pipelineModule(),
    window.LandingPage?.pipelineModule?.(),
    window.XRExtras?.FullWindowCanvas?.pipelineModule?.(),
    window.XRExtras?.Loading?.pipelineModule?.(),
    window.XRExtras?.RuntimeError?.pipelineModule?.(),
    initScenePipelineModule({ modelUrl, annotations }),
  ].filter(Boolean);
  XR8.addCameraPipelineModules(modules);
  XR8.run({ canvas: document.getElementById('camerafeed'), allowedDevices: XR8.XrConfig.device().ANY });
}
