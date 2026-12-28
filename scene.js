import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { createStage } from "./stage.js";

/**
 * Interactive 3D Scope Prism:
 * Three interlocking plates representing Confirmed (emerald), Unclear (yellow),
 * and Missing (cream/obsidian) layers that float, tilt to cursor, respond to
 * drag, and separate cleanly as you scroll down into the workspace.
 */
export async function initHeroScene(canvas) {
  if (!canvas) return null;

  let dragYaw = 0;
  let dragPitch = 0;
  let targetYaw = 0;
  let targetPitch = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let pulseBoost = 0;

  let rootGroup = null;
  let layers = [];
  let ringMesh = null;
  let particles = null;

  const stage = await createStage(THREE, {
    canvas,
    fov: 30,
    near: 0.1,
    far: 100,
    setup({ scene, camera, renderer }) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.85;
      pmrem.dispose();

      // Studio lighting: warm key, cool fill, crisp yellow rim
      const keyLight = new THREE.DirectionalLight(0xfff6e5, 2.2);
      keyLight.position.set(4, 6, 5);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0xf5c542, 2.6);
      rimLight.position.set(-5, 2, -4);
      scene.add(rimLight);

      const fillLight = new THREE.PointLight(0x4ade80, 1.4, 18);
      fillLight.position.set(3, -3, 2);
      scene.add(fillLight);

      rootGroup = new THREE.Group();
      scene.add(rootGroup);

      // Rounded-bevel plate helper
      const plateGeo = new THREE.BoxGeometry(2.5, 0.16, 1.75, 4, 2, 4);

      // Layer 1 (Top): Confirmed — Frosted Emerald Glass
      const confirmedMat = new THREE.MeshPhysicalMaterial({
        color: 0x10b981,
        roughness: 0.18,
        metalness: 0.05,
        transmission: 0.65,
        thickness: 0.5,
        ior: 1.45,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
      });

      // Layer 2 (Middle): Unclear — Accent Yellow / Gold Core
      const unclearMat = new THREE.MeshPhysicalMaterial({
        color: 0xf5c542,
        roughness: 0.24,
        metalness: 0.35,
        clearcoat: 0.9,
        clearcoatRoughness: 0.15,
      });

      // Layer 3 (Bottom): Missing / Base — Warm Cream Ceramic
      const missingMat = new THREE.MeshPhysicalMaterial({
        color: 0xf7f5f0,
        roughness: 0.38,
        metalness: 0.08,
        clearcoat: 0.4,
      });

      const layerConfigs = [
        { mat: confirmedMat, baseY: 0.52, rotZ: 0.04, scale: 0.94 },
        { mat: unclearMat, baseY: 0.0, rotZ: -0.02, scale: 1.0 },
        { mat: missingMat, baseY: -0.52, rotZ: 0.02, scale: 1.06 },
      ];

      layers = layerConfigs.map((cfg) => {
        const mesh = new THREE.Mesh(plateGeo, cfg.mat);
        mesh.position.y = cfg.baseY;
        mesh.rotation.z = cfg.rotZ;
        mesh.scale.setScalar(cfg.scale);

        // Crisp hairline edge wireframe for architectural precision
        const edges = new THREE.EdgesGeometry(plateGeo);
        const line = new THREE.LineSegments(
          edges,
          new THREE.LineBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.22,
          })
        );
        mesh.add(line);
        rootGroup.add(mesh);
        return { mesh, ...cfg };
      });

      // Subtle orbital calibration ring
      const ringGeo = new THREE.TorusGeometry(2.05, 0.012, 16, 120);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf5c542,
        transparent: true,
        opacity: 0.42,
      });
      ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI / 2.25;
      rootGroup.add(ringMesh);

      // Ambient dust particles for spatial depth
      const count = 70;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 7.5;
        positions[i * 3 + 1] = (Math.random() - 0.5) * 5.5;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 5.5;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({
        color: 0xf7f5f0,
        size: 0.032,
        transparent: true,
        opacity: 0.45,
      });
      particles = new THREE.Points(pGeo, pMat);
      scene.add(particles);

      camera.position.set(0, 0.45, 7.2);
      camera.lookAt(0, 0, 0);
    },

    resize({ portrait, camera }) {
      if (!rootGroup) return;
      if (portrait) {
        camera.position.set(0, 0.45, 8.6);
        rootGroup.position.set(0, -0.1, 0);
      } else {
        camera.position.set(0, 0.45, 7.2);
        rootGroup.position.set(0, 0, 0);
      }
    },

    frame({ dt, time, pointer, reduced }) {
      if (!rootGroup) return;

      const scrollFactor = Math.min(1, Math.max(0, window.scrollY / 520));
      const k = 1 - Math.exp(-dt * 8);
      dragYaw += (targetYaw - dragYaw) * k;
      dragPitch += (targetPitch - dragPitch) * k;
      pulseBoost = Math.max(0, pulseBoost - dt * 1.6);

      const idleYaw = reduced ? 0.35 : Math.sin(time * 0.45) * 0.22 + 0.38;
      const idlePitch = reduced ? 0.24 : Math.cos(time * 0.35) * 0.06 + 0.26;

      rootGroup.rotation.y = idleYaw + pointer.x * 0.35 + dragYaw;
      rootGroup.rotation.x = idlePitch + pointer.y * 0.2 + dragPitch;

      // Separate layers on scroll or analyze pulse
      const spread = 1 + scrollFactor * 1.15 + pulseBoost * 0.7;
      layers.forEach((layer, idx) => {
        const floatOffset = reduced
          ? 0
          : Math.sin(time * 1.2 + idx * 1.1) * 0.045;
        layer.mesh.position.y = layer.baseY * spread + floatOffset;
        layer.mesh.rotation.y = (idx - 1) * (scrollFactor * 0.28 + pulseBoost * 0.2);
      });

      if (ringMesh) {
        ringMesh.rotation.z = reduced ? 0 : time * 0.25;
        ringMesh.scale.setScalar(1 + pulseBoost * 0.14);
      }

      if (particles && !reduced) {
        particles.rotation.y = time * 0.04;
      }
    },
  });

  if (!stage) return null;

  // Pointer drag to turn the 3D Scope Prism
  canvas.addEventListener("pointerdown", (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    targetYaw += dx * 0.008;
    targetPitch = Math.max(-0.7, Math.min(0.7, targetPitch + dy * 0.008));
  });

  const endDrag = () => {
    dragging = false;
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  window.addEventListener(
    "scroll",
    () => {
      stage.redraw();
    },
    { passive: true }
  );

  return {
    pulse() {
      pulseBoost = 1;
      stage.redraw();
    },
    destroy() {
      stage.stop();
    },
  };
}
