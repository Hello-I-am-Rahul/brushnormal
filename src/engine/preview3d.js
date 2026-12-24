// Real-time Three.js 3D Preview viewport for testing painted Object Space & Tangent Space
// normal maps and synchronized Base Color maps under movable lighting before exporting to Blender.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { getVaseProfilePoints } from './samples.js';

export class Preview3D {
  constructor(container) {
    this.container = container;
    this.activeMeshName = 'vase';
    this.space = 'object';
    this.renderMode = 'painted'; // 'painted' | 'original' | 'normal' | 'color'
    this.normalStrength = 1.0;
    this.lightAzimuth = 42;
    this.lightElevation = 36;
    this.customModel = null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#15171c');

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    this.camera.position.set(0, 0.75, 4.95);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.6;
    this.controls.maxDistance = 12;
    this.controls.target.set(0, -0.22, 0);

    // Three-point painterly studio lighting
    this.hemi = new THREE.HemisphereLight('#c8d4e6', '#332c28', 0.62);
    this.scene.add(this.hemi);

    this.keyLight = new THREE.DirectionalLight('#fff2dc', 2.4);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#8ab4f8', 0.95);
    this.rimLight.position.set(-4, 2.2, -3.5);
    this.scene.add(this.rimLight);

    // Subtle ground grid / shadow-catching ring
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 64),
      new THREE.MeshStandardMaterial({
        color: '#1b1e25',
        roughness: 0.95,
        metalness: 0.0,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.16;
    this.scene.add(floor);

    this.material = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.68,
      metalness: 0.04,
      normalMapType: THREE.ObjectSpaceNormalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
    });

    this.normalOnlyMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.colorOnlyMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff' });

    this.textures = {
      paintedNormal: null,
      paintedColor: null,
      origNormal: null,
      origColor: null,
    };

    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);

    this.setMesh('vase');
    this.updateLight();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();

    this.rafId = 0;
    this.active = false;
    this._loop = this._loop.bind(this);
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.resize();
    this._loop();
  }

  stop() {
    this.active = false;
    cancelAnimationFrame(this.rafId);
  }

  _loop() {
    if (!this.active) return;
    this.rafId = requestAnimationFrame(this._loop);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  }

  updateLight() {
    const az = (this.lightAzimuth * Math.PI) / 180;
    const el = (this.lightElevation * Math.PI) / 180;
    const r = 5.2;
    this.keyLight.position.set(
      Math.cos(el) * Math.sin(az) * r,
      Math.sin(el) * r,
      Math.cos(el) * Math.cos(az) * r
    );
  }

  setLight(azimuth, elevation) {
    this.lightAzimuth = azimuth;
    this.lightElevation = elevation;
    this.updateLight();
  }

  setNormalStrength(value) {
    this.normalStrength = value;
    this.material.normalScale.set(value, value);
  }

  setSpace(space) {
    this.space = space;
    this.material.normalMapType =
      space === 'tangent' ? THREE.TangentSpaceNormalMap : THREE.ObjectSpaceNormalMap;
    this.material.needsUpdate = true;
  }

  setRenderMode(mode) {
    this.renderMode = mode;
    this.applyMaterial();
  }

  _makeTexture(canvas, isColor) {
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  updateTextures({ origNormalCanvas, origColorCanvas, paintedNormalCanvas, paintedColorCanvas }) {
    Object.values(this.textures).forEach((t) => t && t.dispose());
    this.textures.origNormal = this._makeTexture(origNormalCanvas, false);
    this.textures.origColor = this._makeTexture(origColorCanvas, true);
    this.textures.paintedNormal = this._makeTexture(paintedNormalCanvas, false);
    this.textures.paintedColor = this._makeTexture(paintedColorCanvas, true);
    this.applyMaterial();
  }

  applyMaterial() {
    let targetMat = this.material;
    const useOrig = this.renderMode === 'original';
    const nTex = useOrig ? this.textures.origNormal : this.textures.paintedNormal;
    const cTex = useOrig ? this.textures.origColor : this.textures.paintedColor;

    if (this.renderMode === 'normal') {
      this.normalOnlyMaterial.map = this.textures.paintedNormal || this.textures.origNormal;
      this.normalOnlyMaterial.needsUpdate = true;
      targetMat = this.normalOnlyMaterial;
    } else if (this.renderMode === 'color') {
      this.colorOnlyMaterial.map = this.textures.paintedColor || this.textures.origColor;
      this.colorOnlyMaterial.needsUpdate = true;
      targetMat = this.colorOnlyMaterial;
    } else {
      this.material.normalMap = nTex || null;
      this.material.map = cTex || null;
      this.material.color.set(cTex ? '#ffffff' : '#c8cdd6');
      this.material.normalScale.set(this.normalStrength, this.normalStrength);
      this.material.needsUpdate = true;
    }

    this.modelGroup.traverse((child) => {
      if (child.isMesh) {
        child.material = targetMat;
      }
    });
  }

  _clearGroup() {
    while (this.modelGroup.children.length > 0) {
      const child = this.modelGroup.children[0];
      this.modelGroup.remove(child);
      if (child !== this.customModel && child.geometry) {
        child.geometry.dispose();
      }
    }
  }

  setMesh(name) {
    this.activeMeshName = name;
    this._clearGroup();

    let mesh = null;
    if (name === 'custom' && this.customModel) {
      this.modelGroup.add(this.customModel);
      this.applyMaterial();
      return;
    } else if (name === 'vase') {
      const pts = getVaseProfilePoints(48).map((p) => new THREE.Vector2(p.r, p.y));
      const geo = new THREE.LatheGeometry(pts, 72);
      mesh = new THREE.Mesh(geo, this.material);
      mesh.position.y = -0.05;
      mesh.rotation.y = Math.PI; // place UV seam at the rear
    } else if (name === 'sphere') {
      const geo = new THREE.SphereGeometry(1.05, 72, 56);
      mesh = new THREE.Mesh(geo, this.material);
      mesh.rotation.y = -Math.PI * 0.5;
    } else if (name === 'cube') {
      const geo = new RoundedBoxGeometry(1.65, 1.65, 1.65, 6, 0.22);
      mesh = new THREE.Mesh(geo, this.material);
    } else if (name === 'torus') {
      const geo = new THREE.TorusKnotGeometry(0.72, 0.26, 160, 28);
      mesh = new THREE.Mesh(geo, this.material);
    }

    if (mesh) {
      this.modelGroup.add(mesh);
    }
    this.applyMaterial();
  }

  async loadCustomModel(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    const url = URL.createObjectURL(file);
    try {
      let obj;
      if (ext === 'glb' || ext === 'gltf') {
        const loader = new GLTFLoader();
        const gltf = await loader.loadAsync(url);
        obj = gltf.scene;
      } else if (ext === 'obj') {
        const loader = new OBJLoader();
        obj = await loader.loadAsync(url);
      } else {
        throw new Error('Use a .glb, .gltf, or .obj file.');
      }

      // Normalize scale and center nicely in the studio viewport
      const box = new THREE.Box3().setFromObject(obj);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const scale = 2.0 / maxDim;
      obj.scale.setScalar(scale);
      obj.position.sub(center.multiplyScalar(scale));

      this.customModel = obj;
      this.setMesh('custom');
      return file.name;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  resetCamera() {
    this.camera.position.set(0, 0.75, 4.95);
    this.controls.target.set(0, -0.22, 0);
    this.controls.update();
  }

  dispose() {
    this.stop();
    this.resizeObserver.disconnect();
    Object.values(this.textures).forEach((t) => t && t.dispose());
    this.renderer.dispose();
  }
}
