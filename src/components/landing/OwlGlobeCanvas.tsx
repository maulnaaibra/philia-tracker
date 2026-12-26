import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OWL_TRIANGLES } from './owlGeometryData';

function remapOwlColor(verts: readonly number[], originalHex: string): string {
  switch (originalHex.toLowerCase()) {
    case '#14a89a': {
      const avgY = ((verts[1] ?? 0) + (verts[4] ?? 0) + (verts[7] ?? 0)) / 3;
      return avgY >= 0.2 ? '#38bdf8' : '#0284c7';
    }
    case '#0b6e68':
      return '#0f2942';
    case '#f6ecd2': {
      const avgY = ((verts[1] ?? 0) + (verts[4] ?? 0) + (verts[7] ?? 0)) / 3;
      return avgY < 0.05 ? '#64748b' : '#7c93ad';
    }
    case '#ffffff': {
      const avgZ = ((verts[2] ?? 0) + (verts[5] ?? 0) + (verts[8] ?? 0)) / 3;
      return avgZ > 1.1 ? '#b8cadb' : '#8da2b8';
    }
    case '#17222b':
      return '#0b1623';
    case '#f59e2c':
      return '#fbbf24';
    default:
      return originalHex;
  }
}

function createLatLonGlobeGeometry(
  radius = 1.48,
  latAnglesDeg = [-60, -30, 0, 30, 60],
  lonCount = 6,
  segments = 48
): THREE.BufferGeometry {
  const vertices: number[] = [];

  // Latitude rings
  for (const deg of latAnglesDeg) {
    const phi = (deg * Math.PI) / 180;
    const r = radius * Math.cos(phi);
    const y = radius * Math.sin(phi);
    for (let i = 0; i < segments; i += 1) {
      const t0 = (i / segments) * Math.PI * 2;
      const t1 = ((i + 1) / segments) * Math.PI * 2;
      vertices.push(
        r * Math.cos(t0), y, r * Math.sin(t0),
        r * Math.cos(t1), y, r * Math.sin(t1)
      );
    }
  }

  // Full great-circle longitude rings (6 rings => 12 meridians)
  for (let l = 0; l < lonCount; l += 1) {
    const lon = (l / lonCount) * Math.PI;
    const cosL = Math.cos(lon);
    const sinL = Math.sin(lon);
    for (let i = 0; i < segments; i += 1) {
      const t0 = (i / segments) * Math.PI * 2;
      const t1 = ((i + 1) / segments) * Math.PI * 2;
      const r0 = radius * Math.cos(t0);
      const y0 = radius * Math.sin(t0);
      const r1 = radius * Math.cos(t1);
      const y1 = radius * Math.sin(t1);
      vertices.push(
        r0 * cosL, y0, r0 * sinL,
        r1 * cosL, y1, r1 * sinL
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function getDprCap(): number {
  const dpr = window.devicePixelRatio || 1;
  return window.innerWidth >= 1024 ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
}

function StaticWireframeSvg() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 320"
      className="w-56 h-56 sm:w-64 sm:h-64"
    >
      <circle cx="160" cy="160" r="112" fill="none" stroke="#38bdf8" strokeOpacity="0.32" strokeWidth="1.5" />
      <ellipse cx="160" cy="160" rx="112" ry="42" fill="none" stroke="#38bdf8" strokeOpacity="0.26" strokeWidth="1.5" />
      <ellipse cx="160" cy="160" rx="112" ry="78" fill="none" stroke="#38bdf8" strokeOpacity="0.18" strokeWidth="1.2" />
      <ellipse cx="160" cy="160" rx="44" ry="112" fill="none" stroke="#38bdf8" strokeOpacity="0.26" strokeWidth="1.5" />
      <ellipse cx="160" cy="160" rx="82" ry="112" fill="none" stroke="#38bdf8" strokeOpacity="0.18" strokeWidth="1.2" />
      <line x1="48" y1="160" x2="272" y2="160" stroke="#38bdf8" strokeOpacity="0.2" strokeWidth="1.2" />
    </svg>
  );
}

const BASE_CAMERA_Z = 5.65;

export default function OwlGlobeCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(getDprCap());
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.touchAction = 'pan-y';
    canvas.className = 'cursor-grab active:cursor-grabbing select-none';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Model 3D burung hantu Philia Tracker di dalam wireframe globe');

    // Clear any stray element before mounting (StrictMode safety)
    container.innerHTML = '';
    container.appendChild(canvas);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.position.set(0, 0, BASE_CAMERA_Z);
    camera.lookAt(0, 0, 0);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    // Lighting: calm soft ambient + white-light-blue directional + subtle rim light
    const ambient = new THREE.AmbientLight(0xcbd5e1, 0.58);
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x0b1623, 0.5);
    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 0.85);
    keyLight.position.set(-3, 4, 5);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.35);
    rimLight.position.set(3, -1, -4);
    scene.add(ambient, hemi, keyLight, rimLight);

    // Single parent group holding BOTH owl and wireframe globe so they rotate in 3D lockstep
    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    // Low-poly Owl centered at (0, 0, 0)
    const owlGroup = new THREE.Group();
    const grouped = new Map<string, number[]>();
    for (const [verts, colorHex] of OWL_TRIANGLES) {
      const remapped = remapOwlColor(verts, colorHex);
      let bucket = grouped.get(remapped);
      if (!bucket) {
        bucket = [];
        grouped.set(remapped, bucket);
      }
      for (let i = 0; i < verts.length; i += 1) {
        bucket.push(verts[i]);
      }
    }

    for (const [hex, positions] of grouped.entries()) {
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geom.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({
        color: hex,
        flatShading: true,
        roughness: 0.55,
        metalness: 0.08,
      });
      geometries.push(geom);
      materials.push(mat);
      owlGroup.add(new THREE.Mesh(geom, mat));
    }

    owlGroup.scale.setScalar(0.5);
    rootGroup.add(owlGroup);

    // Clean latitude/longitude wireframe globe attached to the same parent group
    const globeGroup = new THREE.Group();
    globeGroup.rotation.z = 0.22;
    globeGroup.rotation.x = 0.14;

    const globeGeom = createLatLonGlobeGeometry(1.34);
    const globeMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.28,
    });
    geometries.push(globeGeom);
    materials.push(globeMat);
    globeGroup.add(new THREE.LineSegments(globeGeom, globeMat));

    rootGroup.add(globeGroup);

    // Reduced motion preference
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let reducedMotion = Boolean(mq?.matches);

    let rafId = 0;
    let isVisible = false;
    let isDisposed = false;
    let lastTime = 0;
    let elapsed = 0;

    // Interactive drag state (synced 3D yaw + pitch on rootGroup, no zoom)
    let isDragging = false;
    let activePointerId: number | null = null;
    let lastX = 0;
    let lastY = 0;
    let userYaw = 0;
    let userPitch = 0;
    let autoYaw = 0;

    const renderOnce = () => {
      if (isDisposed) return;
      renderer.render(scene, camera);
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const tick = (now: number) => {
      if (isDisposed || !isVisible || reducedMotion) {
        rafId = 0;
        return;
      }
      if (!lastTime) lastTime = now;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      if (!isDragging) {
        autoYaw += dt * 0.24;
      }
      rootGroup.rotation.y = userYaw + autoYaw;
      rootGroup.rotation.x = userPitch;
      rootGroup.position.y = Math.sin(elapsed * 1.5) * 0.045;

      renderOnce();
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (isDisposed || !isVisible || reducedMotion || rafId) return;
      lastTime = 0;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleResize = () => {
      if (isDisposed) return;
      const w = Math.max(container.clientWidth, 1);
      const h = Math.max(container.clientHeight, 1);
      renderer.setPixelRatio(getDprCap());
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.position.z = BASE_CAMERA_Z / Math.min(1, camera.aspect);
      camera.updateProjectionMatrix();
      renderOnce();
    };

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
    handleResize();

    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        isVisible = Boolean(entry?.isIntersecting);
        if (isVisible) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(container);

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      isDragging = true;
      activePointerId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging || activePointerId !== e.pointerId) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      userYaw += dx * 0.011;
      if (e.pointerType === 'mouse' || Math.abs(dx) > Math.abs(dy)) {
        userPitch = Math.max(-1.25, Math.min(1.25, userPitch + dy * 0.009));
      }

      rootGroup.rotation.y = userYaw + autoYaw;
      rootGroup.rotation.x = userPitch;
      if (reducedMotion || !rafId) {
        renderOnce();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activePointerId !== e.pointerId) return;
      isDragging = false;
      activePointerId = null;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onMotionChange = () => {
      reducedMotion = Boolean(mq?.matches);
      if (reducedMotion) {
        stopLoop();
        rootGroup.position.y = 0;
        rootGroup.rotation.y = userYaw + autoYaw;
        rootGroup.rotation.x = userPitch;
        renderOnce();
      } else {
        startLoop();
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    mq?.addEventListener?.('change', onMotionChange);

    // Initial frame
    renderOnce();

    return () => {
      isDisposed = true;
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      mq?.removeEventListener?.('change', onMotionChange);

      for (const geom of geometries) geom.dispose();
      for (const mat of materials) mat.dispose();
      renderer.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  if (webglFailed) {
    return <StaticWireframeSvg />;
  }

  return <div ref={containerRef} className="w-full h-full" />;
}
