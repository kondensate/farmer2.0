import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const COLORS = {
  wood: [0x80502d, 0x956039, 0x704324, 0x9b6940],
  soil: [0x68442d, 0x775035, 0x62402c, 0x70492e],
  green: [0x748f35, 0x8ca849, 0x617d32],
  wheat: 0xd5a33e,
  carrot: 0xe8752d
};

function material(color, roughness = 1) {
  return new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
}

function mesh(geometry, mat, parent, x = 0, y = 0, z = 0) {
  const item = new THREE.Mesh(geometry, mat);
  item.position.set(x, y, z);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

function stickBetween(parent, start, end, radius, mat, segments = 6) {
  const a = new THREE.Vector3(start[0], start[1], start[2]);
  const b = new THREE.Vector3(end[0], end[1], end[2]);
  const direction = new THREE.Vector3().subVectors(b, a);
  const object = mesh(new THREE.CylinderGeometry(radius, radius, direction.length(), segments), mat, parent);
  object.position.copy(a).add(b).multiplyScalar(0.5);
  object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return object;
}

function seeded(index, salt = 0) {
  const v = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export class WorldScene {
  constructor(container, simulation, onTileSelected = () => {}) {
    this.container = container;
    this.simulation = simulation;
    this.onTileSelected = onTileSelected;
    this.tiles = [];
    this.hitTargets = [];
    this.cropMaterials = {};
    this.clock = new THREE.Clock();
    this.targetDrone = new THREE.Vector3();
    this.selected = { x: 0, y: 0 };
    this._createScene();
    this._createLighting();
    this._createTextures();
    this._createFloor();
    this._createFarm();
    this._createDrone();
    this._createControls();
    this._createSelection();
    this._observeSize();
    this._bindPointer();
    this.syncFromSimulation(true);
    this.animate();
  }

  _createScene() {
    this.scene = new THREE.Scene();
    const biome = this.simulation.getBiomeInfo();
    this.scene.background = new THREE.Color(biome.sky);
    this.scene.fog = new THREE.Fog(biome.sky, 22, 56);
    this.camera = new THREE.OrthographicCamera(-9, 9, 5.2, -5.2, 0.1, 100);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.container.appendChild(this.renderer.domElement);
  }

  _createLighting() {
    const hemi = new THREE.HemisphereLight(0xe3f0e9, 0x71624c, 2.25);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff1d2, 3.3);
    sun.position.set(-7, 13, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -13;
    sun.shadow.camera.right = 13;
    sun.shadow.camera.top = 13;
    sun.shadow.camera.bottom = -13;
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.00015;
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xc4e0ed, 0.8);
    fill.position.set(7, 5, -8);
    this.scene.add(fill);
  }

  _createFloor() {
    const floor = mesh(
      new THREE.PlaneGeometry(160, 160),
      (this.floorMaterial = material(this.simulation.getBiomeInfo().floor, 0.98)),
      this.scene,
      0, -0.48, 0
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
  }

  _clearGroup(group) {
    if (!group) return;
    group.traverse(object => {
      if (object.geometry) object.geometry.dispose();
    });
    this.scene.remove(group);
  }


  _createTextures() {
    const make = (base, kind) => {
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      const image = ctx.createImageData(128, 128);
      for (let y = 0; y < 128; y += 1) {
        for (let x = 0; x < 128; x += 1) {
          const index = (y * 128 + x) * 4;
          const noise = seeded(x + y * 128, kind === 'wood' ? 18 : 42);
          let shade = (noise - 0.5) * (kind === 'wood' ? 28 : 38);
          if (kind === 'wood') {
            shade += Math.sin(y * 0.18 + Math.sin(x * 0.07) * 1.8) * 8;
            if (y % 29 < 2) shade -= 17;
          } else {
            if (noise > 0.94) shade += 22;
            if (noise < 0.07) shade -= 20;
          }
          image.data[index] = Math.max(0, Math.min(255, base[0] + shade));
          image.data[index + 1] = Math.max(0, Math.min(255, base[1] + shade));
          image.data[index + 2] = Math.max(0, Math.min(255, base[2] + shade));
          image.data[index + 3] = 255;
        }
      }
      ctx.putImageData(image, 0, 0);
      if (kind === 'wood') {
        ctx.strokeStyle = 'rgba(42,25,14,.22)';
        ctx.lineWidth = 1;
        for (let y = 14; y < 128; y += 31) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(35, y - 3, 80, y + 3, 128, y);
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < 95; i += 1) {
          const x = seeded(i, 2) * 128;
          const y = seeded(i, 4) * 128;
          ctx.fillStyle = i % 3 ? 'rgba(30,21,14,.13)' : 'rgba(192,139,83,.17)';
          ctx.fillRect(x, y, 1 + seeded(i, 6) * 2, 1 + seeded(i, 7) * 2);
        }
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.anisotropy = 4;
      return texture;
    };
    this.woodTexture = make([126, 83, 48], 'wood');
    this.soilTexture = make([104, 68, 43], 'soil');
  }

  _createFarm() {
    if (this.farmGroup) this._clearGroup(this.farmGroup);
    const biome = this.simulation.getBiomeInfo();
    this.scene.background.setHex(biome.sky);
    this.scene.fog.color.setHex(biome.sky);
    if (this.floorMaterial) this.floorMaterial.color.setHex(biome.floor);
    this.farmGroup = new THREE.Group();
    this.scene.add(this.farmGroup);
    this.tiles = [];
    this.hitTargets = [];
    const size = this.simulation.size;
    const span = 1.08;
    this.tileSpan = span;
    const width = size * span;
    const center = (size - 1) * span / 2;

    const foundationMaterial = new THREE.MeshStandardMaterial({ color: biome.foundation, map: this.woodTexture, roughness: 0.98, flatShading: true });
    const foundation = mesh(new THREE.BoxGeometry(width + 0.5, 0.42, width + 0.5), foundationMaterial, this.farmGroup, 0, -0.18, 0);
    foundation.castShadow = true;
    const underLip = mesh(new THREE.BoxGeometry(width + 0.66, 0.12, width + 0.66), material(0x3e3025), this.farmGroup, 0, -0.39, 0);
    underLip.castShadow = false;

    const sideWood = material(biome.wood[0]);
    const edge = width / 2 + 0.22;
    for (let i = 0; i < size * 2; i += 1) {
      const offset = -width / 2 + i * 0.52;
      mesh(new THREE.BoxGeometry(0.48, 0.05, 0.025), sideWood, this.farmGroup, offset, -0.02, -edge);
      mesh(new THREE.BoxGeometry(0.48, 0.05, 0.025), sideWood, this.farmGroup, offset, -0.02, edge);
      mesh(new THREE.BoxGeometry(0.025, 0.05, 0.48), sideWood, this.farmGroup, -edge, -0.02, offset);
      mesh(new THREE.BoxGeometry(0.025, 0.05, 0.48), sideWood, this.farmGroup, edge, -0.02, offset);
    }

    for (let y = 0; y < size; y += 1) {
      const row = [];
      for (let x = 0; x < size; x += 1) {
        const group = new THREE.Group();
        group.position.set((x - (size - 1) / 2) * span, 0, (y - (size - 1) / 2) * span);
        this.farmGroup.add(group);
        const woodMat = new THREE.MeshStandardMaterial({ color: biome.wood[Math.floor(seeded(x + y * size, 1) * biome.wood.length)], map: this.woodTexture, roughness: 0.98, flatShading: true });
        const soilMat = new THREE.MeshStandardMaterial({ color: biome.soil[Math.floor(seeded(x + y * size, 2) * biome.soil.length)], map: this.soilTexture, roughness: 1, flatShading: true });
        mesh(new THREE.BoxGeometry(1.045, 0.14, 1.045), woodMat, group, 0, 0.035, 0);
        const soil = mesh(new THREE.BoxGeometry(0.87, 0.055, 0.87), soilMat, group, 0, 0.135, 0);
        soil.userData.tile = { x, y };
        this.hitTargets.push(soil);
        const railMat = material(COLORS.wood[(x + y) % COLORS.wood.length]);
        mesh(new THREE.BoxGeometry(1.0, 0.075, 0.055), railMat, group, 0, 0.14, -0.48);
        mesh(new THREE.BoxGeometry(1.0, 0.075, 0.055), railMat, group, 0, 0.14, 0.48);
        mesh(new THREE.BoxGeometry(0.055, 0.075, 0.91), railMat, group, -0.48, 0.14, 0);
        mesh(new THREE.BoxGeometry(0.055, 0.075, 0.91), railMat, group, 0.48, 0.14, 0);
        if ((x + y) % 4 === 0) {
          const nailMat = material(0x3f3930, 0.75);
          mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 5), nailMat, group, -0.44, 0.181, -0.44);
          mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 5), nailMat, group, 0.44, 0.181, 0.44);
        }
        row.push({ group, soil, crop: null, cropKey: '' });
      }
      this.tiles.push(row);
    }

    const rockMat = material(biome.rocks);
    for (let i = 0; i < size * 3; i += 1) {
      const angle = (i / (size * 3)) * Math.PI * 2;
      const r = width / 2 + 0.37 + seeded(i, 7) * 0.16;
      const rock = mesh(new THREE.DodecahedronGeometry(0.07 + seeded(i, 3) * 0.07, 0), rockMat, this.farmGroup,
        Math.cos(angle) * r, -0.26, Math.sin(angle) * r);
      rock.scale.set(1.2, 0.7 + seeded(i, 4) * 0.4, 0.8);
    }
    this.farmCenter = new THREE.Vector3(0, 0, 0);
  }

  _cropModel(type, growth, x, y) {
    const root = new THREE.Group();
    root.position.set(0, 0.18, 0);
    const greenA = material(0x708d39);
    const greenB = material(0x8caa4a);
    const greenDark = material(0x526f32);
    const orange = material(0xe6782e);
    const gold = material(0xd7a441);
    const brown = material(0x75502e);
    const pale = material(0xc6a45e);
    const red = material(0xd94e42);
    const yellow = material(0xe4c34d);
    const purple = material(0x9d5a91);
    const leafLight = material(0xa6c66b);

    if (type === 'wheat') {
      for (let i = 0; i < 6; i += 1) {
        const px = (seeded(i + x * 11, y) - 0.5) * 0.48;
        const pz = (seeded(i + y * 17, x + 1) - 0.5) * 0.48;
        const height = 0.48 + seeded(i, x + y) * 0.34;
        stickBetween(root, [px, 0, pz], [px + (seeded(i, 6) - 0.5) * 0.12, height, pz], 0.014, greenA, 4);
        const ear = mesh(new THREE.ConeGeometry(0.045, 0.2, 5), gold, root, px, height + 0.08, pz);
        ear.rotation.z = (seeded(i, 3) - 0.5) * 0.25;
        for (let k = 0; k < 2; k += 1) {
          const leaf = mesh(new THREE.ConeGeometry(0.035, 0.17, 4), greenB, root, px + (k ? 0.04 : -0.04), height * 0.46, pz + (k ? -0.04 : 0.04));
          leaf.rotation.z = k ? -0.75 : 0.75;
          leaf.rotation.x = k ? 0.55 : -0.55;
        }
      }
    } else if (type === 'carrot') {
      const rootVeg = mesh(new THREE.ConeGeometry(0.13, 0.48, 6), orange, root, 0, 0.23, 0);
      rootVeg.rotation.z = Math.PI;
      rootVeg.scale.set(0.9, 1, 0.9);
      for (let i = 0; i < 5; i += 1) {
        const angle = i * Math.PI * 2 / 5;
        const leaf = mesh(new THREE.ConeGeometry(0.042, 0.36, 4), i % 2 ? greenA : greenB, root,
          Math.cos(angle) * 0.08, 0.43 + seeded(i, x) * 0.06, Math.sin(angle) * 0.08);
        leaf.rotation.z = Math.cos(angle) * 0.48;
        leaf.rotation.x = Math.sin(angle) * 0.48;
      }
    } else if (type === 'pumpkin') {
      const fruit = mesh(new THREE.IcosahedronGeometry(0.31, 1), orange, root, 0, 0.28, 0);
      fruit.scale.set(1, 0.75, 1);
      const ribMat = material(0xc96328);
      for (let i = 0; i < 6; i += 1) {
        const rib = mesh(new THREE.SphereGeometry(0.09, 5, 4), ribMat, root,
          Math.cos(i * Math.PI / 3) * 0.18, 0.28, Math.sin(i * Math.PI / 3) * 0.18);
        rib.scale.set(0.55, 1.2, 0.55);
      }
      stickBetween(root, [0, 0.49, 0], [0.02, 0.61, 0.01], 0.035, greenDark, 5);
      const leaf = mesh(new THREE.ConeGeometry(0.08, 0.13, 4), greenA, root, 0.1, 0.5, 0.03);
      leaf.rotation.z = 0.7;
    } else if (type === 'tree') {
      stickBetween(root, [0, 0, 0], [0, 0.58, 0], 0.09, brown, 5);
      const crowns = [[0, 0.62, 0, 0.35], [-0.16, 0.78, 0.04, 0.28], [0.17, 0.82, -0.06, 0.29], [0, 1.0, 0, 0.28]];
      for (let i = 0; i < crowns.length; i += 1) {
        const c = crowns[i];
        const crown = mesh(new THREE.IcosahedronGeometry(c[3], 0), i % 2 ? greenB : greenA, root, c[0], c[1], c[2]);
        crown.rotation.set(seeded(i, x), seeded(i, y), seeded(i, x + y));
      }
    } else if (type === 'tomato') {
      stickBetween(root, [-0.12, 0, 0], [-0.12, 0.62, 0], 0.035, greenDark, 5);
      stickBetween(root, [0.12, 0, 0.02], [0.12, 0.66, 0.02], 0.035, greenDark, 5);
      for (let i = 0; i < 5; i += 1) {
        const angle = i * Math.PI * 2 / 5;
        const fruit = mesh(new THREE.SphereGeometry(0.115, 7, 5), red, root, Math.cos(angle) * 0.18, 0.3 + (i % 2) * 0.19, Math.sin(angle) * 0.16);
        fruit.scale.set(1, 0.92, 1);
      }
      for (let i = 0; i < 4; i += 1) {
        const leaf = mesh(new THREE.ConeGeometry(0.07, 0.2, 4), leafLight, root, (i - 1.5) * 0.12, 0.48 + (i % 2) * 0.1, 0.17);
        leaf.rotation.z = (i - 1.5) * 0.38;
      }
    } else if (type === 'corn') {
      for (let i = 0; i < 3; i += 1) {
        const px = (i - 1) * 0.2;
        stickBetween(root, [px, 0, 0], [px + 0.02, 0.86 + (i % 2) * 0.12, 0], 0.035, greenDark, 5);
        for (let side = -1; side <= 1; side += 2) {
          const leaf = mesh(new THREE.ConeGeometry(0.045, 0.56, 4), greenB, root, px + side * 0.12, 0.38 + i * 0.07, 0);
          leaf.rotation.z = side * 0.78;
        }
        const cob = mesh(new THREE.CapsuleGeometry(0.085, 0.24, 3, 5), yellow, root, px + 0.1, 0.48, 0.06);
        cob.rotation.z = -0.75;
      }
    } else if (type === 'sunflower') {
      stickBetween(root, [0, 0, 0], [0, 0.82, 0], 0.04, greenDark, 5);
      for (let i = 0; i < 4; i += 1) {
        const leaf = mesh(new THREE.ConeGeometry(0.07, 0.3, 4), greenB, root, (i % 2 ? 1 : -1) * 0.17, 0.3 + i * 0.12, 0);
        leaf.rotation.z = i % 2 ? -0.9 : 0.9;
      }
      const center = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.055, 9), brown, root, 0, 0.88, 0);
      center.rotation.x = Math.PI / 2;
      for (let i = 0; i < 10; i += 1) {
        const angle = i * Math.PI * 2 / 10;
        const petal = mesh(new THREE.ConeGeometry(0.045, 0.21, 5), yellow, root, Math.cos(angle) * 0.14, 0.88, Math.sin(angle) * 0.14);
        petal.rotation.z = Math.cos(angle) * 0.8;
        petal.rotation.x = Math.sin(angle) * 0.8;
      }
    } else if (type === 'cabbage') {
      const head = mesh(new THREE.IcosahedronGeometry(0.31, 1), leafLight, root, 0, 0.37, 0);
      head.scale.set(1, 0.82, 1);
      for (let i = 0; i < 7; i += 1) {
        const angle = i * Math.PI * 2 / 7;
        const leaf = mesh(new THREE.SphereGeometry(0.19, 6, 4), i % 2 ? greenB : leafLight, root,
          Math.cos(angle) * 0.2, 0.23 + (i % 3) * 0.05, Math.sin(angle) * 0.2);
        leaf.scale.set(1, 0.58, 0.8);
      }
    } else if (type === 'beet') {
      const rootVeg = mesh(new THREE.SphereGeometry(0.22, 7, 5), purple, root, 0, 0.22, 0);
      rootVeg.scale.set(0.9, 1.15, 0.9);
      const tip = mesh(new THREE.ConeGeometry(0.12, 0.24, 6), purple, root, 0, 0.02, 0);
      tip.rotation.z = Math.PI;
      for (let i = 0; i < 6; i += 1) {
        const angle = i * Math.PI * 2 / 6;
        const leaf = mesh(new THREE.ConeGeometry(0.045, 0.42, 4), i % 2 ? greenA : leafLight, root,
          Math.cos(angle) * 0.09, 0.52, Math.sin(angle) * 0.09);
        leaf.rotation.z = Math.cos(angle) * 0.55;
        leaf.rotation.x = Math.sin(angle) * 0.55;
      }
    } else if (type === 'potato') {
      for (let i = 0; i < 4; i += 1) {
        const potato = mesh(new THREE.DodecahedronGeometry(0.14, 0), pale, root,
          (seeded(i, x) - 0.5) * 0.38, 0.12 + seeded(i, y) * 0.1, (seeded(i, y + 2) - 0.5) * 0.38);
        potato.scale.set(1.3, 0.8, 0.9);
      }
      for (let i = 0; i < 3; i += 1) {
        const leaf = mesh(new THREE.ConeGeometry(0.045, 0.32, 4), greenA, root,
          (i - 1) * 0.09, 0.38, (1 - i) * 0.06);
        leaf.rotation.z = (i - 1) * 0.45;
      }
    } else {
      for (let i = 0; i < 7; i += 1) {
        const blade = mesh(new THREE.ConeGeometry(0.035, 0.24 + seeded(i, x) * 0.2, 4), i % 2 ? greenA : greenB, root,
          (seeded(i, y) - 0.5) * 0.34, 0.16, (seeded(i, x + 1) - 0.5) * 0.34);
        blade.rotation.z = (seeded(i, 3) - 0.5) * 0.7;
        blade.rotation.x = (seeded(i, 4) - 0.5) * 0.7;
      }
    }
    const stage = Math.max(0.2, Math.min(1, 0.48 + growth * 0.52));
    root.scale.setScalar(stage);
    root.userData.fullScale = stage;
    return root;
  }

  syncFromSimulation(force = false) {
    for (let y = 0; y < this.simulation.size; y += 1) {
      for (let x = 0; x < this.simulation.size; x += 1) {
        const tile = this.tiles[y] && this.tiles[y][x];
        if (!tile) continue;
        const cell = this.simulation.grid[y][x];
        const key = cell.crop ? cell.crop.type + ':' + Math.floor(cell.crop.growth * 14) : 'empty';
        if (!force && tile.cropKey === key) continue;
        if (tile.crop) {
          tile.group.remove(tile.crop);
          tile.crop.traverse(object => {
            if (object.geometry) object.geometry.dispose();
            if (object.material) {
              const materials = Array.isArray(object.material) ? object.material : [object.material];
              for (const entry of materials) entry.dispose();
            }
          });
          tile.crop = null;
        }
        if (cell.crop) {
          tile.crop = this._cropModel(cell.crop.type, cell.crop.growth, x, y);
          tile.group.add(tile.crop);
        }
        tile.cropKey = key;
      }
    }
    this._syncDroneFleet(force);
    this.setSelection(this.selected.x, this.selected.y);
  }

  _syncDroneFleet(force = false) {
    if (!this.droneModels) this.droneModels = new Map();
    const drones = this.simulation.drones || [{ id: 'drone-1', robot: this.simulation.robot }];
    const activeIds = new Set(drones.map(drone => drone.id));

    drones.forEach((drone, index) => {
      let model = this.droneModels.get(drone.id);
      if (!model && this.droneGroup && this.droneShadow) {
        const group = this.droneGroup.clone(true);
        group.scale.setScalar(drone.id === 'drone-1' ? 1 : 0.82);
        const rotors = [];
        group.traverse(object => {
          if (object.name === 'droneRotor') rotors.push(object);
        });
        this.scene.add(group);
        const shadow = this.droneShadow.clone();
        shadow.material = this.droneShadow.material.clone();
        this.scene.add(shadow);
        model = { group, rotors, shadow, target: new THREE.Vector3() };
        this.droneModels.set(drone.id, model);
      }
      if (!model) return;

      const x = (drone.robot.x - (this.simulation.size - 1) / 2) * this.tileSpan;
      const z = (drone.robot.y - (this.simulation.size - 1) / 2) * this.tileSpan;
      model.target.set(x, 0, z);
      if (force) {
        model.group.position.set(x, 0, z);
        model.shadow.position.set(x, 0.006, z);
      }
      model.group.visible = true;
      model.shadow.visible = true;
      model.group.userData.droneId = drone.id;
      model.group.userData.droneIndex = index;
    });

    for (const [id, model] of this.droneModels) {
      if (!activeIds.has(id)) {
        model.group.visible = false;
        model.shadow.visible = false;
      }
    }
  }

  _createDrone() {
    this.droneGroup = new THREE.Group();
    this.scene.add(this.droneGroup);
    const yellow = material(0xe1aa43, 0.7);
    const yellowLight = material(0xf6c868, 0.58);
    const green = material(0x657d39, 0.72);
    const dark = material(0x333b35, 0.7);
    const black = material(0x232925, 0.6);
    const glass = new THREE.MeshStandardMaterial({ color: 0x5c8791, metalness: 0.48, roughness: 0.24 });
    mesh(new THREE.BoxGeometry(0.39, 0.18, 0.31), yellow, this.droneGroup, 0, 0.72, 0);
    const top = mesh(new THREE.BoxGeometry(0.24, 0.07, 0.2), green, this.droneGroup, 0, 0.835, 0);
    top.rotation.y = Math.PI / 4;
    mesh(new THREE.SphereGeometry(0.1, 7, 5), yellowLight, this.droneGroup, 0, 0.76, 0.17);
    mesh(new THREE.SphereGeometry(0.055, 7, 5), glass, this.droneGroup, 0, 0.72, 0.19);
    const arms = [[-0.58, 0.28, -0.48], [0.58, 0.28, -0.48], [-0.58, 0.28, 0.48], [0.58, 0.28, 0.48]];
    this.rotors = [];
    for (const point of arms) {
      stickBetween(this.droneGroup, [0, 0.75, 0], [point[0], point[1] + 0.54, point[2]], 0.035, dark, 6);
      const rotor = new THREE.Group();
      rotor.name = 'droneRotor';
      rotor.position.set(point[0], point[1] + 0.54, point[2]);
      this.droneGroup.add(rotor);
      mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.045, 8), yellow, rotor, 0, 0, 0);
      const bladeA = mesh(new THREE.BoxGeometry(0.48, 0.022, 0.065), black, rotor, 0, 0.035, 0);
      bladeA.rotation.y = 0.16;
      const bladeB = mesh(new THREE.BoxGeometry(0.48, 0.022, 0.065), black, rotor, 0, 0.04, 0);
      bladeB.rotation.y = Math.PI / 2 + 0.16;
      this.rotors.push(rotor);
    }
    const antenna = stickBetween(this.droneGroup, [0, 0.86, -0.02], [0.02, 1.08, -0.02], 0.018, dark, 5);
    mesh(new THREE.SphereGeometry(0.035, 6, 5), yellowLight, this.droneGroup, 0.02, 1.09, -0.02);
    this.droneShadow = mesh(new THREE.CircleGeometry(0.52, 18), new THREE.MeshBasicMaterial({ color: 0x37423e, transparent: true, opacity: 0.18, depthWrite: false }), this.scene, 0, 0.005, 0);
    this.droneShadow.rotation.x = -Math.PI / 2;
    this.droneShadow.castShadow = false;
    this.droneGroup.traverse(object => { if (object.isMesh) object.castShadow = true; });
    this.droneModels = new Map([['drone-1', {
      group: this.droneGroup,
      rotors: this.rotors,
      shadow: this.droneShadow,
      target: new THREE.Vector3()
    }]]);
  }

  setDronePosition(x, y, instant = false, droneId = this.simulation.activeDroneId) {
    this._syncDroneFleet(false);
    const model = this.droneModels && this.droneModels.get(droneId);
    if (!model) return;
    const px = (x - (this.simulation.size - 1) / 2) * this.tileSpan;
    const pz = (y - (this.simulation.size - 1) / 2) * this.tileSpan;
    model.target.set(px, 0, pz);
    if (instant) {
      model.group.position.set(px, 0, pz);
      model.shadow.position.set(px, 0.006, pz);
    }
  }

  _createSelection() {
    const geometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 0.25, 1.01));
    const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xd8d16f, transparent: true, opacity: 0.9 }));
    lines.position.y = 0.19;
    this.selection = lines;
    this.farmGroup.add(lines);
  }

  _createControls() {
    this.aspect = Math.max(0.4, this.container.clientWidth / Math.max(1, this.container.clientHeight));
    this._fitCamera();
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    const shift = this.aspect > 1.25 ? new THREE.Vector3(1.3, 0, -0.8) : new THREE.Vector3(0, 0, 0);
    this.controls.target.copy(shift);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minPolarAngle = 0.45;
    this.controls.maxPolarAngle = 1.22;
    this.controls.minZoom = 0.58;
    this.controls.maxZoom = 2.1;
    this.camera.position.set(10 + shift.x, 13, 15 + shift.z);
    this.controls.update();
  }

  _fitCamera() {
    const size = this.simulation.size;
    const height = Math.max(size * 1.12, (size / Math.max(this.aspect, 0.4)) * 0.66);
    this.camera.left = -height * this.aspect / 2;
    this.camera.right = height * this.aspect / 2;
    this.camera.top = height / 2;
    this.camera.bottom = -height / 2;
    this.camera.updateProjectionMatrix();
  }

  _observeSize() {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.aspect = width / height;
    this._fitCamera();
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  }

  _bindPointer() {
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let down = null;
    this.renderer.domElement.addEventListener('pointerdown', event => { down = { x: event.clientX, y: event.clientY }; });
    this.renderer.domElement.addEventListener('pointerup', event => {
      if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) { down = null; return; }
      down = null;
      const rect = this.renderer.domElement.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, this.camera);
      const hits = raycaster.intersectObjects(this.hitTargets, false);
      if (!hits.length) return;
      const tile = hits[0].object.userData.tile;
      if (!tile) return;
      this.setSelection(tile.x, tile.y);
      this.onTileSelected(tile.x, tile.y, this.simulation.grid[tile.y][tile.x]);
    });
  }

  setSelection(x, y) {
    this.selected = { x, y };
    if (!this.selection || !this.farmGroup) return;
    this.selection.position.x = (x - (this.simulation.size - 1) / 2) * this.tileSpan;
    this.selection.position.z = (y - (this.simulation.size - 1) / 2) * this.tileSpan;
  }

  setDronePosition(x, y, instant = false) {
    const px = (x - (this.simulation.size - 1) / 2) * this.tileSpan;
    const pz = (y - (this.simulation.size - 1) / 2) * this.tileSpan;
    this.targetDrone.set(px, 0, pz);
    if (instant && this.droneGroup) {
      this.droneGroup.position.set(px, 0, pz);
      this.droneShadow.position.set(px, 0.006, pz);
    }
  }

  zoom(amount) {
    this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom + amount, this.controls.minZoom, this.controls.maxZoom);
    this.camera.updateProjectionMatrix();
  }

  home() {
    const shift = this.aspect > 1.25 ? new THREE.Vector3(1.3, 0, -0.8) : new THREE.Vector3(0, 0, 0);
    this.controls.target.copy(shift);
    this.camera.position.set(10 + shift.x, 13, 15 + shift.z);
    this.camera.zoom = 1;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  rebuild() {
    const oldTarget = this.controls ? this.controls.target.clone() : new THREE.Vector3();
    if (this.selection) this.farmGroup.remove(this.selection);
    this._createFarm();
    this._createSelection();
    this.controls.target.copy(oldTarget);
    this._fitCamera();
    this.syncFromSimulation(true);
  }

  animate() {
    this.frame = requestAnimationFrame(() => this.animate());
    const delta = Math.min(this.clock.getDelta(), 0.05);
    if (this.controls) this.controls.update();
    if (this.droneModels) {
      const now = performance.now();
      for (const drone of this.simulation.drones || []) {
        const model = this.droneModels.get(drone.id);
        if (!model || !model.group.visible) continue;
        model.group.position.x = THREE.MathUtils.damp(model.group.position.x, model.target.x, 8, delta);
        model.group.position.z = THREE.MathUtils.damp(model.group.position.z, model.target.z, 8, delta);
        model.group.position.y = 0.04 + Math.sin(now * 0.0025 + model.group.userData.droneIndex * 1.7) * 0.045;
        const yaw = drone.robot.direction === 'East' ? -0.12 : drone.robot.direction === 'West' ? 0.12 : 0;
        model.group.rotation.y = model.group.rotation.y * 0.92 + yaw * 0.08;
        for (let i = 0; i < model.rotors.length; i += 1) {
          model.rotors[i].rotation.y += delta * (i % 2 ? -46 : 46);
        }
        model.shadow.position.x = model.group.position.x;
        model.shadow.position.z = model.group.position.z;
      }
    }
    const windTime = performance.now() * 0.001;
    for (let y = 0; y < this.tiles.length; y += 1) {
      for (let x = 0; x < this.tiles[y].length; x += 1) {
        const crop = this.tiles[y][x].crop;
        if (crop) crop.rotation.z = Math.sin(windTime * 0.8 + x * 0.63 + y * 0.37) * 0.012;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    if (this.controls) this.controls.dispose();
    this.renderer.dispose();
  }
}
