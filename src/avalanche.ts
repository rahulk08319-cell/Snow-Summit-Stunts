import * as THREE from 'three';
import { MountainTerrain } from './terrain';

interface BillowItem {
  localX: number;
  localY: number;
  localZ: number;
  baseScale: number;
  rollPhase: number;
  rollSpeed: number;
  bobPhase: number;
  bobAmp: number;
}

interface CloudPuff {
  localX: number;
  localY: number;
  localZ: number;
  phase: number;
  speed: number;
  baseSize: number;
}

const BILLOW_COUNT = 38;
const DEBRIS_COUNT = 26;
const CLOUD_COUNT = 140;

/**
 * Dramatic rolling 3D avalanche wall, flanking snow surge tongues,
 * tumbling debris chunks, and billowing powder cloud chasing the rider.
 */
export class AvalancheSystem {
  public readonly group = new THREE.Group();

  private billowMesh: THREE.InstancedMesh;
  private billows: BillowItem[] = [];
  private debrisMesh: THREE.InstancedMesh;
  private debris: BillowItem[] = [];
  private dummy = new THREE.Object3D();

  private cloudPoints: THREE.Points;
  private cloudGeo: THREE.BufferGeometry;
  private cloudPositions: Float32Array;
  private cloudSizes: Float32Array;
  private cloudAlphas: Float32Array;
  private cloudPuffs: CloudPuff[] = [];

  private time = 0;
  private chaseScale = 1.0;

  constructor() {
    // 1. Sculpted low-poly billowing snow boulders forming the towering rolling wave
    const billowGeom = new THREE.IcosahedronGeometry(1.0, 1);
    const posAttr = billowGeom.attributes.position;
    const cols = new Float32Array(posAttr.count * 3);
    const colTop = new THREE.Color(0xf8fdff);
    const colMid = new THREE.Color(0xcce8fa);
    const colDeep = new THREE.Color(0x7fb4dc);
    const tmp = new THREE.Color();

    for (let i = 0; i < posAttr.count; i++) {
      let vx = posAttr.getX(i);
      let vy = posAttr.getY(i);
      let vz = posAttr.getZ(i);
      const disp = 1.0 + 0.18 * Math.sin(vx * 3.1 + vy * 2.4) * Math.cos(vz * 2.9);
      vx *= disp;
      vy *= disp;
      vz *= disp;
      posAttr.setXYZ(i, vx, vy, vz);

      const h = THREE.MathUtils.clamp((vy + 1.0) * 0.5, 0, 1);
      if (h > 0.5) {
        tmp.copy(colMid).lerp(colTop, (h - 0.5) * 2);
      } else {
        tmp.copy(colDeep).lerp(colMid, h * 2);
      }
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    billowGeom.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    billowGeom.computeVertexNormals();

    const billowMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.68,
      metalness: 0.04,
      flatShading: true,
    });

    this.billowMesh = new THREE.InstancedMesh(billowGeom, billowMat, BILLOW_COUNT);
    this.billowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.billowMesh.frustumCulled = false;
    this.billowMesh.castShadow = false;
    this.billowMesh.receiveShadow = true;

    // Arrange billows in a curved towering wave front + flanking snow tongues
    for (let i = 0; i < BILLOW_COUNT; i++) {
      const t = i / (BILLOW_COUNT - 1); // 0..1 across width
      const normX = (t - 0.5) * 2; // -1..1
      const isFlank = Math.abs(normX) > 0.62;
      const tier = i % 3; // 0 = base roll, 1 = mid crest, 2 = towering crown

      const localX = normX * 20.5 + Math.sin(i * 4.7) * 1.1;
      const localY =
        tier === 0
          ? 1.5 + Math.abs(normX) * 0.8
          : tier === 1
            ? 4.4 + (1 - Math.abs(normX)) * 1.8
            : 7.4 + (1 - Math.abs(normX)) * 2.8;

      // Flanking tongues surge slightly further downhill (-Z) so the player sees the wall closing in
      const flankAdvance = isFlank ? -3.4 * ((Math.abs(normX) - 0.62) / 0.38) : 0;
      const tierLag = tier === 0 ? -1.4 : tier === 1 ? 0.2 : 2.1;
      const localZ = tierLag + flankAdvance + Math.cos(i * 3.1) * 1.3;

      const baseScale =
        tier === 0
          ? 2.4 + (i % 4) * 0.32
          : tier === 1
            ? 3.2 + (i % 3) * 0.45
            : 3.7 + (i % 3) * 0.55;

      this.billows.push({
        localX,
        localY,
        localZ,
        baseScale,
        rollPhase: i * 0.91,
        rollSpeed: 1.5 + (i % 5) * 0.28,
        bobPhase: i * 1.37,
        bobAmp: 0.45 + (tier * 0.25),
      });

      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.billowMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.billowMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.billowMesh);

    // 2. Tumbling snow & ice debris chunks at the leading toe of the avalanche
    const debrisGeom = new THREE.DodecahedronGeometry(0.55, 0);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xeaf7ff,
      roughness: 0.45,
      metalness: 0.08,
      flatShading: true,
    });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeom, debrisMat, DEBRIS_COUNT);
    this.debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debrisMesh.frustumCulled = false;

    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const normX = ((i / (DEBRIS_COUNT - 1)) - 0.5) * 2;
      this.debris.push({
        localX: normX * 16.5 + Math.sin(i * 5.3) * 1.2,
        localY: 0.5 + (i % 4) * 0.45,
        localZ: -2.8 - (i % 3) * 1.2,
        baseScale: 0.65 + (i % 5) * 0.22,
        rollPhase: i * 1.7,
        rollSpeed: 3.8 + (i % 4) * 1.1,
        bobPhase: i * 2.1,
        bobAmp: 0.55,
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.debrisMesh);

    // 3. Swirling overhead powder cloud & mist puffs
    this.cloudPositions = new Float32Array(CLOUD_COUNT * 3);
    this.cloudSizes = new Float32Array(CLOUD_COUNT);
    this.cloudAlphas = new Float32Array(CLOUD_COUNT);

    for (let i = 0; i < CLOUD_COUNT; i++) {
      const normX = ((i / (CLOUD_COUNT - 1)) - 0.5) * 2;
      const isFlank = Math.abs(normX) > 0.58;
      this.cloudPuffs.push({
        localX: normX * 22.0 + Math.sin(i * 6.7) * 2.2,
        localY: 2.0 + Math.random() * 10.5,
        localZ: (isFlank ? -4.5 : -1.5) + (Math.random() - 0.3) * 7.5,
        phase: Math.random() * Math.PI * 2,
        speed: 0.7 + Math.random() * 0.9,
        baseSize: 4.5 + Math.random() * 5.5,
      });
      this.cloudAlphas[i] = 0.48;
      this.cloudSizes[i] = 5.0;
    }

    this.cloudGeo = new THREE.BufferGeometry();
    this.cloudGeo.setAttribute('position', new THREE.BufferAttribute(this.cloudPositions, 3));
    this.cloudGeo.setAttribute('aSize', new THREE.BufferAttribute(this.cloudSizes, 1));
    this.cloudGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.cloudAlphas, 1));

    const cloudMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uScale: { value: 360.0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying float vAlpha;
        uniform float uScale;
        void main() {
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.5, -mvPosition.z);
          gl_PointSize = clamp(aSize * (uScale / dist), 4.0, 180.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c) * 4.0;
          if (r2 > 1.0) discard;
          float soft = pow(1.0 - r2, 1.8);
          vec3 col = mix(vec3(0.84, 0.94, 1.0), vec3(0.98, 1.0, 1.0), soft);
          gl_FragColor = vec4(col, soft * vAlpha);
        }
      `,
    });

    this.cloudPoints = new THREE.Points(this.cloudGeo, cloudMat);
    this.cloudPoints.frustumCulled = false;
    this.group.add(this.cloudPoints);

    this.group.visible = false;
  }

  public setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public setChaseMode(active: boolean): void {
    this.chaseScale = active ? 1.38 : 1.0;
  }

  public update(dt: number, avalancheZ: number, avalancheSpeed: number, terrain: MountainTerrain): void {
    if (!this.group.visible) return;
    this.time += dt;

    const cs = this.chaseScale;
    const speedFactor = Math.max(0.5, avalancheSpeed / 24) * (cs > 1.1 ? 1.24 : 1.0);
    const centerX = terrain.getTrackCenterX(avalancheZ);

    // Update rolling snow billows aligned to the mountain slope
    for (let i = 0; i < BILLOW_COUNT; i++) {
      const b = this.billows[i];
      const wx = centerX + b.localX * (0.9 + cs * 0.12);
      const wz = avalancheZ + b.localZ * (cs > 1.1 ? 1.15 : 1.0);
      const groundY = terrain.getBaseSlopeHeight(wx, wz);
      const bob = Math.sin(this.time * b.rollSpeed * 1.3 + b.bobPhase) * b.bobAmp * cs;
      const pulse = 1.0 + 0.08 * Math.sin(this.time * 2.2 + b.rollPhase);

      this.dummy.position.set(wx, groundY + b.localY * cs + bob, wz);
      this.dummy.rotation.set(
        -this.time * b.rollSpeed * speedFactor + b.rollPhase,
        b.rollPhase * 0.5,
        Math.sin(this.time * 1.1 + b.bobPhase) * 0.25
      );
      this.dummy.scale.set(
        b.baseScale * 1.18 * pulse * cs,
        b.baseScale * 0.96 * pulse * cs,
        b.baseScale * 1.08 * pulse * cs
      );
      this.dummy.updateMatrix();
      this.billowMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.billowMesh.instanceMatrix.needsUpdate = true;

    // Update tumbling debris chunks at the leading toe
    for (let i = 0; i < DEBRIS_COUNT; i++) {
      const d = this.debris[i];
      const wx = centerX + d.localX + Math.sin(this.time * 1.8 + d.bobPhase) * 0.8;
      const wz = avalancheZ + d.localZ * (cs > 1.1 ? 1.25 : 1.0);
      const groundY = terrain.getBaseSlopeHeight(wx, wz);
      const bounce = Math.abs(Math.sin(this.time * d.rollSpeed * 0.7 + d.bobPhase)) * d.bobAmp * cs;

      this.dummy.position.set(wx, groundY + d.localY + bounce, wz);
      this.dummy.rotation.set(
        -this.time * d.rollSpeed * speedFactor,
        this.time * 1.6 + d.rollPhase,
        this.time * 1.2
      );
      this.dummy.scale.setScalar(d.baseScale * (0.85 + cs * 0.25));
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;

    // Update billowing overhead powder cloud puffs
    for (let i = 0; i < CLOUD_COUNT; i++) {
      const p = this.cloudPuffs[i];
      const cycle = (this.time * p.speed + p.phase) % (Math.PI * 2);
      const norm = cycle / (Math.PI * 2); // 0..1 billowing lifecycle
      const wx = centerX + p.localX + Math.sin(cycle * 2.0 + p.phase) * 1.8 * cs;
      const wz = avalancheZ + p.localZ - norm * 4.5 * cs;
      const groundY = terrain.getBaseSlopeHeight(wx, wz);
      const wy = groundY + p.localY * cs + Math.sin(norm * Math.PI) * 3.4 * cs;

      const i3 = i * 3;
      this.cloudPositions[i3] = wx;
      this.cloudPositions[i3 + 1] = wy;
      this.cloudPositions[i3 + 2] = wz;

      this.cloudSizes[i] = p.baseSize * (0.75 + norm * 0.75) * cs;
      const fade = Math.sin(norm * Math.PI);
      this.cloudAlphas[i] = fade * (cs > 1.1 ? 0.56 : 0.44);
    }
    (this.cloudGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.cloudGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.cloudGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }
}
