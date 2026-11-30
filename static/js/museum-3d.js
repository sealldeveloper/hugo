import * as THREE from "three";
import { GLTFLoader } from "/vendor/three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "/vendor/three/examples/jsm/controls/OrbitControls.js";

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

for (const wrap of document.querySelectorAll("[data-seal-model]")) {
  initSealModel(wrap);
}

function initSealModel(wrap) {
  const canvas = wrap.querySelector("canvas");
  const status = wrap.querySelector(".museum-seal-model-status");
  const modelUrl = wrap.dataset.sealModel;
  if (!canvas || !status || !modelUrl) return;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch (error) {
    showError("3d preview unavailable");
    console.error("Unable to initialise the museum model renderer", error);
    return;
  }

  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 100);
  const turntable = new THREE.Group();
  scene.add(turntable);

  scene.add(new THREE.HemisphereLight(0xf8fafc, 0x111827, 2.6));

  const keyLight = new THREE.DirectionalLight(0xffffff, 3.4);
  keyLight.position.set(3, 4, 5);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 2.2);
  rimLight.position.set(-4, 2, -3);
  scene.add(rimLight);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 48),
    new THREE.MeshBasicMaterial({
      color: 0x000000,
      opacity: 0.28,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);

  let modelReady = false;
  let inView = true;
  let frameId = 0;
  let lastTime = performance.now();
  let rotation = -0.45;
  let controls;
  let dragging = false;

  const resize = () => {
    const width = Math.max(1, Math.round(wrap.clientWidth));
    const height = Math.max(1, Math.round(wrap.clientHeight));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (modelReady) renderer.render(scene, camera);
  };

  const animate = (time) => {
    frameId = 0;
    const elapsed = Math.min(50, time - lastTime);
    lastTime = time;

    if (!reducedMotion.matches && !dragging) {
      rotation += elapsed * 0.00065;
      turntable.rotation.y = rotation;
    }

    renderer.render(scene, camera);
    if (inView && !document.hidden && !reducedMotion.matches) {
      frameId = requestAnimationFrame(animate);
    }
  };

  const requestFrame = () => {
    if (!modelReady || frameId || !inView || document.hidden) return;
    lastTime = performance.now();
    frameId = requestAnimationFrame(animate);
  };

  const stopAnimation = () => {
    if (!frameId) return;
    cancelAnimationFrame(frameId);
    frameId = 0;
  };

  const visibilityObserver = new IntersectionObserver(
    ([entry]) => {
      inView = entry.isIntersecting;
      if (inView) requestFrame();
      else stopAnimation();
    },
    { rootMargin: "120px" },
  );
  visibilityObserver.observe(wrap);

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(wrap);
  resize();

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopAnimation();
    else requestFrame();
  });

  reducedMotion.addEventListener("change", () => {
    if (reducedMotion.matches) {
      stopAnimation();
      renderer.render(scene, camera);
    } else {
      requestFrame();
    }
  });

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    stopAnimation();
    showError("3d preview paused");
  });

  new GLTFLoader().load(
    modelUrl,
    (gltf) => {
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      const sphere = box.getBoundingSphere(new THREE.Sphere());

      model.position.sub(center);
      model.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = false;
        child.receiveShadow = false;
      });
      turntable.add(model);
      const displayScale = 1.45;
      turntable.scale.setScalar(displayScale);

      const radius = Math.max(sphere.radius, 0.01);
      const halfFov = THREE.MathUtils.degToRad(camera.fov * 0.5);
      camera.position.set(0, radius * 0.06, (radius / Math.sin(halfFov)) * 1.08);
      camera.near = Math.max(0.01, radius / 100);
      camera.far = radius * 20;
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();

      controls = new OrbitControls(camera, canvas);
      controls.enableZoom = false;
      controls.screenSpacePanning = true;
      controls.mouseButtons.MIDDLE = null;
      controls.touches.TWO = THREE.TOUCH.DOLLY_PAN; // Pan works, zoom stays disabled.
      controls.listenToKeyEvents(canvas);
      controls.saveState();
      controls.addEventListener("start", () => {
        dragging = true;
        canvas.classList.add("is-dragging");
      });
      controls.addEventListener("end", () => {
        dragging = false;
        lastTime = performance.now();
        canvas.classList.remove("is-dragging");
        requestFrame();
      });
      controls.addEventListener("change", () => {
        if (modelReady) renderer.render(scene, camera);
      });
      canvas.addEventListener("pointerdown", () => canvas.focus({ preventScroll: true }));
      canvas.addEventListener("dblclick", () => controls.reset());
      canvas.addEventListener("keydown", (event) => {
        if (event.key !== "Home") return;
        event.preventDefault();
        controls.reset();
      });

      shadow.scale.setScalar(radius * 1.15);
      shadow.position.y = -box.getSize(new THREE.Vector3()).y * 0.52 * displayScale;

      turntable.rotation.y = rotation;
      modelReady = true;
      wrap.dataset.modelReady = "true";
      status.hidden = true;
      resize();
      renderer.render(scene, camera);
      requestFrame();
    },
    undefined,
    (error) => {
      showError("couldn't load the 3d seal");
      console.error("Unable to load the museum seal model", error);
    },
  );

  function showError(message) {
    status.hidden = false;
    status.textContent = message;
    wrap.dataset.modelError = "true";
  }
}
