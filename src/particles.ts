import * as THREE from 'three';

interface ChunkParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  gravity: number;
  drag: number;
  color: THREE.Color;
}

interface DustParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  startSize: number;
  endSize: number;
  maxAlpha: number;
  phase: number;
  buoyancy: number;
  color: THREE.Color;
}

interface TrackStamp {
  active: boolean;
  age: number;
  life: number;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  width: number;
  length: number;
}

const MAX_CHUNKS = 540;
const MAX_DUST = 440;
const MAX_GLOW = 260;
const MAX_SNOWFLAKES = 960;
const MAX_TRACKS = 110;
const MAX_WIND_STREAKS = 42;
const MAX_WIND_SWIRLS = 28;

interface WindStreak {
  offset: THREE.Vector3;
  speed: number;
  length: number;
  phase: number;
}

interface WindSwirl {
  offset: THREE.Vector3;
  phase: number;
  orbitSpeed: number;
  driftX: number;
  driftZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  tilt: number;
}

export interface SnowWeatherParams {
  activeRatio: number;
  opacity: number;
  flakeScale: number;
  fallSpeed: number;
  windX: number;
  windZ: number;
  turbulence: number;
  colorHex: number;
}

export class SnowParticleSystem {
  public readonly mesh = new THREE.Group();

  private chunkMesh: THREE.InstancedMesh;
  private chunks: ChunkParticle[] = [];
  private chunkCursor = 0;
  private dummy = new THREE.Object3D();

  private dustPoints: THREE.Points;
  private dustParticles: DustParticle[] = [];
  private dustCursor = 0;
  private dustPositions: Float32Array;
  private dustSizes: Float32Array;
  private dustAlphas: Float32Array;
  private dustColors: Float32Array;
  private dustPhases: Float32Array;
  private dustGeo: THREE.BufferGeometry;

  // Additive-blended luminous glow particles (night board trail, flare sparks, neon gate bursts)
  private glowPoints: THREE.Points;
  private glowParticles: DustParticle[] = [];
  private glowCursor = 0;
  private glowPositions: Float32Array;
  private glowSizes: Float32Array;
  private glowAlphas: Float32Array;
  private glowColors: Float32Array;
  private glowGeo: THREE.BufferGeometry;

  // Ambient falling 3D snowflakes around the player
  private snowPoints: THREE.Points;
  private snowGeo: THREE.BufferGeometry;
  private snowPositions: Float32Array;
  private snowPhases: Float32Array;
  private snowSizes: Float32Array;
  private snowUniforms: {
    uScale: { value: number };
    uOpacity: { value: number };
    uFlakeScale: { value: number };
    uColor: { value: THREE.Color };
    uTime: { value: number };
  };
  private snowTime = 0;
  private activeSnowCount = 340;
  private snowWindX = 0.45;
  private snowWindZ = 0.2;
  private snowFallSpeed = 1.0;
  private snowTurbulence = 1.0;

  // Persistent/fading carve tracks stamped on the snow surface
  private trackMesh: THREE.InstancedMesh;
  private tracks: TrackStamp[] = [];
  private trackCursor = 0;
  private lastTrackPos = new THREE.Vector3(0, 0, 9999);
  private trackUp = new THREE.Vector3(0, 1, 0);
  private trackTmpColor = new THREE.Color();

  // 3D high-speed wind & slipstream streaks around the rider
  private windStreakMesh: THREE.InstancedMesh;
  private windStreakMat: THREE.MeshBasicMaterial;
  private windStreaks: WindStreak[] = [];
  private windColorTmp = new THREE.Color();

  // 3D swirling alpine wind ribbons & spindrift eddies sweeping across the slope
  private windSwirlMesh: THREE.InstancedMesh;
  private windSwirlMat: THREE.ShaderMaterial;
  private windSwirlUniforms: {
    uTime: { value: number };
    uOpacity: { value: number };
    uColor: { value: THREE.Color };
  };
  private windSwirls: WindSwirl[] = [];

  constructor() {
    // 1. Crisp snow clumps, ice crystals & metallic rail sparks
    const geom = new THREE.OctahedronGeometry(0.105, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.15,
      flatShading: true,
    });
    this.chunkMesh = new THREE.InstancedMesh(geom, mat, MAX_CHUNKS);
    this.chunkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chunkMesh.frustumCulled = false;

    for (let i = 0; i < MAX_CHUNKS; i++) {
      this.chunks.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.5,
        size: 1,
        gravity: 13.5,
        drag: 0.985,
        color: new THREE.Color(0xffffff),
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.chunkMesh.setMatrixAt(i, this.dummy.matrix);
      this.chunkMesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    if (this.chunkMesh.instanceColor) this.chunkMesh.instanceColor.needsUpdate = true;
    this.mesh.add(this.chunkMesh);

    // 2. Thick, billowing snow powder smoke & mist clouds (billboarded volumetric points shader)
    this.dustPositions = new Float32Array(MAX_DUST * 3);
    this.dustSizes = new Float32Array(MAX_DUST);
    this.dustAlphas = new Float32Array(MAX_DUST);
    this.dustColors = new Float32Array(MAX_DUST * 3);
    this.dustPhases = new Float32Array(MAX_DUST);

    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    this.dustGeo.setAttribute('aSize', new THREE.BufferAttribute(this.dustSizes, 1));
    this.dustGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.dustAlphas, 1));
    this.dustGeo.setAttribute('aColor', new THREE.BufferAttribute(this.dustColors, 3));
    this.dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(this.dustPhases, 1));

    const dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uScale: { value: 305.0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 aColor;
        attribute float aPhase;
        varying float vAlpha;
        varying vec3 vColor;
        varying float vPhase;
        uniform float uScale;
        void main() {
          vAlpha = aAlpha;
          vColor = aColor;
          vPhase = aPhase;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = clamp(aSize * (uScale / dist), 0.0, 142.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;
        varying float vPhase;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 p = (gl_PointCoord - vec2(0.5)) * 2.0;
          float cs = cos(vPhase);
          float sn = sin(vPhase);
          vec2 rp = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);
          // Multi-lobe billowing powder puff silhouette
          float d0 = length(rp);
          float d1 = length(rp - vec2(0.24, 0.16)) * 1.18;
          float d2 = length(rp - vec2(-0.22, -0.14)) * 1.22;
          float d3 = length(rp - vec2(-0.14, 0.24)) * 1.25;
          float d = min(min(d0, d1), min(d2, d3));
          if (d > 1.0) discard;
          float core = pow(1.0 - d * d, 1.25);
          // Crisp alpine sunlit crest & cool glacier-blue shadow belly for high readability over bright snow
          float sunLit = clamp(0.52 - p.y * 0.52, 0.0, 1.0);
          vec3 shadowTint = vColor * vec3(0.72, 0.84, 0.97);
          vec3 col = mix(shadowTint, vec3(1.0), sunLit);
          gl_FragColor = vec4(col, clamp(core * vAlpha * 1.15, 0.0, 0.92));
        }
      `,
    });

    this.dustPoints = new THREE.Points(this.dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;

    for (let i = 0; i < MAX_DUST; i++) {
      this.dustParticles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.6,
        startSize: 0.4,
        endSize: 1.4,
        maxAlpha: 0.55,
        phase: Math.random() * Math.PI * 2,
        buoyancy: 0.0,
        color: new THREE.Color(0xf4fbff),
      });
      this.dustAlphas[i] = 0;
      this.dustSizes[i] = 0;
      this.dustPhases[i] = this.dustParticles[i].phase;
    }
    this.mesh.add(this.dustPoints);

    // 2b. Additive luminous glow particles (night board trail, flare embers, neon gate bursts)
    this.glowPositions = new Float32Array(MAX_GLOW * 3);
    this.glowSizes = new Float32Array(MAX_GLOW);
    this.glowAlphas = new Float32Array(MAX_GLOW);
    this.glowColors = new Float32Array(MAX_GLOW * 3);

    this.glowGeo = new THREE.BufferGeometry();
    this.glowGeo.setAttribute('position', new THREE.BufferAttribute(this.glowPositions, 3));
    this.glowGeo.setAttribute('aSize', new THREE.BufferAttribute(this.glowSizes, 1));
    this.glowGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.glowAlphas, 1));
    this.glowGeo.setAttribute('aColor', new THREE.BufferAttribute(this.glowColors, 3));

    const glowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uScale: { value: 280.0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute vec3 aColor;
        varying float vAlpha;
        varying vec3 vColor;
        uniform float uScale;
        void main() {
          vAlpha = aAlpha;
          vColor = aColor;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          gl_PointSize = clamp(aSize * (uScale / dist), 0.0, 92.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying vec3 vColor;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c) * 4.0;
          if (r2 > 1.0) discard;
          float core = exp(-r2 * 3.8);
          float halo = pow(1.0 - r2, 1.9) * 0.65;
          vec3 col = mix(vColor, vec3(1.0), core * 0.55);
          gl_FragColor = vec4(col, (core + halo) * vAlpha);
        }
      `,
    });

    this.glowPoints = new THREE.Points(this.glowGeo, glowMat);
    this.glowPoints.frustumCulled = false;

    for (let i = 0; i < MAX_GLOW; i++) {
      this.glowParticles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 0.5,
        startSize: 0.35,
        endSize: 0.9,
        maxAlpha: 0.85,
        phase: 0,
        buoyancy: 0,
        color: new THREE.Color(0x38e8ff),
      });
      this.glowAlphas[i] = 0;
      this.glowSizes[i] = 0;
    }
    this.mesh.add(this.glowPoints);

    // 3. Ambient falling alpine snowflakes swirling in 3D space around the rider
    this.snowPositions = new Float32Array(MAX_SNOWFLAKES * 3);
    this.snowPhases = new Float32Array(MAX_SNOWFLAKES);
    this.snowSizes = new Float32Array(MAX_SNOWFLAKES);
    for (let i = 0; i < MAX_SNOWFLAKES; i++) {
      this.snowPositions[i * 3] = (Math.random() - 0.5) * 36;
      this.snowPositions[i * 3 + 1] = Math.random() * 18;
      this.snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
      this.snowPhases[i] = Math.random() * Math.PI * 2;
      this.snowSizes[i] = 0.2 + Math.random() * 0.36;
    }
    this.snowGeo = new THREE.BufferGeometry();
    this.snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPositions, 3));
    this.snowGeo.setAttribute('aSize', new THREE.BufferAttribute(this.snowSizes, 1));
    this.snowGeo.setDrawRange(0, this.activeSnowCount);

    this.snowUniforms = {
      uScale: { value: 235.0 },
      uOpacity: { value: 0.62 },
      uFlakeScale: { value: 1.05 },
      uColor: { value: new THREE.Color(0xf4fcff) },
      uTime: { value: 0.0 },
    };

    const snowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.snowUniforms,
      vertexShader: `
        attribute float aSize;
        uniform float uScale;
        uniform float uFlakeScale;
        uniform float uTime;
        varying float vDepthFade;
        varying float vSparkle;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.5, -mvPosition.z);
          vDepthFade = smoothstep(44.0, 7.5, dist) * smoothstep(1.3, 3.8, dist);
          vSparkle = 0.78 + 0.22 * sin(uTime * 4.5 + position.x * 1.7 + position.z * 1.3);
          gl_PointSize = clamp(aSize * uFlakeScale * (uScale / dist), 1.8, 20.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying float vDepthFade;
        varying float vSparkle;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c) * 4.0;
          if (r2 > 1.0) discard;
          float ang = atan(c.y, c.x);
          float star = 0.84 + 0.16 * cos(ang * 6.0);
          float flake = pow(max(0.0, 1.0 - r2 / star), 1.32);
          vec3 col = mix(uColor, vec3(1.0), flake * 0.45);
          gl_FragColor = vec4(col, flake * uOpacity * vDepthFade * vSparkle);
        }
      `,
    });

    this.snowPoints = new THREE.Points(this.snowGeo, snowMat);
    this.snowPoints.frustumCulled = false;
    this.mesh.add(this.snowPoints);

    // 4. Persistent / fading snow carve tracks
    const trackGeom = new THREE.PlaneGeometry(0.46, 1.35);
    trackGeom.rotateX(-Math.PI / 2);
    const trackMat = new THREE.MeshBasicMaterial({
      color: 0x9ec5e6,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.trackMesh = new THREE.InstancedMesh(trackGeom, trackMat, MAX_TRACKS);
    this.trackMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trackMesh.frustumCulled = false;
    for (let i = 0; i < MAX_TRACKS; i++) {
      this.tracks.push({
        active: false,
        age: 0,
        life: 3.6,
        pos: new THREE.Vector3(),
        quat: new THREE.Quaternion(),
        width: 1,
        length: 1,
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.trackMesh.setMatrixAt(i, this.dummy.matrix);
      this.trackMesh.setColorAt(i, new THREE.Color(0x9ec5e6));
    }
    this.trackMesh.instanceMatrix.needsUpdate = true;
    if (this.trackMesh.instanceColor) this.trackMesh.instanceColor.needsUpdate = true;
    this.mesh.add(this.trackMesh);

    // 5. 3D high-speed wind & slipstream streaks around the rider
    const windGeom = new THREE.BoxGeometry(0.022, 0.022, 1.0);
    this.windStreakMat = new THREE.MeshBasicMaterial({
      color: 0xe6f8ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.windStreakMesh = new THREE.InstancedMesh(windGeom, this.windStreakMat, MAX_WIND_STREAKS);
    this.windStreakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.windStreakMesh.frustumCulled = false;

    for (let i = 0; i < MAX_WIND_STREAKS; i++) {
      const ang = (i / MAX_WIND_STREAKS) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const rad = 2.6 + Math.random() * 6.8;
      this.windStreaks.push({
        offset: new THREE.Vector3(
          Math.cos(ang) * rad,
          0.5 + Math.random() * 5.2,
          -20 + Math.random() * 26
        ),
        speed: 38 + Math.random() * 26,
        length: 1.8 + Math.random() * 2.4,
        phase: Math.random() * Math.PI * 2,
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.windStreakMesh.setMatrixAt(i, this.dummy.matrix);
      this.windStreakMesh.setColorAt(i, new THREE.Color(0xe6f8ff));
    }
    this.windStreakMesh.instanceMatrix.needsUpdate = true;
    if (this.windStreakMesh.instanceColor) this.windStreakMesh.instanceColor.needsUpdate = true;
    this.mesh.add(this.windStreakMesh);

    // 6. 3D Swirling Alpine Wind Ribbons & Spindrift Eddies across the slope
    const swirlGeom = this.createWindSwirlGeometry();
    this.windSwirlUniforms = {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.24 },
      uColor: { value: new THREE.Color(0xdcf5ff) },
    };
    this.windSwirlMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: this.windSwirlUniforms,
      vertexShader: `
        varying vec2 vUv;
        uniform float uTime;
        void main() {
          vUv = uv;
          vec3 p = position;
          // Gentle ribbon wave undulation along the swirl arc
          p.y += sin(uv.x * 6.2831 - uTime * 3.8) * 0.14;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColor;
        void main() {
          float along = sin(vUv.x * 3.14159);
          float across = 1.0 - abs(vUv.y - 0.5) * 2.0;
          float wisp = 0.62 + 0.38 * sin(vUv.x * 12.0 - uTime * 7.5);
          float alpha = pow(max(0.0, along), 1.35) * pow(max(0.0, across), 1.65) * wisp * uOpacity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    this.windSwirlMesh = new THREE.InstancedMesh(swirlGeom, this.windSwirlMat, MAX_WIND_SWIRLS);
    this.windSwirlMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.windSwirlMesh.frustumCulled = false;

    for (let i = 0; i < MAX_WIND_SWIRLS; i++) {
      this.windSwirls.push({
        offset: new THREE.Vector3(
          (Math.random() - 0.5) * 26,
          0.35 + Math.random() * 4.4,
          -34 + Math.random() * 38
        ),
        phase: Math.random() * Math.PI * 2,
        orbitSpeed: 0.95 + Math.random() * 1.15,
        driftX: 2.2 + Math.random() * 3.6,
        driftZ: 3.5 + Math.random() * 6.5,
        scaleX: 1.8 + Math.random() * 2.2,
        scaleY: 0.55 + Math.random() * 0.55,
        scaleZ: 1.5 + Math.random() * 2.1,
        tilt: (Math.random() - 0.5) * 0.55,
      });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.windSwirlMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.windSwirlMesh.instanceMatrix.needsUpdate = true;
    this.mesh.add(this.windSwirlMesh);
  }

  private createWindSwirlGeometry(): THREE.BufferGeometry {
    const segs = 18;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const ang = (t - 0.5) * Math.PI * 1.45;
      const cx = Math.sin(ang) * 1.15 + (t - 0.5) * 1.25;
      const cy = Math.sin(t * Math.PI * 2.0) * 0.24;
      const cz = Math.cos(ang) * 0.72 - 0.35;
      const halfH = (0.14 + 0.22 * Math.sin(t * Math.PI)) * 0.5;

      const vi = i * 2;
      positions[vi * 3] = cx;
      positions[vi * 3 + 1] = cy - halfH;
      positions[vi * 3 + 2] = cz;

      positions[(vi + 1) * 3] = cx;
      positions[(vi + 1) * 3 + 1] = cy + halfH;
      positions[(vi + 1) * 3 + 2] = cz;

      uvs[vi * 2] = t;
      uvs[vi * 2 + 1] = 0;
      uvs[(vi + 1) * 2] = t;
      uvs[(vi + 1) * 2 + 1] = 1;

      if (i < segs) {
        const a = vi;
        const b = vi + 1;
        const c = vi + 2;
        const d = vi + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    return geom;
  }

  public setSnowfallIntensity(intensity: number): void {
    this.snowUniforms.uOpacity.value = Math.max(0.2, Math.min(0.95, intensity * 0.65));
  }

  public setWeatherParams(params: SnowWeatherParams): void {
    this.activeSnowCount = Math.max(80, Math.min(MAX_SNOWFLAKES, Math.round(MAX_SNOWFLAKES * params.activeRatio)));
    this.snowGeo.setDrawRange(0, this.activeSnowCount);
    this.snowUniforms.uOpacity.value = Math.max(0.2, Math.min(0.98, params.opacity));
    this.snowUniforms.uFlakeScale.value = Math.max(0.7, Math.min(2.2, params.flakeScale));
    this.snowUniforms.uColor.value.setHex(params.colorHex);
    this.snowWindX = params.windX;
    this.snowWindZ = params.windZ;
    this.snowFallSpeed = params.fallSpeed;
    this.snowTurbulence = params.turbulence;
  }

  public resetTracks(): void {
    this.lastTrackPos.set(0, 0, 9999);
    for (let i = 0; i < MAX_TRACKS; i++) {
      this.tracks[i].active = false;
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.trackMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.trackMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Stamps a smooth snow carve track ribbon segment aligned to the terrain normal.
   */
  public stampCarveTrack(
    x: number,
    y: number,
    z: number,
    normal: THREE.Vector3,
    carveAngle: number,
    onIce = false,
    isNight = false
  ): void {
    const distSq =
      (x - this.lastTrackPos.x) * (x - this.lastTrackPos.x) +
      (z - this.lastTrackPos.z) * (z - this.lastTrackPos.z);
    if (distSq < 0.72) return;

    const dx = this.lastTrackPos.z > 9000 ? 0 : x - this.lastTrackPos.x;
    const dz = this.lastTrackPos.z > 9000 ? -1 : z - this.lastTrackPos.z;
    const yaw = Math.atan2(dx, dz);

    this.lastTrackPos.set(x, y, z);

    const tr = this.tracks[this.trackCursor];
    this.trackCursor = (this.trackCursor + 1) % MAX_TRACKS;
    tr.active = true;
    tr.age = 0;
    tr.life = onIce ? 2.4 : 4.2;
    tr.pos.set(x, y + 0.045, z);

    // Align track plane to surface normal + heading yaw
    const qNormal = new THREE.Quaternion().setFromUnitVectors(this.trackUp, normal);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(this.trackUp, yaw);
    tr.quat.copy(qNormal).multiply(qYaw);

    const absCarve = Math.min(1, Math.abs(carveAngle) / 0.45);
    tr.width = 0.82 + absCarve * 0.55;
    tr.length = 1.05;

    this.trackTmpColor.setHex(isNight ? 0x45d6ff : onIce ? 0xd8f8ff : 0x8bb8de);
    this.trackMesh.setColorAt(this.trackCursor === 0 ? MAX_TRACKS - 1 : this.trackCursor - 1, this.trackTmpColor);
    if (this.trackMesh.instanceColor) this.trackMesh.instanceColor.needsUpdate = true;
  }

  private spawnGlow(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    startSize: number,
    endSize: number,
    maxAlpha: number,
    hexColor: number
  ): void {
    const p = this.glowParticles[this.glowCursor];
    this.glowCursor = (this.glowCursor + 1) % MAX_GLOW;
    p.active = true;
    p.pos.set(x, y, z);
    p.vel.set(vx, vy, vz);
    p.age = 0;
    p.life = life;
    p.startSize = startSize;
    p.endSize = endSize;
    p.maxAlpha = maxAlpha;
    p.color.setHex(hexColor);
  }

  /**
   * Luminous neon cyan & ice-violet trail particles behind the board during Night Runs.
   */
  public emitNightTrail(x: number, y: number, z: number, carveAngle: number, airborne: boolean): void {
    const palette = airborne ? [0x38e8ff, 0xa78bfa, 0xf472b6] : [0x22d3ee, 0x67e8f9, 0x818cf8];
    const count = airborne ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const col = palette[(i + Math.floor(Math.random() * palette.length)) % palette.length];
      const edgeOff = (i === 0 ? -0.24 : 0.24) + carveAngle * 0.25;
      this.spawnGlow(
        x + edgeOff + (Math.random() - 0.5) * 0.16,
        y + (airborne ? 0.12 : 0.14) + Math.random() * 0.1,
        z + 0.55 + Math.random() * 0.35,
        (Math.random() - 0.5) * 0.9 - carveAngle * 1.1,
        (airborne ? 0.2 : 0.55) + Math.random() * 0.5,
        2.4 + Math.random() * 2.2,
        airborne ? 0.55 + Math.random() * 0.24 : 0.44 + Math.random() * 0.22,
        airborne ? 0.52 : 0.42,
        airborne ? 1.15 : 0.95,
        airborne ? 0.88 : 0.72,
        col
      );
    }
  }

  /**
   * Warm fiery embers & glowing smoke sparks trailing from the rider's handheld flare stick.
   */
  public emitFlareSparks(x: number, y: number, z: number, speedRatio: number): void {
    const palette = [0xff5b2e, 0xff9f2e, 0xffd24d, 0xff3b5c];
    for (let i = 0; i < 3; i++) {
      const col = palette[(i + Math.floor(Math.random() * 2)) % palette.length];
      this.spawnGlow(
        x + (Math.random() - 0.5) * 0.18,
        y + (Math.random() - 0.5) * 0.18,
        z + (Math.random() - 0.5) * 0.18,
        (Math.random() - 0.5) * 2.1,
        0.9 + Math.random() * 1.7,
        2.6 + Math.random() * 3.4 * speedRatio,
        0.34 + Math.random() * 0.24,
        0.36 + Math.random() * 0.18,
        0.82 + Math.random() * 0.35,
        0.92,
        col
      );
    }
    if (Math.random() < 0.55) {
      this.spawnChunk(
        x,
        y,
        z,
        (Math.random() - 0.5) * 2.4,
        1.2 + Math.random() * 1.8,
        2.8 + Math.random() * 2.5,
        0.26 + Math.random() * 0.18,
        0.36 + Math.random() * 0.24,
        Math.random() < 0.5 ? 0xffbe2e : 0xff5b2e,
        7.5,
        0.95
      );
    }
  }

  /**
   * Dramatic neon spark & glow ring burst when launching through an illuminated jump gate.
   */
  public emitNeonGateBurst(x: number, y: number, z: number, colorHex: number): void {
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const spd = 2.6 + Math.random() * 4.4;
      this.spawnGlow(
        x + Math.cos(ang) * 0.45,
        y + 0.5 + Math.sin(ang) * 0.35,
        z,
        Math.cos(ang) * spd,
        1.8 + Math.sin(ang) * spd * 0.65 + Math.random() * 1.6,
        (Math.random() - 0.5) * 2.5,
        0.52 + Math.random() * 0.28,
        0.52,
        1.45,
        0.95,
        i % 3 === 0 ? 0xffffff : colorHex
      );
    }
  }

  private spawnChunk(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    hexColor: number,
    gravity = 13.5,
    drag = 0.985
  ): void {
    const p = this.chunks[this.chunkCursor];
    this.chunkCursor = (this.chunkCursor + 1) % MAX_CHUNKS;
    p.active = true;
    p.pos.set(x, y, z);
    p.vel.set(vx, vy, vz);
    p.age = 0;
    p.life = life;
    p.size = size;
    p.gravity = gravity;
    p.drag = drag;
    p.color.setHex(hexColor);
  }

  private spawnDust(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    startSize: number,
    endSize: number,
    maxAlpha: number,
    hexColor = 0xf5fbff,
    buoyancy = 0.0
  ): void {
    const p = this.dustParticles[this.dustCursor];
    this.dustCursor = (this.dustCursor + 1) % MAX_DUST;
    p.active = true;
    p.pos.set(x, y, z);
    p.vel.set(vx, vy, vz);
    p.age = 0;
    p.life = life;
    p.startSize = startSize;
    p.endSize = endSize;
    p.maxAlpha = maxAlpha;
    p.phase = Math.random() * Math.PI * 2;
    p.buoyancy = buoyancy;
    p.color.setHex(hexColor);
  }

  public emitEdgeCarveSpray(
    x: number,
    y: number,
    z: number,
    carveAngle: number,
    speedRatio: number,
    onIce = false
  ): void {
    const absCarve = Math.min(1, Math.abs(carveAngle) / 0.45);
    const hardCarve = Math.max(0, (absCarve - 0.25) / 0.75);
    const carveSign = carveAngle === 0 ? (Math.random() < 0.5 ? 1 : -1) : Math.sign(carveAngle);
    const throwDir = carveSign;
    const speedBoost = 0.78 + speedRatio * 0.68;

    const edgeOffsetX = throwDir * 0.24;
    const emitters = [
      { ex: x + edgeOffsetX, ez: z + 0.08 },
      { ex: x + edgeOffsetX * 0.9, ez: z + 0.45 },
      { ex: x + edgeOffsetX * 0.75, ez: z + 0.82 },
    ];

    // 1. Crisp directional snow spray chunks flung from the biting steel edge
    const chunkCount = Math.max(2, Math.round((2.5 + absCarve * 5.5) * speedBoost));
    for (let i = 0; i < chunkCount; i++) {
      const em = emitters[i % emitters.length];
      const lateralSpd = throwDir * (1.6 + absCarve * 5.6 + Math.random() * 2.4) * speedBoost;
      const upSpd = (1.35 + absCarve * 3.4 + Math.random() * 1.8) * speedBoost;
      const backSpd = (2.6 + Math.random() * 3.4) * speedBoost;
      const col = onIce
        ? Math.random() < 0.65 ? 0x8ef3ff : 0xffffff
        : Math.random() < 0.28 ? 0xdcf4ff : 0xffffff;
      this.spawnChunk(
        em.ex + (Math.random() - 0.5) * 0.26,
        y + 0.08 + Math.random() * 0.12,
        em.ez + (Math.random() - 0.5) * 0.28,
        lateralSpd,
        upSpd,
        backSpd,
        0.36 + Math.random() * 0.3,
        (0.55 + absCarve * 0.72 + Math.random() * 0.48) * (0.85 + speedRatio * 0.25),
        col,
        12.0
      );
    }

    // 2. Thick, billowing snow powder smoke plumes from the board's edge & tail wake
    const plumeCount = hardCarve > 0.35 ? 6 : absCarve > 0.22 ? 4 : 2;
    for (let i = 0; i < plumeCount; i++) {
      const em = emitters[i % emitters.length];
      const isWakeBillow = i >= plumeCount - 2;
      const lateralSpd = throwDir * (1.1 + absCarve * 4.4 + Math.random() * 1.6) * speedBoost * (isWakeBillow ? 0.65 : 1.0);
      const upSpd = (0.95 + absCarve * 2.3 + hardCarve * 1.1 + Math.random() * 1.05) * speedBoost;
      const backSpd = (1.9 + Math.random() * 2.2) * speedBoost;
      const startSz = (0.62 + absCarve * 0.58 + hardCarve * 0.32) * (isWakeBillow ? 1.15 : 0.95);
      const endSz = (2.15 + absCarve * 2.1 + hardCarve * 1.25) * (0.85 + speedRatio * 0.25);
      const alpha = Math.min(0.78, 0.38 + absCarve * 0.28 + hardCarve * 0.16);
      const smokeCol = onIce
        ? 0xc8f6ff
        : i % 2 === 0 ? 0xf7fcff : 0xe5f3ff;
      this.spawnDust(
        em.ex + (Math.random() - 0.5) * 0.36,
        y + 0.16 + Math.random() * 0.14,
        em.ez + (Math.random() - 0.5) * 0.32,
        lateralSpd,
        upSpd,
        backSpd,
        0.64 + absCarve * 0.38 + Math.random() * 0.28,
        startSz,
        endSz,
        alpha,
        smokeCol,
        1.15 + hardCarve * 0.9
      );
    }

    // Sunlit ice-crystal glint mist when carving hard at high speed
    if (absCarve > 0.36 && Math.random() < 0.55) {
      this.spawnGlow(
        x + edgeOffsetX,
        y + 0.24,
        z + 0.45,
        throwDir * (2.6 + Math.random() * 2.4),
        1.5 + Math.random() * 1.4,
        2.6 + Math.random() * 1.8,
        0.3 + Math.random() * 0.2,
        0.28,
        0.72,
        0.56,
        onIce ? 0x67f2ff : 0xe0f8ff
      );
    }
  }

  /**
   * Crisp fan of powder snow & sunlit ice spray thrown off the kicker lip on Big Air takeoff.
   */
  public emitTakeoffBurst(x: number, y: number, z: number, power = 1.0): void {
    const p = Math.max(0.7, Math.min(1.6, power));
    for (let i = 0; i < 14; i++) {
      const spread = (Math.random() - 0.5) * 2.6;
      this.spawnChunk(
        x + spread * 0.35,
        y + 0.12,
        z + 0.35 + Math.random() * 0.45,
        spread * (1.8 + Math.random() * 1.6) * p,
        (2.1 + Math.random() * 2.8) * p,
        (2.4 + Math.random() * 3.0) * p,
        0.38 + Math.random() * 0.28,
        (0.6 + Math.random() * 0.55) * p,
        i % 3 === 0 ? 0xcff6ff : 0xffffff,
        11.8
      );
    }
    for (let i = 0; i < 9; i++) {
      const side = (i - 4) * 0.38;
      this.spawnDust(
        x + side,
        y + 0.18,
        z + 0.4,
        side * 1.65 * p,
        (1.25 + Math.random() * 1.5) * p,
        (1.8 + Math.random() * 1.6) * p,
        0.56 + Math.random() * 0.28,
        0.65 * p,
        2.25 * p,
        0.54,
        0xf4fbff,
        1.0
      );
    }
  }

  /**
   * Dense, dramatic snow powder smoke cloud and radial snow burst when landing jumps,
   * scaling smoothly with impact velocity / strength.
   */
  public emitLandingImpact(
    x: number,
    y: number,
    z: number,
    impactStrength: number,
    accentHex?: number
  ): void {
    const s = Math.max(0.45, Math.min(2.2, impactStrength));
    const heavy = Math.max(0, (s - 0.85) / 1.35);
    const chunkCount = Math.round(18 + s * 22);
    const outerSmokeCount = Math.round(14 + s * 14);
    const corePlumeCount = Math.round(6 + heavy * 10);

    // 1. Crisp 360-degree radial snow chunk & crystal burst
    for (let i = 0; i < chunkCount; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const ang = (i / chunkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const radial = (2.1 + Math.random() * 4.4) * s;
      const vx = Math.cos(ang) * radial + side * (0.9 * s);
      const vy = (2.0 + Math.random() * 4.4) * s;
      const vz = Math.sin(ang) * radial + 1.1;
      const useAccent = accentHex !== undefined && i % 4 === 0;
      this.spawnChunk(
        x + Math.cos(ang) * (0.22 + Math.random() * 0.32),
        y + 0.12,
        z + Math.sin(ang) * (0.38 + Math.random() * 0.55),
        vx,
        vy,
        vz,
        0.46 + Math.random() * 0.4,
        (0.68 + Math.random() * 0.96) * Math.min(1.5, s),
        useAccent ? accentHex : Math.random() < 0.25 ? 0xdcf4ff : 0xffffff,
        13.0
      );
    }

    // 2. Expanding radial powder smoke shockwave ring
    for (let i = 0; i < outerSmokeCount; i++) {
      const ang = (i / outerSmokeCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const radial = (2.2 + Math.random() * 3.8) * s;
      this.spawnDust(
        x + Math.cos(ang) * (0.42 + heavy * 0.25),
        y + 0.2,
        z + Math.sin(ang) * (0.62 + heavy * 0.25),
        Math.cos(ang) * radial,
        (0.95 + Math.random() * 1.9 + heavy * 0.8) * s,
        Math.sin(ang) * radial + 0.85,
        0.72 + heavy * 0.38 + Math.random() * 0.34,
        (0.85 + heavy * 0.4) * s,
        (2.85 + heavy * 1.45) * s,
        Math.min(0.86, 0.52 + s * 0.24),
        i % 2 === 0 ? 0xf8fdff : 0xe4f2ff,
        1.15 + heavy * 0.75
      );
    }

    // 3. Dense, billowing central powder smoke cloud rising from heavy impacts
    for (let i = 0; i < corePlumeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.random() * (0.55 + heavy * 0.6);
      this.spawnDust(
        x + Math.cos(ang) * rad,
        y + 0.22 + Math.random() * 0.25,
        z + Math.sin(ang) * rad,
        Math.cos(ang) * (0.8 + Math.random() * 1.6) * s,
        (1.6 + Math.random() * 2.4) * s,
        Math.sin(ang) * (0.8 + Math.random() * 1.6) * s + 0.9,
        0.85 + heavy * 0.45 + Math.random() * 0.35,
        (1.05 + heavy * 0.5) * s,
        (3.4 + heavy * 1.8) * s,
        Math.min(0.9, 0.56 + heavy * 0.28),
        0xffffff,
        1.65 + heavy * 0.85
      );
    }

    // Crisp luminous stomp shockwave glints on Clean / Perfect trick landings
    if (accentHex !== undefined) {
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const spd = (2.8 + Math.random() * 2.6) * s;
        this.spawnGlow(
          x + Math.cos(ang) * 0.35,
          y + 0.22,
          z + Math.sin(ang) * 0.4,
          Math.cos(ang) * spd,
          1.3 + Math.random() * 1.8,
          Math.sin(ang) * spd + 0.6,
          0.38 + Math.random() * 0.24,
          0.44,
          1.15,
          0.84,
          accentHex
        );
      }
    }
  }

  /**
   * Bright metallic sparks + glistening cyan ice-crystal bursts trailing from under the board during rail grinds.
   */
  public emitRailSparks(x: number, y: number, z: number, speedRatio: number): void {
    const count = 3 + (Math.random() < 0.5 ? 1 : 0);
    const sparkPalette = [0xffe066, 0xff9f2e, 0x67f2ff, 0xffffff, 0xffc43d];
    for (let i = 0; i < count; i++) {
      const side = (Math.random() - 0.5) * 2;
      const isIceCrystal = i === 2;
      this.spawnChunk(
        x + (Math.random() - 0.5) * 0.22,
        y + 0.04,
        z + (Math.random() - 0.5) * 0.35,
        side * (1.9 + Math.random() * 3.0),
        1.5 + Math.random() * 2.8,
        3.2 + Math.random() * 3.8 * speedRatio,
        0.24 + Math.random() * 0.2,
        isIceCrystal ? 0.55 + Math.random() * 0.35 : 0.42 + Math.random() * 0.32,
        sparkPalette[i % sparkPalette.length],
        isIceCrystal ? 11.5 : 15.0,
        0.96
      );
    }

    if (Math.random() < 0.6) {
      this.spawnDust(
        x + (Math.random() - 0.5) * 0.2,
        y + 0.08,
        z + 0.25,
        (Math.random() - 0.5) * 1.4,
        0.6 + Math.random() * 0.8,
        2.0 + Math.random() * 1.5,
        0.32 + Math.random() * 0.16,
        0.35,
        1.05,
        0.34,
        Math.random() < 0.4 ? 0xd8faff : 0xfff2d6
      );
    }
  }

  public emitRailLockIn(x: number, y: number, z: number): void {
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.4 + Math.random() * 3.6;
      const col = i % 3 === 0 ? 0x67f2ff : i % 2 === 0 ? 0xffd24d : 0xff8a2b;
      this.spawnChunk(
        x,
        y + 0.06,
        z,
        Math.cos(ang) * spd,
        1.8 + Math.random() * 3.2,
        Math.sin(ang) * spd + 1.5,
        0.3 + Math.random() * 0.22,
        0.5 + Math.random() * 0.48,
        col,
        14.5,
        0.96
      );
    }
  }

  public emitBurst(x: number, y: number, z: number, count: number, colorHex = 0xffffff, power = 5.5): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * power;
      this.spawnChunk(
        x + (Math.random() - 0.5) * 0.6,
        y + 0.25,
        z + (Math.random() - 0.5) * 0.6,
        Math.cos(ang) * spd,
        1.8 + Math.random() * power * 0.75,
        Math.sin(ang) * spd,
        0.45 + Math.random() * 0.35,
        0.9 + Math.random() * 1.1,
        colorHex
      );
    }
  }

  public emitTrickSpark(x: number, y: number, z: number, colorHex = 0x38e8ff): void {
    this.spawnChunk(
      x + (Math.random() - 0.5) * 0.7,
      y + 0.2 + (Math.random() - 0.5) * 0.5,
      z + (Math.random() - 0.5) * 0.7,
      (Math.random() - 0.5) * 2.2,
      (Math.random() - 0.5) * 2.2,
      (Math.random() - 0.5) * 2.2,
      0.32 + Math.random() * 0.2,
      0.65 + Math.random() * 0.5,
      colorHex,
      6.0
    );
  }

  /**
   * High-energy flame-orange and electric-cyan ice crystal trail during Nitro Boost.
   */
  public emitNitroTrail(x: number, y: number, z: number, speedRatio: number): void {
    const palette = [0xff6b22, 0xffca3a, 0x22d3ee, 0x9ef7ff, 0xffffff];
    for (let i = 0; i < 4; i++) {
      const col = palette[i % palette.length];
      const side = (Math.random() - 0.5) * 0.75;
      this.spawnChunk(
        x + side,
        y + 0.15 + Math.random() * 0.32,
        z + 0.45 + Math.random() * 0.4,
        side * 2.4,
        0.5 + Math.random() * 1.4,
        4.2 + Math.random() * 4.0 * speedRatio,
        0.26 + Math.random() * 0.18,
        0.58 + Math.random() * 0.48,
        col,
        5.5,
        0.95
      );
    }

    this.spawnDust(
      x + (Math.random() - 0.5) * 0.4,
      y + 0.22,
      z + 0.55,
      (Math.random() - 0.5) * 1.6,
      0.45 + Math.random() * 0.7,
      3.0 + Math.random() * 2.2,
      0.35 + Math.random() * 0.16,
      0.55,
      1.65,
      0.46,
      Math.random() < 0.5 ? 0xffb347 : 0x7ceeff
    );
  }

  /**
   * Swirling helicopter rotor downwash snow ring during Avalanche Rescue air-lift.
   */
  public emitRotorWash(x: number, y: number, z: number): void {
    for (let i = 0; i < 6; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 1.6 + Math.random() * 2.8;
      this.spawnDust(
        x + Math.cos(ang) * rad,
        y + 0.2 + Math.random() * 1.4,
        z + Math.sin(ang) * rad,
        Math.cos(ang) * (5.2 + Math.random() * 2.6),
        1.1 + Math.random() * 1.6,
        Math.sin(ang) * (5.2 + Math.random() * 2.6),
        0.48 + Math.random() * 0.24,
        0.75,
        2.35,
        0.5,
        0xeaf8ff
      );
    }
    for (let i = 0; i < 4; i++) {
      const ang = Math.random() * Math.PI * 2;
      this.spawnChunk(
        x + Math.cos(ang) * 1.2,
        y + 0.5 + Math.random() * 1.5,
        z + Math.sin(ang) * 1.2,
        Math.cos(ang) * 4.5,
        1.4 + Math.random() * 2.2,
        Math.sin(ang) * 4.5,
        0.36 + Math.random() * 0.22,
        0.65 + Math.random() * 0.45,
        i % 2 === 0 ? 0x9ef7ff : 0xffffff,
        8.5,
        0.96
      );
    }
  }

  public update(
    dt: number,
    anchor?: THREE.Vector3,
    speedIntensity = 0,
    nitroActive = false,
    swirlBoost = 0
  ): void {
    let colorDirty = false;
    for (let i = 0; i < MAX_CHUNKS; i++) {
      const p = this.chunks[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.chunkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.vel.y -= p.gravity * dt;
      p.vel.multiplyScalar(p.drag);
      p.pos.addScaledVector(p.vel, dt);

      const t = 1 - p.age / p.life;
      this.dummy.position.copy(p.pos);
      this.dummy.rotation.set(p.age * 5, p.age * 3.5, 0);
      this.dummy.scale.setScalar(p.size * t);
      this.dummy.updateMatrix();
      this.chunkMesh.setMatrixAt(i, this.dummy.matrix);
      this.chunkMesh.setColorAt(i, p.color);
      colorDirty = true;
    }
    this.chunkMesh.instanceMatrix.needsUpdate = true;
    if (colorDirty && this.chunkMesh.instanceColor) {
      this.chunkMesh.instanceColor.needsUpdate = true;
    }

    // Update thick billowing snow powder smoke clouds
    let dustDirty = false;
    for (let i = 0; i < MAX_DUST; i++) {
      const p = this.dustParticles[i];
      if (!p.active) {
        if (this.dustAlphas[i] !== 0) {
          this.dustAlphas[i] = 0;
          this.dustSizes[i] = 0;
          dustDirty = true;
        }
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dustAlphas[i] = 0;
        this.dustSizes[i] = 0;
        dustDirty = true;
        continue;
      }

      const norm = p.age / p.life;
      p.vel.y += (p.buoyancy - 2.15) * dt;
      p.vel.multiplyScalar(0.952);
      p.pos.addScaledVector(p.vel, dt);
      p.phase += dt * 0.75;

      const i3 = i * 3;
      this.dustPositions[i3] = p.pos.x;
      this.dustPositions[i3 + 1] = p.pos.y;
      this.dustPositions[i3 + 2] = p.pos.z;

      this.dustSizes[i] = p.startSize + (p.endSize - p.startSize) * Math.pow(norm, 0.62);
      const fadeIn = Math.min(1, norm / 0.12);
      const fadeOut = 1 - norm;
      this.dustAlphas[i] = p.maxAlpha * fadeIn * Math.pow(fadeOut, 1.55);
      this.dustPhases[i] = p.phase;

      this.dustColors[i3] = p.color.r;
      this.dustColors[i3 + 1] = p.color.g;
      this.dustColors[i3 + 2] = p.color.b;
      dustDirty = true;
    }

    if (dustDirty) {
      (this.dustGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.dustGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (this.dustGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      (this.dustGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      (this.dustGeo.attributes.aPhase as THREE.BufferAttribute).needsUpdate = true;
    }

    // Update additive glow particles (night trail, flare sparks, neon gate bursts)
    let glowDirty = false;
    for (let i = 0; i < MAX_GLOW; i++) {
      const p = this.glowParticles[i];
      if (!p.active) {
        if (this.glowAlphas[i] !== 0) {
          this.glowAlphas[i] = 0;
          this.glowSizes[i] = 0;
          glowDirty = true;
        }
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.glowAlphas[i] = 0;
        this.glowSizes[i] = 0;
        glowDirty = true;
        continue;
      }

      const norm = p.age / p.life;
      p.vel.y -= 1.8 * dt;
      p.vel.multiplyScalar(0.95);
      p.pos.addScaledVector(p.vel, dt);

      const i3 = i * 3;
      this.glowPositions[i3] = p.pos.x;
      this.glowPositions[i3 + 1] = p.pos.y;
      this.glowPositions[i3 + 2] = p.pos.z;

      this.glowSizes[i] = p.startSize + (p.endSize - p.startSize) * Math.pow(norm, 0.65);
      const fadeIn = Math.min(1, norm / 0.12);
      const fadeOut = 1 - norm;
      this.glowAlphas[i] = p.maxAlpha * fadeIn * fadeOut * fadeOut;

      this.glowColors[i3] = p.color.r;
      this.glowColors[i3 + 1] = p.color.g;
      this.glowColors[i3 + 2] = p.color.b;
      glowDirty = true;
    }

    if (glowDirty) {
      (this.glowGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.glowGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (this.glowGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      (this.glowGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    }

    // Update ambient falling 3D snowflakes wrapped around anchor (rider)
    if (anchor) {
      this.snowTime += dt;
      this.snowUniforms.uTime.value = this.snowTime;
      this.windSwirlUniforms.uTime.value = this.snowTime;

      const halfX = 19;
      const spanY = 18;
      const minY = anchor.y - 3;
      const maxY = anchor.y + 15;
      const minZ = anchor.z - 34;
      const maxZ = anchor.z + 10;

      // Dynamic mountain wind gusts that intensify in blizzards, high speed & avalanche chases
      const gust =
        1.0 +
        Math.sin(this.snowTime * 1.8) * 0.24 +
        Math.cos(this.snowTime * 3.1) * 0.14 +
        swirlBoost * 0.55;
      const windX = this.snowWindX * gust;
      const windZ = (this.snowWindZ + speedIntensity * 3.4) * gust;
      const fallMult = this.snowFallSpeed * (1.0 + swirlBoost * 0.25);
      const turb = this.snowTurbulence * (1.0 + swirlBoost * 0.45);
      const count = this.activeSnowCount;

      for (let i = 0; i < count; i++) {
        const i3 = i * 3;
        const ph = this.snowPhases[i];
        let sx = this.snowPositions[i3] + (windX + Math.sin(this.snowTime * 1.6 + ph) * 1.25 * turb) * dt;
        let sy = this.snowPositions[i3 + 1] - (2.4 + (i % 5) * 0.38) * fallMult * dt;
        let sz = this.snowPositions[i3 + 2] + (windZ + Math.cos(this.snowTime * 1.2 + ph) * 0.72 * turb) * dt;

        if (sx < anchor.x - halfX) sx += halfX * 2;
        else if (sx > anchor.x + halfX) sx -= halfX * 2;

        if (sy < minY) sy += spanY;
        else if (sy > maxY) sy -= spanY;

        if (sz < minZ) sz += 44;
        else if (sz > maxZ) sz -= 44;

        this.snowPositions[i3] = sx;
        this.snowPositions[i3 + 1] = sy;
        this.snowPositions[i3 + 2] = sz;
      }
      (this.snowGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      // 3D high-speed wind & slipstream streaks rushing past the rider
      const windVis = Math.max(0, Math.min(1, (speedIntensity - 0.12) / 0.88));
      const targetOpacity = nitroActive ? 0.52 : windVis * 0.32;
      this.windStreakMat.opacity = THREE.MathUtils.lerp(this.windStreakMat.opacity, targetOpacity, Math.min(1, dt * 8));
      if (this.windStreakMat.opacity > 0.01) {
        const lenBoost = 1 + windVis * 1.45 + (nitroActive ? 0.85 : 0);
        for (let i = 0; i < MAX_WIND_STREAKS; i++) {
          const ws = this.windStreaks[i];
          ws.offset.z += ws.speed * (0.65 + windVis * 0.85 + (nitroActive ? 0.65 : 0)) * dt;
          if (ws.offset.z > 8) {
            ws.offset.z = -24 - Math.random() * 8;
            const ang = Math.random() * Math.PI * 2;
            const rad = 2.4 + Math.random() * 6.5;
            ws.offset.x = Math.cos(ang) * rad;
            ws.offset.y = 0.45 + Math.random() * 5.2;
          }
          this.dummy.position.set(
            anchor.x + ws.offset.x,
            anchor.y + ws.offset.y,
            anchor.z + ws.offset.z
          );
          this.dummy.rotation.set(0, 0, 0);
          this.dummy.scale.set(1, 1, ws.length * lenBoost);
          this.dummy.updateMatrix();
          this.windStreakMesh.setMatrixAt(i, this.dummy.matrix);
          if (nitroActive) {
            this.windColorTmp.setHex(i % 2 === 0 ? 0x38e8ff : 0xff9f2e);
          } else {
            this.windColorTmp.setHex(i % 3 === 0 ? 0xa5f3fc : 0xf0faff);
          }
          this.windStreakMesh.setColorAt(i, this.windColorTmp);
        }
        this.windStreakMesh.instanceMatrix.needsUpdate = true;
        if (this.windStreakMesh.instanceColor) this.windStreakMesh.instanceColor.needsUpdate = true;
      }

      // 3D swirling alpine wind ribbons & spindrift eddies across the slope
      const weatherWindNorm = Math.min(1, Math.abs(this.snowWindX) / 10.0);
      const targetSwirlOpacity = Math.min(
        0.58,
        0.16 + weatherWindNorm * 0.22 + speedIntensity * 0.14 + swirlBoost * 0.18
      );
      this.windSwirlUniforms.uOpacity.value = THREE.MathUtils.lerp(
        this.windSwirlUniforms.uOpacity.value,
        targetSwirlOpacity,
        Math.min(1, dt * 6)
      );
      this.windSwirlUniforms.uColor.value.copy(this.snowUniforms.uColor.value);

      const swirlSpeedMult = 1.0 + weatherWindNorm * 1.4 + speedIntensity * 0.9 + swirlBoost * 1.1;
      for (let i = 0; i < MAX_WIND_SWIRLS; i++) {
        const sw = this.windSwirls[i];
        sw.offset.x += (sw.driftX + this.snowWindX * 0.45) * swirlSpeedMult * dt;
        sw.offset.z += (sw.driftZ + speedIntensity * 9.0) * dt;
        if (sw.offset.x > 16) sw.offset.x -= 32;
        if (sw.offset.x < -16) sw.offset.x += 32;
        if (sw.offset.z > 7) {
          sw.offset.z = -34 - Math.random() * 8;
          sw.offset.x = (Math.random() - 0.5) * 26;
          sw.offset.y = 0.25 + Math.random() * 4.2;
        }
        const bobY = Math.sin(this.snowTime * sw.orbitSpeed * 1.6 + sw.phase) * 0.45;
        const swirlYaw = Math.sin(this.snowTime * sw.orbitSpeed + sw.phase) * 0.55 + (this.snowWindX > 2 ? 0.35 : 0);
        this.dummy.position.set(
          anchor.x + sw.offset.x,
          anchor.y + sw.offset.y + bobY,
          anchor.z + sw.offset.z
        );
        this.dummy.rotation.set(sw.tilt, swirlYaw, Math.cos(this.snowTime * 1.4 + sw.phase) * 0.18);
        const sBoost = 0.9 + weatherWindNorm * 0.35 + swirlBoost * 0.25;
        this.dummy.scale.set(sw.scaleX * sBoost, sw.scaleY * sBoost, sw.scaleZ * sBoost);
        this.dummy.updateMatrix();
        this.windSwirlMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.windSwirlMesh.instanceMatrix.needsUpdate = true;
    }

    // Update fading snow carve tracks
    let trackDirty = false;
    for (let i = 0; i < MAX_TRACKS; i++) {
      const tr = this.tracks[i];
      if (!tr.active) continue;
      tr.age += dt;
      if (tr.age >= tr.life) {
        tr.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        this.trackMesh.setMatrixAt(i, this.dummy.matrix);
        trackDirty = true;
        continue;
      }
      const fade = 1 - tr.age / tr.life;
      this.dummy.position.copy(tr.pos);
      this.dummy.quaternion.copy(tr.quat);
      this.dummy.scale.set(tr.width * (0.4 + 0.6 * fade), 1, tr.length * (0.5 + 0.5 * fade));
      this.dummy.updateMatrix();
      this.trackMesh.setMatrixAt(i, this.dummy.matrix);
      trackDirty = true;
    }
    if (trackDirty) {
      this.trackMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
