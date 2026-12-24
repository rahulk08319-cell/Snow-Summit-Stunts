import * as THREE from 'three';
import { getAvalancheChaseConfig, getEndlessConfig, getHalfpipeJamConfig, getLevelConfig, LevelConfig } from './levels';
import { GrabType, StuntChallengeKind, StuntChallengeStatus } from './types';

export interface StuntChallengeDef {
  id: number;
  rampId: number;
  z: number;
  centerX: number;
  halfWidth: number;
  kind: StuntChallengeKind;
  targetGrab?: Exclude<GrabType, 'none'>;
  targetSpinDeg?: number;
  prompt: string;
  shortLabel: string;
  bonusPoints: number;
  colorHex: number;
  accentHex: string;
  status: StuntChallengeStatus;
  stuntDone: boolean;
  timeLimit: number;
  timeLeft: number;
}

export interface RampDef {
  id: number;
  zStart: number;
  zLip: number;
  centerX: number;
  halfWidth: number;
  height: number;
}

export type RailStyle = 'flat' | 'down_kink' | 'flat_down_flat' | 'rainbow' | 'stepped' | 'flat_box' | 'kink_box';

export interface RailDef {
  id: number;
  zStart: number;
  zEnd: number;
  startX: number;
  endX: number;
  heightAboveGround: number;
  style: RailStyle;
  comboGroupId?: number;
  comboIndex?: number;
  accentColor?: number;
}

export interface RailSample {
  x: number;
  y: number;
  z: number;
  slopePitch: number;
  headingYaw: number;
  t: number;
}

export interface HalfpipeDef {
  id: number;
  zStart: number;
  zEnd: number;
  flatHalfWidth: number;
  wallWidth: number;
  wallHeight: number;
  deckWidth: number;
}

export interface HalfpipeInfo {
  hp: HalfpipeDef;
  centerX: number;
  localX: number;
  blend: number;
  lipDist: number;
  wallProgress: number;
  wallSide: number;
  nearLip: boolean;
}

export interface ObstacleDef {
  id: number;
  type: 'rock' | 'pine' | 'log_jam' | 'snow_mound' | 'stump';
  x: number;
  z: number;
  radius: number;
  halfWidth: number;
  halfDepth: number;
  clearHeight: number;
  scale: number;
  yaw: number;
}

export interface WindLipDef {
  id: number;
  x: number;
  zStart: number;
  zLip: number;
  halfWidth: number;
  height: number;
  sideBias: number;
}

export interface IcePatchDef {
  id: number;
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
}

export interface FlarePickupDef {
  id: number;
  x: number;
  z: number;
  collected: boolean;
}

export interface SlalomGateDef {
  id: number;
  z: number;
  centerX: number;
  halfWidth: number;
  colorHex: number;
  accentHex: string;
  sideBias: number; // -1 left, +1 right
  triggered: boolean;
  trickCleared: boolean;
}

export interface TerrainAssets {
  pineModel: THREE.Object3D | null;
  rockModel: THREE.Object3D | null;
  gateModel: THREE.Object3D | null;
  logJamModel: THREE.Object3D | null;
  snowMoundModel: THREE.Object3D | null;
}

const TRACK_HALF_WIDTH = 13.5;
const CHUNK_LEN = 36;
const CHUNK_COUNT = 12;
const SEG_Z = 22;
const SEG_X = 34;
const MESH_HALF_WIDTH = 46;

const NEON_GATE_COLORS = [0x22d3ee, 0xf43f8e, 0xffca3a];
const SLALOM_PALETTE: { hex: number; css: string }[] = [
  { hex: 0x00f5ff, css: '#00f5ff' },
  { hex: 0xff2e93, css: '#ff2e93' },
  { hex: 0x39ff14, css: '#39ff14' },
  { hex: 0xffca3a, css: '#ffca3a' },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function createChallengeBannerTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, 'rgba(6, 16, 36, 0.94)');
  grad.addColorStop(0.5, 'rgba(14, 34, 68, 0.96)');
  grad.addColorStop(1, 'rgba(6, 16, 36, 0.94)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  // Neon top & bottom accent stripes
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 12);
  ctx.fillRect(0, 116, 512, 12);

  // Kicker text
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e0f7ff';
  ctx.fillText('NEON STUNT GATE', 256, 36);

  // Main stunt target
  ctx.font = 'bold 52px sans-serif';
  ctx.fillStyle = accentHex;
  ctx.shadowColor = accentHex;
  ctx.shadowBlur = 16;
  ctx.fillText(label, 256, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createFinishBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  // Sleek dark-navy alpine sports banner with crisp checkered edges
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#071b31');
  grad.addColorStop(0.5, '#0f365c');
  grad.addColorStop(1, '#071b31');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  // Checkered racing stripes top and bottom
  const sq = 16;
  for (let x = 0; x < 512; x += sq) {
    const even = (x / sq) % 2 === 0;
    ctx.fillStyle = even ? '#ffffff' : '#0b2239';
    ctx.fillRect(x, 0, sq, 16);
    ctx.fillStyle = even ? '#22d3ee' : '#ffffff';
    ctx.fillRect(x, 112, sq, 16);
  }

  // Crisp glowing FINISH typography
  ctx.font = 'bold 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffbe2e';
  ctx.shadowColor = 'rgba(34, 211, 238, 0.8)';
  ctx.shadowBlur = 12;
  ctx.fillText('SUMMIT FINISH', 256, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class MountainTerrain {
  public readonly group = new THREE.Group();
  private chunks: {
    index: number;
    root: THREE.Group;
    mesh: THREE.Mesh;
    props: THREE.Group;
  }[] = [];

  private levelConfig: LevelConfig = getLevelConfig(1);
  private endlessMode = false;
  private avalancheChaseMode = false;
  private halfpipeJamMode = false;
  private slopeGrade = 0.255;
  private levelSeed = 1337;
  private finishZ = -420;
  private nightMode = false;

  private ramps: RampDef[] = [];
  private rails: RailDef[] = [];
  private halfpipes: HalfpipeDef[] = [];
  private obstacles: ObstacleDef[] = [];
  private icePatches: IcePatchDef[] = [];
  private windLips: WindLipDef[] = [];
  private flarePickups: FlarePickupDef[] = [];
  private flareMeshById = new Map<number, THREE.Object3D>();
  private stuntChallenges: StuntChallengeDef[] = [];
  private challengeGateVisuals = new Map<
    number,
    { tubeMat: THREE.MeshStandardMaterial; curtainMat: THREE.MeshBasicMaterial }
  >();
  private slalomGates: SlalomGateDef[] = [];
  private slalomGateVisuals = new Map<
    number,
    { neonMat: THREE.MeshStandardMaterial; beamMat: THREE.MeshBasicMaterial }
  >();
  private challengeBannerTexCache = new Map<string, THREE.CanvasTexture>();

  private nextFeatureZ = -38;
  private featureSlot = 0;
  private nextRampId = 0;
  private nextRailId = 0;
  private nextPipeId = 0;
  private nextObsId = 0;
  private nextIceId = 0;
  private nextWindLipId = 0;
  private nextFlareId = 0;
  private nextChallengeId = 0;
  private nextSlalomId = 0;
  private nextObstacleZ = -54;
  private nextIceZ = -55;
  private nextWindLipZ = -64;
  private nextFlareZ = -30;
  private nextSlalomZ = -46;
  private slalomSideSign = 1;
  private lastChallengeRampIdx = -1;

  private snowMaterial: THREE.MeshPhysicalMaterial;
  private rampLipMaterial: THREE.MeshStandardMaterial;
  private railBarMaterial: THREE.MeshPhysicalMaterial;
  private railPostMaterial: THREE.MeshStandardMaterial;
  private railCapMaterial: THREE.MeshStandardMaterial;
  private jibBoxDeckMaterial: THREE.MeshPhysicalMaterial;
  private jibAccentMaterials = new Map<number, THREE.MeshStandardMaterial>();
  private halfpipeCopingMaterial: THREE.MeshStandardMaterial;
  private halfpipePylonMaterial: THREE.MeshStandardMaterial;
  private icePatchMaterial: THREE.MeshPhysicalMaterial;
  private iceRimMaterial: THREE.MeshBasicMaterial;
  private stumpBarkMaterial: THREE.MeshStandardMaterial;
  private stumpWoodMaterial: THREE.MeshStandardMaterial;
  private stumpSnowMaterial: THREE.MeshStandardMaterial;
  private windLipCrestMaterial: THREE.MeshPhysicalMaterial;
  private finishArchMaterial: THREE.MeshPhysicalMaterial;
  private finishGlowMaterial: THREE.MeshStandardMaterial;
  private finishBannerMaterial: THREE.MeshStandardMaterial;
  private neonArchFrameMaterial: THREE.MeshStandardMaterial;
  private neonTubeMaterials: THREE.MeshStandardMaterial[] = [];
  private neonCurtainMaterials: THREE.MeshBasicMaterial[] = [];
  private flareStickBodyMaterial: THREE.MeshStandardMaterial;
  private flareStickFlameMaterial: THREE.MeshStandardMaterial;
  private flareRingMaterial: THREE.MeshBasicMaterial;

  private assets: TerrainAssets = {
    pineModel: null,
    rockModel: null,
    gateModel: null,
    logJamModel: null,
    snowMoundModel: null,
  };
  private lastHeadChunk = 999999;

  constructor(texLoader: THREE.TextureLoader, maxAnisotropy = 4) {
    const aniso = Math.min(16, Math.max(1, maxAnisotropy));

    const albedo = texLoader.load('assets/textures/snow_albedo.png');
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.wrapS = THREE.RepeatWrapping;
    albedo.wrapT = THREE.RepeatWrapping;
    albedo.repeat.set(6, 4);
    albedo.anisotropy = aniso;

    const normal = texLoader.load('assets/textures/snow_normal.png');
    normal.wrapS = THREE.RepeatWrapping;
    normal.wrapT = THREE.RepeatWrapping;
    normal.repeat.set(6, 4);
    normal.anisotropy = aniso;

    const rough = texLoader.load('assets/textures/snow_roughness.png');
    rough.wrapS = THREE.RepeatWrapping;
    rough.wrapT = THREE.RepeatWrapping;
    rough.repeat.set(6, 4);
    rough.anisotropy = aniso;

    // Ultra-crisp glistening alpine snow with micro-relief normal map & dual-frequency sunlit snow-crystal sparkle shader
    this.snowMaterial = new THREE.MeshPhysicalMaterial({
      map: albedo,
      normalMap: normal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: rough,
      roughness: 0.54,
      metalness: 0.03,
      clearcoat: 0.38,
      clearcoatRoughness: 0.24,
      vertexColors: true,
      flatShading: false,
    });
    this.snowMaterial.customProgramCacheKey = () => 'alpine_snow_sparkle_v2';
    this.snowMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSnowWorldPos;
          varying vec3 vSnowWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vSnowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vSnowWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vSnowWorldPos;
          varying vec3 vSnowWorldNormal;
          float snowSparkleHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }`
        )
        .replace(
          '#include <dithering_fragment>',
          `vec3 spView = normalize(cameraPosition - vSnowWorldPos);
          float spDist = length(cameraPosition - vSnowWorldPos);
          // High-frequency fine diamond-dust snow crystals close to the rider
          vec2 spCellFine = floor(vSnowWorldPos.xz * 15.0);
          float spRandFine = snowSparkleHash(spCellFine);
          float spAngFine = fract(spRandFine * 23.17 + dot(spView.xz, vec2(6.3, 8.1)));
          float spGlintFine = step(0.955, spRandFine) * smoothstep(0.84, 0.99, spAngFine);
          float spFadeNear = 1.0 - smoothstep(8.0, 42.0, spDist);

          // Broader sunlit ice-facet glints across mid-distance slopes
          vec2 spCellMid = floor(vSnowWorldPos.xz * 6.5);
          float spRandMid = snowSparkleHash(spCellMid + 17.3);
          float spAngMid = fract(spRandMid * 17.91 + dot(spView.xz, vec2(4.2, 5.7)));
          float spGlintMid = step(0.968, spRandMid) * smoothstep(0.86, 0.99, spAngMid);
          float spFadeMid = 1.0 - smoothstep(18.0, 78.0, spDist);

          // Subtle crisp grazing-angle frost sheen on snow ridges
          float spFresnel = pow(1.0 - clamp(dot(normalize(vSnowWorldNormal), spView), 0.0, 1.0), 3.2);
          float spTotal = spGlintFine * spFadeNear * 0.62 + spGlintMid * spFadeMid * 0.44;
          gl_FragColor.rgb += vec3(0.94, 0.98, 1.0) * spTotal + vec3(0.76, 0.90, 1.0) * spFresnel * spFadeMid * 0.08;
          #include <dithering_fragment>`
        );
    };

    this.rampLipMaterial = new THREE.MeshStandardMaterial({
      color: 0xff6229,
      emissive: 0x521500,
      roughness: 0.36,
      metalness: 0.12,
    });

    // Weathered brushed steel park rail
    this.railBarMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xd9e4ec,
      emissive: 0x162430,
      roughness: 0.22,
      metalness: 0.88,
      clearcoat: 0.45,
      clearcoatRoughness: 0.2,
    });

    this.railPostMaterial = new THREE.MeshStandardMaterial({
      color: 0x1b2d42,
      roughness: 0.52,
      metalness: 0.68,
    });

    this.railCapMaterial = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0b586c,
      roughness: 0.28,
      metalness: 0.35,
    });

    // Slick urban terrain-park polymer jib box top deck
    this.jibBoxDeckMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x162638,
      emissive: 0x081320,
      roughness: 0.16,
      metalness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });

    this.halfpipeCopingMaterial = new THREE.MeshStandardMaterial({
      color: 0xff5a2a,
      emissive: 0x4a1404,
      roughness: 0.28,
      metalness: 0.55,
    });

    this.halfpipePylonMaterial = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x094558,
      roughness: 0.32,
      metalness: 0.3,
    });

    // Glossy, reflective blue-white glacier ice sheet
    this.icePatchMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xa8f0ff,
      emissive: 0x0e4d68,
      emissiveIntensity: 0.45,
      roughness: 0.04,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      reflectivity: 1.0,
      transparent: true,
      opacity: 0.84,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    this.iceRimMaterial = new THREE.MeshBasicMaterial({
      color: 0xe6fbff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    // Hidden snow-dusted backcountry tree stump materials
    this.stumpBarkMaterial = new THREE.MeshStandardMaterial({
      color: 0x5c3e28,
      roughness: 0.88,
      metalness: 0.04,
      flatShading: true,
    });
    this.stumpWoodMaterial = new THREE.MeshStandardMaterial({
      color: 0xc99f72,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.stumpSnowMaterial = new THREE.MeshStandardMaterial({
      color: 0xf4fbff,
      roughness: 0.45,
      metalness: 0.02,
    });

    // Wind-carved natural snowdrift lip crest highlight
    this.windLipCrestMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xe8f8ff,
      emissive: 0x164a66,
      emissiveIntensity: 0.35,
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    });

    this.finishArchMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xdbe7f2,
      roughness: 0.25,
      metalness: 0.82,
      clearcoat: 0.4,
    });

    this.finishGlowMaterial = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.1,
    });

    this.finishBannerMaterial = new THREE.MeshStandardMaterial({
      map: createFinishBannerTexture(),
      emissive: 0x10283d,
      roughness: 0.35,
      metalness: 0.15,
    });

    // Illuminated Neon Jump Gate materials (night runs)
    this.neonArchFrameMaterial = new THREE.MeshStandardMaterial({
      color: 0x101c30,
      roughness: 0.35,
      metalness: 0.8,
    });
    for (const hex of NEON_GATE_COLORS) {
      this.neonTubeMaterials.push(
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 2.35,
          roughness: 0.15,
          metalness: 0.05,
        })
      );
      this.neonCurtainMaterials.push(
        new THREE.MeshBasicMaterial({
          color: hex,
          transparent: true,
          opacity: 0.16,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
    }

    // Collectible glowing flare stick materials
    this.flareStickBodyMaterial = new THREE.MeshStandardMaterial({
      color: 0xd92638,
      emissive: 0x3b080e,
      roughness: 0.4,
      metalness: 0.2,
    });
    this.flareStickFlameMaterial = new THREE.MeshStandardMaterial({
      color: 0xffd24d,
      emissive: 0xff6222,
      emissiveIntensity: 2.8,
      roughness: 0.1,
      metalness: 0.0,
    });
    this.flareRingMaterial = new THREE.MeshBasicMaterial({
      color: 0xff7b29,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.configureLevel(getLevelConfig(1));
  }

  public setNightMode(isNight: boolean): void {
    const changed = this.nightMode !== isNight;
    this.nightMode = isNight;
    if (isNight) {
      this.rampLipMaterial.color.setHex(0x38e8ff);
      this.rampLipMaterial.emissive.setHex(0x1498b8);
      this.rampLipMaterial.emissiveIntensity = 1.85;
      this.halfpipeCopingMaterial.emissive.setHex(0xb83210);
      this.halfpipeCopingMaterial.emissiveIntensity = 1.45;
      this.halfpipePylonMaterial.emissive.setHex(0x128ea8);
      this.halfpipePylonMaterial.emissiveIntensity = 1.5;
      this.railCapMaterial.emissive.setHex(0x169eb8);
      this.railCapMaterial.emissiveIntensity = 1.65;
    } else {
      this.rampLipMaterial.color.setHex(0xff6229);
      this.rampLipMaterial.emissive.setHex(0x521500);
      this.rampLipMaterial.emissiveIntensity = 1.0;
      this.halfpipeCopingMaterial.emissive.setHex(0x4a1404);
      this.halfpipeCopingMaterial.emissiveIntensity = 1.0;
      this.halfpipePylonMaterial.emissive.setHex(0x094558);
      this.halfpipePylonMaterial.emissiveIntensity = 1.0;
      this.railCapMaterial.emissive.setHex(0x0b586c);
      this.railCapMaterial.emissiveIntensity = 1.0;
    }
    if (changed && this.chunks.length > 0) {
      this.rebuildAllChunks(this.lastHeadChunk === 999999 ? -1 : this.lastHeadChunk);
    }
  }

  public getRampGateColor(rampId: number): number {
    return NEON_GATE_COLORS[Math.abs(rampId) % NEON_GATE_COLORS.length];
  }

  public configureLevel(cfg: LevelConfig): void {
    this.endlessMode = false;
    this.avalancheChaseMode = false;
    this.halfpipeJamMode = false;
    this.levelConfig = cfg;
    this.slopeGrade = cfg.slopeGrade;
    this.levelSeed = cfg.seed;
    this.finishZ = -cfg.lengthMeters;

    this.resetTerrainData();
    this.generateFeaturesUpTo(this.finishZ - 550);
    this.generateObstaclesAndIceUpTo(this.finishZ + 34);
    this.generateFlarePickupsUpTo(this.finishZ + 28);
    this.generateStuntChallengesUpTo();
    this.rebuildAllChunks(-1);
  }

  public configureEndless(seed = 9001): void {
    this.endlessMode = true;
    this.avalancheChaseMode = false;
    this.halfpipeJamMode = false;
    this.levelSeed = seed;
    this.levelConfig = getEndlessConfig(0, seed);
    this.slopeGrade = this.levelConfig.slopeGrade;
    this.finishZ = Number.NEGATIVE_INFINITY;

    this.resetTerrainData();
    this.streamAheadTo(-750);
    this.rebuildAllChunks(-1);
  }

  public configureAvalancheChase(seed = 8848): void {
    this.endlessMode = true;
    this.avalancheChaseMode = true;
    this.halfpipeJamMode = false;
    this.levelSeed = seed;
    this.levelConfig = getAvalancheChaseConfig(0, seed);
    this.slopeGrade = this.levelConfig.slopeGrade;
    this.finishZ = Number.NEGATIVE_INFINITY;

    this.resetTerrainData();
    this.streamAheadTo(-750);
    this.rebuildAllChunks(-1);
  }

  public configureHalfpipeJam(seed = 7777): void {
    this.endlessMode = false;
    this.avalancheChaseMode = false;
    this.halfpipeJamMode = true;
    this.levelSeed = seed;
    this.levelConfig = getHalfpipeJamConfig(seed);
    this.slopeGrade = this.levelConfig.slopeGrade;
    this.finishZ = Number.NEGATIVE_INFINITY;

    this.resetTerrainData();
    // Single continuous Olympic superpipe trough with steep vertical walls on both sides
    this.halfpipes.push({
      id: 0,
      zStart: 24,
      zEnd: -16000,
      flatHalfWidth: 3.6,
      wallWidth: 6.9,
      wallHeight: 6.5,
      deckWidth: 2.8,
    });
    this.rebuildAllChunks(-1);
  }

  public isEndless(): boolean {
    return this.endlessMode;
  }

  public isAvalancheChase(): boolean {
    return this.avalancheChaseMode;
  }

  public isHalfpipeJam(): boolean {
    return this.halfpipeJamMode;
  }

  private resetTerrainData(): void {
    this.ramps = [];
    this.rails = [];
    this.halfpipes = [];
    this.obstacles = [];
    this.icePatches = [];
    this.windLips = [];
    this.flarePickups = [];
    this.flareMeshById.clear();
    this.stuntChallenges = [];
    this.challengeGateVisuals.clear();
    this.slalomGates = [];
    this.slalomGateVisuals.clear();
    this.nextFeatureZ = -38;
    this.featureSlot = 0;
    this.nextRampId = 0;
    this.nextRailId = 0;
    this.nextPipeId = 0;
    this.nextObsId = 0;
    this.nextIceId = 0;
    this.nextWindLipId = 0;
    this.nextFlareId = 0;
    this.nextChallengeId = 0;
    this.nextSlalomId = 0;
    this.nextObstacleZ = -54;
    this.nextIceZ = -55;
    this.nextWindLipZ = -64;
    this.nextFlareZ = -30;
    this.nextSlalomZ = -46;
    this.slalomSideSign = 1;
    this.lastChallengeRampIdx = -1;
    this.lastHeadChunk = 999999;
  }

  private streamAheadTo(targetZ: number): void {
    this.generateFeaturesUpTo(targetZ);
    this.generateObstaclesAndIceUpTo(targetZ + 40);
    this.generateFlarePickupsUpTo(targetZ + 40);
    this.generateStuntChallengesUpTo();
    this.generateSlalomGatesUpTo(targetZ + 36);
  }

  private pruneBehind(cutoffZ: number): void {
    if (!this.endlessMode) return;
    if (this.ramps.length > 16) {
      this.ramps = this.ramps.filter((r) => r.zLip < cutoffZ);
    }
    if (this.rails.length > 26) {
      this.rails = this.rails.filter((r) => r.zEnd < cutoffZ);
    }
    if (this.halfpipes.length > 6) {
      this.halfpipes = this.halfpipes.filter((hp) => hp.zEnd < cutoffZ);
    }
    if (this.obstacles.length > 48) {
      this.obstacles = this.obstacles.filter((ob) => ob.z < cutoffZ);
    }
    if (this.icePatches.length > 24) {
      this.icePatches = this.icePatches.filter((p) => p.z < cutoffZ);
    }
    if (this.windLips.length > 24) {
      this.windLips = this.windLips.filter((w) => w.zLip < cutoffZ);
    }
    if (this.flarePickups.length > 16) {
      this.flarePickups = this.flarePickups.filter((fl) => {
        if (fl.z >= cutoffZ) {
          this.flareMeshById.delete(fl.id);
          return false;
        }
        return true;
      });
    }
    if (this.stuntChallenges.length > 12) {
      this.stuntChallenges = this.stuntChallenges.filter((ch) => {
        if (ch.z >= cutoffZ) {
          this.challengeGateVisuals.delete(ch.id);
          return false;
        }
        return true;
      });
    }
    if (this.slalomGates.length > 20) {
      this.slalomGates = this.slalomGates.filter((g) => {
        if (g.z >= cutoffZ) {
          this.slalomGateVisuals.delete(g.id);
          return false;
        }
        return true;
      });
    }
  }

  private generateSlalomGatesUpTo(targetZ: number): void {
    if (!this.endlessMode) return;
    while (this.nextSlalomZ > targetZ) {
      const z = this.nextSlalomZ;
      const seed = this.levelSeed + Math.round(-z) * 67 + 29;
      this.nextSlalomZ -= 36 + seededRand(seed) * 10;

      // Skip halfpipes and ramp takeoff lips so slalom lines flow naturally
      if (this.getHalfpipeAtZ(z)) continue;
      let tooCloseToRampLip = false;
      for (let i = 0; i < this.ramps.length; i++) {
        const r = this.ramps[i];
        if (z <= r.zStart + 3 && z >= r.zLip - 6) {
          tooCloseToRampLip = true;
          break;
        }
      }
      if (tooCloseToRampLip) continue;

      const cx = this.getTrackCenterX(z);
      const side = this.slalomSideSign;
      this.slalomSideSign = -this.slalomSideSign;
      const lateralOffset = side * (3.1 + seededRand(seed + 2) * 2.4);
      const pal = SLALOM_PALETTE[this.nextSlalomId % SLALOM_PALETTE.length];

      this.slalomGates.push({
        id: this.nextSlalomId++,
        z,
        centerX: cx + lateralOffset,
        halfWidth: 3.35,
        colorHex: pal.hex,
        accentHex: pal.css,
        sideBias: side,
        triggered: false,
        trickCleared: false,
      });
    }
  }

  public checkSlalomGatePass(prevZ: number, currZ: number, x: number): SlalomGateDef | null {
    if (!this.endlessMode) return null;
    for (let i = 0; i < this.slalomGates.length; i++) {
      const g = this.slalomGates[i];
      if (g.triggered) continue;
      if (prevZ >= g.z && currZ < g.z) {
        if (Math.abs(x - g.centerX) <= g.halfWidth + 0.75) {
          g.triggered = true;
          return g;
        }
      }
    }
    return null;
  }

  public flashSlalomGate(id: number, trickCleared: boolean): void {
    const vis = this.slalomGateVisuals.get(id);
    if (!vis) return;
    if (trickCleared) {
      vis.neonMat.color.setHex(0xffffff);
      vis.neonMat.emissive.setHex(0xffca3a);
      vis.neonMat.emissiveIntensity = 4.2;
      vis.beamMat.color.setHex(0xffca3a);
      vis.beamMat.opacity = 0.65;
    } else {
      vis.neonMat.emissiveIntensity = 3.2;
      vis.beamMat.opacity = 0.42;
    }
  }

  private generateStuntChallengesUpTo(): void {
    const level = this.endlessMode ? 5 : this.levelConfig.level;
    type Template = {
      kind: StuntChallengeKind;
      targetGrab?: Exclude<GrabType, 'none'>;
      targetSpinDeg?: number;
      prompt: string;
      shortLabel: string;
      bonusPoints: number;
      colorHex: number;
      accentHex: string;
    };

    const pool: Template[] = [
      {
        kind: 'grab',
        targetGrab: 'indy',
        prompt: 'INDY GRAB BEFORE GATE',
        shortLabel: 'INDY GRAB',
        bonusPoints: 600,
        colorHex: 0x22d3ee,
        accentHex: '#22d3ee',
      },
      {
        kind: 'spin',
        targetSpinDeg: 360,
        prompt: '360° SPIN BEFORE GATE',
        shortLabel: '360° SPIN',
        bonusPoints: 650,
        colorHex: 0xf43f8e,
        accentHex: '#f43f8e',
      },
      {
        kind: 'grab',
        targetGrab: 'melon',
        prompt: 'MELON GRAB BEFORE GATE',
        shortLabel: 'MELON GRAB',
        bonusPoints: 650,
        colorHex: 0x2ee59d,
        accentHex: '#2ee59d',
      },
      {
        kind: 'grab',
        targetGrab: 'method',
        prompt: 'METHOD GRAB BEFORE GATE',
        shortLabel: 'METHOD GRAB',
        bonusPoints: 750,
        colorHex: 0xffca3a,
        accentHex: '#ffca3a',
      },
    ];

    if (level >= 3) {
      pool.push({
        kind: 'spin',
        targetSpinDeg: 720,
        prompt: '720° SPIN BEFORE GATE',
        shortLabel: '720° SPIN',
        bonusPoints: 900,
        colorHex: 0xc084fc,
        accentHex: '#c084fc',
      });
    }

    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (r.id <= this.lastChallengeRampIdx) continue;
      this.lastChallengeRampIdx = r.id;
      // Place a timed neon stunt gate after every 2nd kicker within the course
      if (r.id % 2 !== 0) continue;
      const gateZ = r.zLip - 25;
      if (!this.endlessMode && gateZ <= this.finishZ + 22) continue;
      if (this.getHalfpipeAtZ(gateZ)) continue;

      const chId = this.nextChallengeId++;
      const tpl = pool[(chId + Math.max(0, level - 1)) % pool.length];
      const cx = this.getTrackCenterX(gateZ);
      this.stuntChallenges.push({
        id: chId,
        rampId: r.id,
        z: gateZ,
        centerX: cx,
        halfWidth: 11.4,
        kind: tpl.kind,
        targetGrab: tpl.targetGrab,
        targetSpinDeg: tpl.targetSpinDeg,
        prompt: tpl.prompt,
        shortLabel: tpl.shortLabel,
        bonusPoints: tpl.bonusPoints,
        colorHex: tpl.colorHex,
        accentHex: tpl.accentHex,
        status: 'pending',
        stuntDone: false,
        timeLimit: 4.0,
        timeLeft: 4.0,
      });
    }
  }

  public getStuntChallenges(): StuntChallengeDef[] {
    return this.stuntChallenges;
  }

  public setChallengeGateVisualState(id: number, state: 'ready' | 'completed' | 'failed'): void {
    const vis = this.challengeGateVisuals.get(id);
    if (!vis) return;
    if (state === 'ready') {
      vis.tubeMat.color.setHex(0x2ee59d);
      vis.tubeMat.emissive.setHex(0x2ee59d);
      vis.tubeMat.emissiveIntensity = 3.2;
      vis.curtainMat.color.setHex(0x2ee59d);
      vis.curtainMat.opacity = 0.28;
    } else if (state === 'completed') {
      vis.tubeMat.color.setHex(0xffca3a);
      vis.tubeMat.emissive.setHex(0xffca3a);
      vis.tubeMat.emissiveIntensity = 3.5;
      vis.curtainMat.color.setHex(0xffca3a);
      vis.curtainMat.opacity = 0.08;
    } else {
      vis.tubeMat.emissiveIntensity = 0.6;
      vis.curtainMat.opacity = 0.04;
    }
  }

  private generateFlarePickupsUpTo(targetZ: number): void {
    // Place glowing collectible flare sticks along reachable lines every ~72m
    while (this.nextFlareZ > targetZ) {
      const z = this.nextFlareZ;
      this.nextFlareZ -= 72;
      const seed = this.levelSeed + Math.round(-z) * 43 + 19;
      if (this.getHalfpipeAtZ(z)) continue;
      const cx = this.getTrackCenterX(z);
      const offset = (seededRand(seed) - 0.5) * 7.5;
      this.flarePickups.push({
        id: this.nextFlareId++,
        x: cx + offset,
        z,
        collected: false,
      });
    }
  }

  public checkFlarePickup(x: number, y: number, z: number): FlarePickupDef | null {
    if (!this.nightMode) return null;
    for (let i = 0; i < this.flarePickups.length; i++) {
      const fl = this.flarePickups[i];
      if (fl.collected) continue;
      const dz = Math.abs(z - fl.z);
      if (dz > 2.3) continue;
      const dx = Math.abs(x - fl.x);
      if (dx > 2.2) continue;
      const groundY = this.getHeight(fl.x, fl.z);
      if (y - groundY <= 3.6) {
        fl.collected = true;
        const mesh = this.flareMeshById.get(fl.id);
        if (mesh) mesh.visible = false;
        return fl;
      }
    }
    return null;
  }

  public getFinishZ(): number {
    return this.finishZ;
  }

  public setAssets(assets: TerrainAssets): void {
    this.assets = assets;
    this.rebuildAllChunks(this.lastHeadChunk === 999999 ? -1 : this.lastHeadChunk);
  }

  private getConfigAtZ(z: number): LevelConfig {
    if (this.avalancheChaseMode) {
      return getAvalancheChaseConfig(Math.max(0, -z), this.levelSeed);
    }
    return this.endlessMode ? getEndlessConfig(Math.max(0, -z), this.levelSeed) : this.levelConfig;
  }

  private generateFeaturesUpTo(targetZ: number): void {
    const finishBuffer = this.endlessMode ? Number.NEGATIVE_INFINITY : this.finishZ + 48;
    const railStyles: RailStyle[] = [
      'down_kink',
      'flat_box',
      'rainbow',
      'flat_down_flat',
      'kink_box',
      'stepped',
      'flat',
    ];
    const urbanAccents = [0xfacc15, 0xfb923c, 0x22d3ee, 0xf43f5e, 0x2ee59d];

    while (this.nextFeatureZ > targetZ) {
      const slot = this.featureSlot++;
      const sBase = this.levelSeed + slot * 97;
      const cfg = this.getConfigAtZ(this.nextFeatureZ);

      // Skip placing new features right on top of the finish gate zone (Levels mode only)
      if (!this.endlessMode && this.nextFeatureZ < finishBuffer && this.nextFeatureZ > this.finishZ - 90) {
        this.nextFeatureZ = this.finishZ - 110;
        continue;
      }

      // Place alpine halfpipes reliably and frequently (skipped in Avalanche Chase to keep cliff descent focus)
      if (
        !this.avalancheChaseMode &&
        slot > 0 &&
        slot % cfg.halfpipeEvery === 1 &&
        (this.endlessMode || this.nextFeatureZ - 105 > finishBuffer)
      ) {
        const zStart = this.nextFeatureZ + 6;
        const pipeLen = 88 + seededRand(sBase + 5) * 18;
        const zEnd = zStart - pipeLen;
        this.halfpipes.push({
          id: this.nextPipeId++,
          zStart,
          zEnd,
          flatHalfWidth: 3.1,
          wallWidth: 6.1,
          wallHeight: 5.2 + cfg.rampHeightBoost * 0.4,
          deckWidth: 2.3,
        });
        // Add a crisp urban exit rail/box right after the halfpipe runout for pipe-to-rail flow
        const exitRailStartZ = zEnd - 12;
        const exitRailLen = 18 + seededRand(sBase + 31) * 6;
        const exitRailEndZ = exitRailStartZ - exitRailLen;
        if (this.endlessMode || exitRailEndZ > finishBuffer + 12) {
          const laneOff = (seededRand(sBase + 33) - 0.5) * 3.6;
          this.rails.push({
            id: this.nextRailId++,
            zStart: exitRailStartZ,
            zEnd: exitRailEndZ,
            startX: this.getTrackCenterX(exitRailStartZ) + laneOff,
            endX: this.getTrackCenterX(exitRailEndZ) + laneOff * 0.75,
            heightAboveGround: 0.94,
            style: railStyles[slot % railStyles.length],
            accentColor: urbanAccents[slot % urbanAccents.length],
          });
        }
        this.nextFeatureZ = zEnd - 44;
        continue;
      }

      const spacing = cfg.rampSpacing + seededRand(sBase + 3) * 12;
      const zLip = this.nextFeatureZ;
      const rampLen = 14.5;
      const zStart = zLip + rampLen;
      const centerX = this.getTrackCenterX(zLip) + (seededRand(sBase + 7) - 0.5) * (this.avalancheChaseMode ? 4.2 : 5.2);
      const rampId = this.nextRampId++;
      const height = 3.45 + (rampId % 3) * 0.45 + cfg.rampHeightBoost;
      this.ramps.push({
        id: rampId,
        zStart,
        zLip,
        centerX,
        halfWidth: Math.max(5.8, 7.4 - cfg.obstacleDensity * 1.1),
        height,
      });

      // Place urban grind rails & jib boxes cleanly between kickers (guaranteed on slot 0/1 and very high chance thereafter)
      if (slot <= 1 || seededRand(sBase + 17) < Math.max(0.88, cfg.railChance)) {
        const railStartZ = zLip - (23 + seededRand(sBase + 11) * 4.5);
        const isComboLine = this.endlessMode ? slot % 2 === 0 || seededRand(sBase + 37) < 0.72 : seededRand(sBase + 37) < 0.62;
        const rail1Len = isComboLine ? 14.5 + seededRand(sBase + 19) * 4.5 : 19.5 + seededRand(sBase + 19) * 7;
        const rail1EndZ = railStartZ - rail1Len;

        if (this.endlessMode || rail1EndZ > finishBuffer + 12 || railStartZ < this.finishZ - 50) {
          const laneOffset = (seededRand(sBase + 23) - 0.5) * 4.2;
          const startX = this.getTrackCenterX(railStartZ) + laneOffset;
          const drift = (seededRand(sBase + 29) - 0.5) * 1.8;
          const endX = this.getTrackCenterX(rail1EndZ) + laneOffset * 0.72 + drift;
          const style1 = railStyles[(slot + Math.floor(seededRand(sBase + 41) * railStyles.length)) % railStyles.length];
          const accent = urbanAccents[(slot + this.nextRailId) % urbanAccents.length];
          const groupId = isComboLine ? this.nextRailId + 1000 : undefined;

          this.rails.push({
            id: this.nextRailId++,
            zStart: railStartZ,
            zEnd: rail1EndZ,
            startX,
            endX,
            heightAboveGround: style1 === 'flat_box' || style1 === 'kink_box' ? 0.78 : 0.92,
            style: style1,
            comboGroupId: groupId,
            comboIndex: isComboLine ? 0 : undefined,
            accentColor: accent,
          });

          // Modular combo-linked second rail/jib section for smooth rail-to-rail transfers
          if (isComboLine) {
            const gapLen = 5.8 + seededRand(sBase + 43) * 2.2;
            const rail2StartZ = rail1EndZ - gapLen;
            const rail2Len = 15 + seededRand(sBase + 47) * 5.2;
            const rail2EndZ = rail2StartZ - rail2Len;
            if (this.endlessMode || rail2EndZ > finishBuffer + 10 || rail2StartZ < this.finishZ - 50) {
              const stepShift = (seededRand(sBase + 53) > 0.5 ? 1 : -1) * (1.1 + seededRand(sBase + 59) * 1.4);
              const r2StartX = endX + stepShift;
              const r2EndX = this.getTrackCenterX(rail2EndZ) + (r2StartX - this.getTrackCenterX(rail2StartZ)) * 0.85;
              const style2 = railStyles[(slot + 2) % railStyles.length];
              this.rails.push({
                id: this.nextRailId++,
                zStart: rail2StartZ,
                zEnd: rail2EndZ,
                startX: r2StartX,
                endX: r2EndX,
                heightAboveGround: style2 === 'flat_box' || style2 === 'kink_box' ? 0.82 : 0.96,
                style: style2,
                comboGroupId: groupId,
                comboIndex: 1,
                accentColor: accent,
              });
            }
          }
        }
      }

      this.nextFeatureZ -= spacing;
    }
  }

  private generateObstaclesAndIceUpTo(targetZ: number): void {
    // Stream obstacles ahead to targetZ using local difficulty (escalates over distance in Endless mode)
    while (this.nextObstacleZ > targetZ) {
      const z = this.nextObstacleZ;
      const cfg = this.getConfigAtZ(z);
      const stepZ = Math.max(15, 38 - cfg.obstacleDensity * 23);
      this.nextObstacleZ -= stepZ;

      if (cfg.obstacleDensity <= 0.01) continue;

      const seed = this.levelSeed + Math.round(-z) * 31;
      if (seededRand(seed) > 0.42 + cfg.obstacleDensity * 0.52) continue;

      // Keep obstacles clear of halfpipes, ramps, and rails
      if (this.getHalfpipeAtZ(z)) continue;
      if (this.isNearAnyRampOrRail(z)) continue;

      const cx = this.getTrackCenterX(z);
      const side = seededRand(seed + 1) > 0.5 ? 1 : -1;
      const typeRoll = seededRand(seed + 3);

      let type: ObstacleDef['type'];
      if (!this.endlessMode && cfg.level <= 2) {
        type = typeRoll < 0.36 ? 'stump' : typeRoll < 0.72 ? 'snow_mound' : 'log_jam';
      } else if (typeRoll < 0.25) {
        type = 'stump';
      } else if (typeRoll < 0.52) {
        type = 'log_jam';
      } else if (typeRoll < 0.78) {
        type = 'snow_mound';
      } else if (typeRoll < 0.9) {
        type = 'rock';
      } else {
        type = 'pine';
      }

      const minOffset = type === 'stump' ? 1.1 : type === 'log_jam' || type === 'snow_mound' ? 1.4 : 2.8;
      const laneX = cx + side * (minOffset + seededRand(seed + 2) * 6.2);
      const sc =
        type === 'stump'
          ? 0.85 + seededRand(seed + 4) * 0.3
          : type === 'log_jam'
            ? 0.88 + seededRand(seed + 4) * 0.28
            : type === 'snow_mound'
              ? 0.85 + seededRand(seed + 4) * 0.32
              : type === 'pine'
                ? 0.78 + seededRand(seed + 4) * 0.36
                : 0.72 + seededRand(seed + 4) * 0.42;

      const yaw =
        type === 'log_jam'
          ? (seededRand(seed + 5) - 0.5) * 0.55
          : seededRand(seed + 5) * Math.PI * 2;

      const halfWidth =
        type === 'stump'
          ? 0.92 * sc
          : type === 'log_jam'
            ? 1.55 * sc
            : type === 'snow_mound'
              ? 1.38 * sc
              : type === 'pine'
                ? 1.1 * sc
                : 1.2 * sc;
      const halfDepth =
        type === 'stump'
          ? 0.88 * sc
          : type === 'log_jam'
            ? 0.82 * sc
            : type === 'snow_mound'
              ? 1.12 * sc
              : type === 'pine'
                ? 1.1 * sc
                : 1.15 * sc;
      const clearHeight =
        type === 'stump'
          ? 0.68 * sc
          : type === 'log_jam'
            ? 0.88 * sc
            : type === 'snow_mound'
              ? 0.96 * sc
              : type === 'pine'
                ? 2.8 * sc
                : 1.45 * sc;

      this.obstacles.push({
        id: this.nextObsId++,
        type,
        x: laneX,
        z,
        radius: Math.max(halfWidth, halfDepth),
        halfWidth,
        halfDepth,
        clearHeight,
        scale: sc,
        yaw,
      });

      if (cfg.obstacleDensity > 0.34 && seededRand(seed + 9) < (cfg.obstacleDensity - 0.28) * 0.76) {
        const secondRoll = seededRand(seed + 11);
        const secondType: ObstacleDef['type'] = secondRoll < 0.36 ? 'stump' : secondRoll < 0.7 ? 'snow_mound' : 'log_jam';
        const sc2 = 0.85 + seededRand(seed + 12) * 0.24;
        const x2 = cx - side * (4.2 + seededRand(seed + 10) * 4.6);
        this.obstacles.push({
          id: this.nextObsId++,
          type: secondType,
          x: x2,
          z: z - 4.8,
          radius: secondType === 'stump' ? 0.9 * sc2 : secondType === 'log_jam' ? 1.5 * sc2 : 1.35 * sc2,
          halfWidth: secondType === 'stump' ? 0.9 * sc2 : secondType === 'log_jam' ? 1.5 * sc2 : 1.35 * sc2,
          halfDepth: secondType === 'stump' ? 0.86 * sc2 : secondType === 'log_jam' ? 0.8 * sc2 : 1.1 * sc2,
          clearHeight: secondType === 'stump' ? 0.66 * sc2 : secondType === 'log_jam' ? 0.85 * sc2 : 0.94 * sc2,
          scale: sc2,
          yaw: secondType === 'log_jam' ? (seededRand(seed + 13) - 0.5) * 0.5 : seededRand(seed + 13) * Math.PI * 2,
        });
      }
    }

    // Stream glossy glacier ice patches ahead to targetZ
    while (this.nextIceZ > targetZ) {
      const z = this.nextIceZ;
      const cfg = this.getConfigAtZ(z);
      const effIce = Math.max(0.28, cfg.iceDensity);
      const stepZ = Math.max(26, 62 - effIce * 28);
      this.nextIceZ -= stepZ;

      const seed = this.levelSeed + Math.round(-z) * 53 + 7;
      if (seededRand(seed) > 0.36 + effIce * 0.54) continue;
      if (this.getHalfpipeAtZ(z)) continue;
      if (this.isNearAnyRampOrRail(z)) continue;

      const cx = this.getTrackCenterX(z);
      const x = cx + (seededRand(seed + 1) - 0.5) * 10.5;
      this.icePatches.push({
        id: this.nextIceId++,
        x,
        z,
        radiusX: 2.8 + seededRand(seed + 2) * 1.9,
        radiusZ: 5.8 + seededRand(seed + 3) * 4.5,
      });
    }

    // Stream natural backcountry Wind Lips (snowdrift mini-kickers along sides & mid-slope)
    while (this.nextWindLipZ > targetZ) {
      const zLip = this.nextWindLipZ;
      const seed = this.levelSeed + Math.round(-zLip) * 71 + 19;
      this.nextWindLipZ -= 42 + seededRand(seed) * 26;

      if (this.getHalfpipeAtZ(zLip)) continue;
      if (this.isNearAnyRampOrRail(zLip)) continue;
      if (seededRand(seed + 1) > 0.72) continue;

      const cx = this.getTrackCenterX(zLip);
      const sideBias = seededRand(seed + 2) > 0.5 ? 1 : -1;
      // Place wind lips either along the snowy flanks or slightly off-center mid-slope
      const flankMode = seededRand(seed + 3) < 0.65;
      const offset = flankMode
        ? sideBias * (5.2 + seededRand(seed + 4) * 3.8)
        : sideBias * (1.2 + seededRand(seed + 4) * 3.0);
      const lipLen = 7.5 + seededRand(seed + 5) * 2.5;
      this.windLips.push({
        id: this.nextWindLipId++,
        x: cx + offset,
        zStart: zLip + lipLen,
        zLip,
        halfWidth: 2.6 + seededRand(seed + 6) * 1.2,
        height: 1.45 + seededRand(seed + 7) * 0.65,
        sideBias,
      });
    }
  }

  private isNearAnyRampOrRail(z: number): boolean {
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (z <= r.zStart + 6 && z >= r.zLip - 16) return true;
    }
    for (let i = 0; i < this.rails.length; i++) {
      const rail = this.rails[i];
      if (z <= rail.zStart + 5 && z >= rail.zEnd - 5) return true;
    }
    return false;
  }

  public checkObstacleCollision(x: number, y: number, z: number): ObstacleDef | null {
    for (let i = 0; i < this.obstacles.length; i++) {
      const ob = this.obstacles[i];
      const dz = z - ob.z;
      if (Math.abs(dz) > ob.halfDepth + 0.55) continue;
      const dx = x - ob.x;
      if (Math.abs(dx) > ob.halfWidth + 0.42) continue;

      const nx = dx / (ob.halfWidth + 0.38);
      const nz = dz / (ob.halfDepth + 0.42);
      if (nx * nx + nz * nz <= 1.0) {
        const groundY = this.getBaseSlopeHeight(ob.x, ob.z);
        if (y < groundY + ob.clearHeight) {
          return ob;
        }
      }
    }
    return null;
  }

  /**
   * Detects when an airborne rider cleanly bunny-hops over a hidden stump, log jam, or snow mound.
   */
  public checkObstacleHopOver(x: number, y: number, z: number): ObstacleDef | null {
    for (let i = 0; i < this.obstacles.length; i++) {
      const ob = this.obstacles[i];
      if (ob.type !== 'log_jam' && ob.type !== 'snow_mound' && ob.type !== 'stump') continue;
      const dz = Math.abs(z - ob.z);
      if (dz > ob.halfDepth + 0.65) continue;
      const dx = Math.abs(x - ob.x);
      if (dx > ob.halfWidth + 0.55) continue;
      const groundY = this.getBaseSlopeHeight(ob.x, ob.z);
      const heightAbove = y - groundY;
      if (heightAbove >= ob.clearHeight && heightAbove <= ob.clearHeight + 3.4) {
        return ob;
      }
    }
    return null;
  }

  public getWindLipAt(x: number, z: number): WindLipDef | null {
    for (let i = 0; i < this.windLips.length; i++) {
      const wl = this.windLips[i];
      if (z <= wl.zStart + 0.8 && z >= wl.zLip - 2.2 && Math.abs(x - wl.x) <= wl.halfWidth + 0.8) {
        return wl;
      }
    }
    return null;
  }

  public getWindLipElevation(x: number, z: number): number {
    let maxElev = 0;
    for (let i = 0; i < this.windLips.length; i++) {
      const wl = this.windLips[i];
      if (z > wl.zStart || z < wl.zLip - 2.2) continue;
      const dx = Math.abs(x - wl.x);
      if (dx > wl.halfWidth + 1.6) continue;

      let lateral = 1.0;
      if (dx > wl.halfWidth - 0.6) {
        const tLat = (dx - (wl.halfWidth - 0.6)) / 2.2;
        lateral = Math.max(0, 1 - tLat * tLat);
      }

      let elev = 0;
      if (z >= wl.zLip) {
        const u = (wl.zStart - z) / Math.max(0.1, wl.zStart - wl.zLip);
        elev = wl.height * (u * u) * lateral;
      } else {
        const d = (wl.zLip - z) / 2.2;
        elev = wl.height * Math.max(0, 1 - d * d) * lateral;
      }
      if (elev > maxElev) maxElev = elev;
    }
    return maxElev;
  }

  public isOnIce(x: number, z: number): boolean {
    for (let i = 0; i < this.icePatches.length; i++) {
      const patch = this.icePatches[i];
      const nx = (x - patch.x) / patch.radiusX;
      const nz = (z - patch.z) / patch.radiusZ;
      if (nx * nx + nz * nz <= 1.0) return true;
    }
    return false;
  }

  public getTrackCenterX(z: number): number {
    if (this.halfpipeJamMode) return 0;
    const phase = (this.levelSeed % 100) * 0.06;
    return Math.sin(z * 0.0115 + phase) * 8.5 + Math.sin(z * 0.0047 + 1.1 + phase * 0.5) * 5.0;
  }

  public getRampAt(x: number, z: number): RampDef | null {
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (z <= r.zStart + 1 && z >= r.zLip - 2.5 && Math.abs(x - r.centerX) <= r.halfWidth + 1.2) {
        return r;
      }
    }
    return null;
  }

  public getUpcomingRamp(z: number): RampDef | null {
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (r.zLip <= z + 2 && r.zLip >= z - 85) {
        return r;
      }
    }
    return null;
  }

  public getRailAtZ(z: number, nearX?: number): RailDef | null {
    let best: RailDef | null = null;
    let bestDx = Infinity;
    for (let i = 0; i < this.rails.length; i++) {
      const rail = this.rails[i];
      if (z <= rail.zStart + 1.1 && z >= rail.zEnd - 0.6) {
        if (nearX === undefined) return rail;
        const span = Math.max(0.001, rail.zStart - rail.zEnd);
        const t = Math.max(0, Math.min(1, (rail.zStart - z) / span));
        const rx = rail.startX + (rail.endX - rail.startX) * t;
        const dx = Math.abs(nearX - rx);
        if (dx < bestDx) {
          bestDx = dx;
          best = rail;
        }
      }
    }
    return best;
  }

  private getRailProfileOffset(style: RailStyle, t: number): number {
    if (style === 'down_kink') {
      // Elevated flat urban top deck dropping down a crisp kink
      return 0.56 * (1 - smoothstep(0.28, 0.52, t));
    }
    if (style === 'flat_down_flat' || style === 'kink_box') {
      // Double-kink urban street rail / flat-down-flat jib box: high flat -> steep drop -> lower flat
      return 0.68 * (1 - smoothstep(0.22, 0.42, t)) + 0.14 * (1 - smoothstep(0.68, 0.85, t));
    }
    if (style === 'rainbow') {
      // Arched urban rainbow jib rail
      return Math.sin(t * Math.PI) * 1.12;
    }
    if (style === 'stepped') {
      // Stepped urban ledge-rail with a mid-rail drop transition
      return t < 0.46 ? 0.5 : 0.5 * (1 - smoothstep(0.46, 0.58, t));
    }
    return 0;
  }

  public sampleRail(rail: RailDef, z: number): RailSample {
    const span = Math.max(0.001, rail.zStart - rail.zEnd);
    const t = Math.max(0, Math.min(1, (rail.zStart - z) / span));
    const x = rail.startX + (rail.endX - rail.startX) * t;
    const profileY = this.getRailProfileOffset(rail.style, t);
    const y = this.getBaseSlopeHeight(x, z) + rail.heightAboveGround + profileY;

    const eps = 0.6;
    const zNext = Math.max(rail.zEnd, z - eps);
    const tNext = Math.max(0, Math.min(1, (rail.zStart - zNext) / span));
    const xNext = rail.startX + (rail.endX - rail.startX) * tNext;
    const profileYNext = this.getRailProfileOffset(rail.style, tNext);
    const yNext = this.getBaseSlopeHeight(xNext, zNext) + rail.heightAboveGround + profileYNext;

    const dz = z - zNext;
    const dy = yNext - y;
    const dx = xNext - x;
    const slopePitch = dz > 0.01 ? Math.atan2(dy, dz) : -this.slopeGrade;
    const headingYaw = dz > 0.01 ? Math.atan2(-dx, dz) : 0;

    return { x, y, z, slopePitch, headingYaw, t };
  }

  public getRampElevation(x: number, z: number): number {
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (z > r.zStart || z < r.zLip - 3.2) continue;
      const dx = Math.abs(x - r.centerX);
      if (dx > r.halfWidth + 2.2) continue;

      let lateral = 1.0;
      if (dx > r.halfWidth - 1.0) {
        const tLat = (dx - (r.halfWidth - 1.0)) / 3.2;
        lateral = Math.max(0, 1 - tLat * tLat);
      }

      if (z >= r.zLip) {
        const u = (r.zStart - z) / (r.zStart - r.zLip);
        return r.height * (u * u) * lateral;
      } else {
        const d = (r.zLip - z) / 3.2;
        return r.height * Math.max(0, 1 - d * d) * lateral;
      }
    }
    return 0;
  }

  public getHalfpipeAtZ(z: number): HalfpipeDef | null {
    for (let i = 0; i < this.halfpipes.length; i++) {
      const hp = this.halfpipes[i];
      if (z <= hp.zStart && z >= hp.zEnd) {
        return hp;
      }
    }
    return null;
  }

  public getUpcomingHalfpipe(z: number): HalfpipeDef | null {
    for (let i = 0; i < this.halfpipes.length; i++) {
      const hp = this.halfpipes[i];
      if (hp.zStart < z && hp.zStart >= z - 22) {
        return hp;
      }
    }
    return null;
  }

  public getHalfpipeBlend(hp: HalfpipeDef, z: number): number {
    if (z > hp.zStart || z < hp.zEnd) return 0;
    if (this.halfpipeJamMode) return 1;
    const inBlend = smoothstep(0, 10.0, hp.zStart - z);
    const outBlend = smoothstep(0, 10.0, z - hp.zEnd);
    return Math.min(inBlend, outBlend);
  }

  public getHalfpipeInfo(x: number, z: number): HalfpipeInfo | null {
    const hp = this.getHalfpipeAtZ(z);
    if (!hp) return null;
    const blend = this.getHalfpipeBlend(hp, z);
    if (blend <= 0.02) return null;

    const centerX = this.getTrackCenterX(z);
    const localX = x - centerX;
    const absX = Math.abs(localX);
    const lipDist = hp.flatHalfWidth + hp.wallWidth;
    const wallProgress = Math.max(0, Math.min(1, (absX - hp.flatHalfWidth) / hp.wallWidth));
    const wallSide = absX > hp.flatHalfWidth + 0.15 ? Math.sign(localX) : 0;
    const nearLip = blend >= 0.65 && wallProgress >= 0.72;

    return {
      hp,
      centerX,
      localX,
      blend,
      lipDist,
      wallProgress,
      wallSide,
      nearLip,
    };
  }

  public getHalfpipeElevation(x: number, z: number): { elev: number; blend: number; wallProgress: number } {
    const hp = this.getHalfpipeAtZ(z);
    if (!hp) return { elev: 0, blend: 0, wallProgress: 0 };
    const blend = this.getHalfpipeBlend(hp, z);
    if (blend <= 0) return { elev: 0, blend: 0, wallProgress: 0 };

    const cx = this.getTrackCenterX(z);
    const absX = Math.abs(x - cx);
    const lipDist = hp.flatHalfWidth + hp.wallWidth;
    const deckOuter = lipDist + hp.deckWidth;
    const bankOuter = deckOuter + 6.0;

    if (absX <= hp.flatHalfWidth) {
      return { elev: 0, blend, wallProgress: 0 };
    }
    if (absX <= lipDist) {
      const u = (absX - hp.flatHalfWidth) / hp.wallWidth;
      const wallExp = this.halfpipeJamMode ? 2.55 : 2.25;
      const elev = hp.wallHeight * Math.pow(u, wallExp) * blend;
      return { elev, blend, wallProgress: u };
    }
    if (absX <= deckOuter) {
      return { elev: hp.wallHeight * blend, blend, wallProgress: 1 };
    }
    if (absX <= bankOuter) {
      const tOut = 1 - smoothstep(deckOuter, bankOuter, absX);
      return { elev: hp.wallHeight * tOut * blend, blend, wallProgress: 0 };
    }
    return { elev: 0, blend, wallProgress: 0 };
  }

  public getBaseSlopeHeight(x: number, z: number): number {
    const cx = this.getTrackCenterX(z);
    const dx = Math.abs(x - cx);
    const downhill = z * this.slopeGrade;
    // Dramatic, well-paced alpine cliff step-downs in Avalanche Chase mode:
    // Crisp stepped ledges every ~84m with a readable crest and steep drop-off into a fast runout
    let cliffDrops = 0;
    if (this.avalancheChaseMode && z < -28) {
      const dist = -z - 28;
      const cliffPeriod = 84;
      const cliffIdx = Math.floor(dist / cliffPeriod);
      const localPhase = (dist % cliffPeriod) / cliffPeriod; // 0..1 within each cliff cycle
      // Cumulative stepped drop: smooth plateau -> brief lip crest -> crisp cliff drop -> fast landing chute
      const dropDepth = 6.2;
      const stepDrop = smoothstep(0.42, 0.62, localPhase) * dropDepth;
      const lipCrest = Math.exp(-Math.pow((localPhase - 0.37) / 0.08, 2)) * 1.25;
      cliffDrops = -cliffIdx * dropDepth - stepDrop + lipCrest + Math.sin(z * 0.048) * 0.85;
    }
    const undulation = this.halfpipeJamMode
      ? 0
      : Math.sin(z * 0.032) * 0.85 + Math.cos(z * 0.017) * 0.65 + cliffDrops;

    const hpSample = this.getHalfpipeElevation(x, z);
    const nonPipe = 1 - hpSample.blend;

    const trackHalf = this.avalancheChaseMode ? 11.4 : TRACK_HALF_WIDTH;
    let bank = 0;
    if (dx > trackHalf) {
      const over = dx - trackHalf;
      if (this.avalancheChaseMode) {
        // Towering treacherous rocky cliff walls framing the steep alpine chute
        bank = over * 0.68 + Math.min(over, 16) * over * 0.024;
        if (over > 1.8) {
          bank +=
            Math.sin(z * 0.085 + x * 0.17) * 2.15 +
            Math.cos(z * 0.048 - x * 0.13) * 1.65;
        }
      } else {
        bank = over * 0.28 + Math.min(over, 12) * over * 0.0085;
        if (over > 3) {
          bank +=
            Math.sin(z * 0.055 + x * 0.11) * 1.15 +
            Math.cos(z * 0.032 - x * 0.08) * 0.95;
        }
      }
      bank *= dx > 16.5 ? 1 : nonPipe;
    } else {
      bank = dx * dx * 0.006 * nonPipe;
    }

    return downhill + undulation * (0.35 + 0.65 * nonPipe) + bank + hpSample.elev;
  }

  public getHeight(x: number, z: number): number {
    return this.getBaseSlopeHeight(x, z) + this.getRampElevation(x, z) + this.getWindLipElevation(x, z);
  }

  public getNormal(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    const eps = 0.35;
    const hL = this.getHeight(x - eps, z);
    const hR = this.getHeight(x + eps, z);
    const hF = this.getHeight(x, z - eps);
    const hB = this.getHeight(x, z + eps);
    out.set(hL - hR, 2 * eps, hF - hB).normalize();
    return out;
  }

  public update(playerZ: number): void {
    if (this.halfpipeJamMode) {
      // Continuous sculpted superpipe needs no random feature streaming
    } else if (this.endlessMode) {
      if (playerZ < this.nextFeatureZ + 480) {
        this.streamAheadTo(playerZ - 750);
      }
      this.pruneBehind(playerZ + 140);
    } else if (playerZ < this.nextFeatureZ + 450) {
      this.generateFeaturesUpTo(playerZ - 1000);
    }

    const headChunk = Math.floor(-playerZ / CHUNK_LEN) - 1;
    if (headChunk === this.lastHeadChunk && this.chunks.length === CHUNK_COUNT) {
      return;
    }
    this.lastHeadChunk = headChunk;

    if (this.chunks.length === 0) {
      this.rebuildAllChunks(headChunk);
      return;
    }

    const neededMin = headChunk;
    const neededMax = headChunk + CHUNK_COUNT - 1;
    for (const c of this.chunks) {
      if (c.index < neededMin || c.index > neededMax) {
        for (let idx = neededMin; idx <= neededMax; idx++) {
          if (!this.chunks.some((other) => other.index === idx)) {
            this.populateChunk(c, idx);
            break;
          }
        }
      }
    }
  }

  private rebuildAllChunks(startIndex: number): void {
    for (const c of this.chunks) {
      this.group.remove(c.root);
      c.mesh.geometry.dispose();
    }
    this.chunks = [];
    for (let i = 0; i < CHUNK_COUNT; i++) {
      const root = new THREE.Group();
      const geom = new THREE.BufferGeometry();
      const mesh = new THREE.Mesh(geom, this.snowMaterial);
      mesh.receiveShadow = true;
      const props = new THREE.Group();
      root.add(mesh);
      root.add(props);
      this.group.add(root);
      const chunk = { index: startIndex + i, root, mesh, props };
      this.chunks.push(chunk);
      this.populateChunk(chunk, startIndex + i);
    }
  }

  private populateChunk(
    chunk: { index: number; root: THREE.Group; mesh: THREE.Mesh; props: THREE.Group },
    index: number
  ): void {
    chunk.index = index;
    const zTop = -index * CHUNK_LEN;
    const zBot = -(index + 1) * CHUNK_LEN;

    const cols = SEG_X + 1;
    const rows = SEG_Z + 1;
    const positions = new Float32Array(cols * rows * 3);
    const uvs = new Float32Array(cols * rows * 2);
    const colors = new Float32Array(cols * rows * 3);
    const indices: number[] = [];

    const colSnow = new THREE.Color(0xfaffff);
    const colTrack = new THREE.Color(0xdcf0ff);
    const colRamp = new THREE.Color(0xbef2ff);
    const colPipeFloor = new THREE.Color(0xf4fbff);
    const colPipeWall = new THREE.Color(0x78dcff);
    const colWall = new THREE.Color(0x9ec2e6);
    const tmpCol = new THREE.Color();

    for (let r = 0; r < rows; r++) {
      const tz = r / SEG_Z;
      const z = zTop + (zBot - zTop) * tz;
      const cx = this.getTrackCenterX(z);
      for (let c = 0; c < cols; c++) {
        const tx = c / SEG_X;
        const localX = (tx - 0.5) * 2 * MESH_HALF_WIDTH;
        const x = cx + localX;
        const y = this.getHeight(x, z);
        const rampH = this.getRampElevation(x, z);
        const hpSample = this.getHalfpipeElevation(x, z);

        const vi = r * cols + c;
        positions[vi * 3] = x;
        positions[vi * 3 + 1] = y;
        positions[vi * 3 + 2] = z;

        uvs[vi * 2] = localX * 0.085;
        uvs[vi * 2 + 1] = z * 0.085;

        const absDx = Math.abs(localX);
        const trackHalf = this.avalancheChaseMode ? 11.4 : TRACK_HALF_WIDTH;
        if (rampH > 0.25) {
          tmpCol.copy(colRamp).lerp(new THREE.Color(0xffffff), Math.min(1, rampH / 3.8));
        } else if (hpSample.blend > 0.12 && hpSample.wallProgress > 0.04) {
          tmpCol.copy(colPipeFloor).lerp(colPipeWall, Math.min(1, hpSample.wallProgress * 0.92) * hpSample.blend);
        } else if (absDx < trackHalf * 0.78) {
          tmpCol.copy(colSnow);
        } else if (absDx < trackHalf + 1.8) {
          tmpCol.copy(colTrack);
        } else if (this.avalancheChaseMode) {
          // Dramatic exposed dark-slate granite cliffs with snow-dusted ridges
          const cliffBlend = Math.min(1, (absDx - (trackHalf + 1.8)) / 8.5);
          tmpCol.copy(colWall).lerp(new THREE.Color(0x3a4d66), cliffBlend * 0.82);
        } else {
          tmpCol.copy(colWall);
        }
        colors[vi * 3] = tmpCol.r;
        colors[vi * 3 + 1] = tmpCol.g;
        colors[vi * 3 + 2] = tmpCol.b;
      }
    }

    for (let r = 0; r < SEG_Z; r++) {
      for (let c = 0; c < SEG_X; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        indices.push(a, b, d);
        indices.push(b, e, d);
      }
    }

    const oldGeom = chunk.mesh.geometry;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();
    chunk.mesh.geometry = geom;
    oldGeom.dispose();

    while (chunk.props.children.length > 0) {
      chunk.props.remove(chunk.props.children[0]);
    }

    // Flank pine trees & craggy rocks framing the alpine run (heavy granite cliffs in Avalanche Chase)
    for (let side = -1; side <= 1; side += 2) {
      const flankCount = this.avalancheChaseMode ? 7 : 5;
      for (let k = 0; k < flankCount; k++) {
        const seed = index * 97 + (side > 0 ? 41 : 13) + k * 7 + (this.levelSeed % 29);
        const z = zTop - seededRand(seed) * CHUNK_LEN;
        const cx = this.getTrackCenterX(z);
        const hp = this.getHalfpipeAtZ(z);
        const minFlank = hp
          ? hp.flatHalfWidth + hp.wallWidth + hp.deckWidth + 4.2
          : this.avalancheChaseMode
            ? 12.2
            : TRACK_HALF_WIDTH + 1.8;
        const offset = minFlank + seededRand(seed + 1) * (this.avalancheChaseMode ? 12.5 : 18.0);
        const x = cx + side * offset;
        const y = this.getBaseSlopeHeight(x, z) - 0.35;

        const preferRock = this.avalancheChaseMode ? seededRand(seed + 2) < 0.72 : seededRand(seed + 2) <= 0.22;
        if (!preferRock && this.assets.pineModel) {
          const tree = this.assets.pineModel.clone();
          const sc = 0.85 + seededRand(seed + 3) * 0.85;
          tree.scale.setScalar(sc);
          tree.position.set(x, y, z);
          tree.rotation.y = seededRand(seed + 4) * Math.PI * 2;
          chunk.props.add(tree);
        } else if (this.assets.rockModel) {
          const rock = this.assets.rockModel.clone();
          const sc = this.avalancheChaseMode
            ? 1.45 + seededRand(seed + 5) * 1.85
            : 0.8 + seededRand(seed + 5) * 1.15;
          rock.scale.setScalar(sc);
          rock.position.set(x, y, z);
          rock.rotation.y = seededRand(seed + 6) * Math.PI * 2;
          chunk.props.add(rock);
        }
      }
    }

    // In-track backcountry obstacles (log jams, snow mounds, boulders & pine clusters)
    const upVec = new THREE.Vector3(0, 1, 0);
    for (const ob of this.obstacles) {
      if (ob.z <= zTop && ob.z > zBot) {
        const y = this.getBaseSlopeHeight(ob.x, ob.z) - 0.14;
        if (ob.type === 'stump') {
          const stumpGroup = new THREE.Group();
          const barkGeom = new THREE.CylinderGeometry(0.46, 0.64, 0.62, 8);
          const barkMesh = new THREE.Mesh(barkGeom, this.stumpBarkMaterial);
          barkMesh.position.y = 0.28;
          barkMesh.castShadow = true;
          barkMesh.receiveShadow = true;
          stumpGroup.add(barkMesh);

          const cutGeom = new THREE.CylinderGeometry(0.44, 0.46, 0.05, 8);
          const cutMesh = new THREE.Mesh(cutGeom, this.stumpWoodMaterial);
          cutMesh.position.y = 0.59;
          cutMesh.receiveShadow = true;
          stumpGroup.add(cutMesh);

          // Snow dusting cap partially camouflaging the stump on the slope
          const snowCapGeom = new THREE.SphereGeometry(0.42, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
          const snowCap = new THREE.Mesh(snowCapGeom, this.stumpSnowMaterial);
          snowCap.scale.set(1.12, 0.34, 0.96);
          snowCap.position.set(0.08, 0.58, -0.05);
          snowCap.receiveShadow = true;
          stumpGroup.add(snowCap);

          stumpGroup.scale.setScalar(ob.scale);
          stumpGroup.position.set(ob.x, y, ob.z);
          const normal = this.getNormal(ob.x, ob.z);
          const qSlope = new THREE.Quaternion().setFromUnitVectors(upVec, normal);
          const qYaw = new THREE.Quaternion().setFromAxisAngle(upVec, ob.yaw);
          stumpGroup.quaternion.copy(qSlope).multiply(qYaw);
          chunk.props.add(stumpGroup);
        } else if (ob.type === 'log_jam' && this.assets.logJamModel) {
          const log = this.assets.logJamModel.clone();
          log.scale.setScalar(ob.scale);
          log.position.set(ob.x, y, ob.z);
          const normal = this.getNormal(ob.x, ob.z);
          const qSlope = new THREE.Quaternion().setFromUnitVectors(upVec, normal);
          const qYaw = new THREE.Quaternion().setFromAxisAngle(upVec, ob.yaw);
          log.quaternion.copy(qSlope).multiply(qYaw);
          chunk.props.add(log);
        } else if (ob.type === 'snow_mound' && this.assets.snowMoundModel) {
          const mound = this.assets.snowMoundModel.clone();
          mound.scale.setScalar(ob.scale);
          mound.position.set(ob.x, y - 0.04, ob.z);
          const normal = this.getNormal(ob.x, ob.z);
          const qSlope = new THREE.Quaternion().setFromUnitVectors(upVec, normal);
          const qYaw = new THREE.Quaternion().setFromAxisAngle(upVec, ob.yaw);
          mound.quaternion.copy(qSlope).multiply(qYaw);
          chunk.props.add(mound);
        } else if (ob.type === 'pine' && this.assets.pineModel) {
          const tree = this.assets.pineModel.clone();
          tree.scale.setScalar(ob.scale);
          tree.position.set(ob.x, y, ob.z);
          tree.rotation.y = ob.yaw;
          chunk.props.add(tree);
        } else if (this.assets.rockModel) {
          const rock = this.assets.rockModel.clone();
          rock.scale.setScalar(ob.scale);
          rock.position.set(ob.x, y, ob.z);
          rock.rotation.y = ob.yaw;
          chunk.props.add(rock);
        }
      }
    }

    // Glossy, reflective blue-white glacier ice sheets with frost rim
    for (const patch of this.icePatches) {
      if (patch.z <= zTop && patch.z > zBot) {
        const y = this.getBaseSlopeHeight(patch.x, patch.z) + 0.085;
        const normal = this.getNormal(patch.x, patch.z);
        const qNorm = new THREE.Quaternion().setFromUnitVectors(upVec, normal);

        const iceGeom = new THREE.CircleGeometry(1, 20);
        iceGeom.rotateX(-Math.PI / 2);
        const iceMesh = new THREE.Mesh(iceGeom, this.icePatchMaterial);
        iceMesh.position.set(patch.x, y, patch.z);
        iceMesh.quaternion.copy(qNorm);
        iceMesh.scale.set(patch.radiusX, 1, patch.radiusZ);
        iceMesh.receiveShadow = true;
        chunk.props.add(iceMesh);

        const rimGeom = new THREE.RingGeometry(0.88, 1.04, 20);
        rimGeom.rotateX(-Math.PI / 2);
        const rimMesh = new THREE.Mesh(rimGeom, this.iceRimMaterial);
        rimMesh.position.set(patch.x, y + 0.015, patch.z);
        rimMesh.quaternion.copy(qNorm);
        rimMesh.scale.set(patch.radiusX, 1, patch.radiusZ);
        chunk.props.add(rimMesh);
      }
    }

    // Natural wind-carved snowdrift Wind Lips (unexpected backcountry mini-kickers)
    for (const wl of this.windLips) {
      if (wl.zLip <= zTop && wl.zLip > zBot) {
        const lipY = this.getHeight(wl.x, wl.zLip + 0.2);
        const crestGeom = new THREE.CylinderGeometry(0.22, 0.42, wl.halfWidth * 1.85, 8);
        crestGeom.rotateZ(Math.PI / 2);
        const crestMesh = new THREE.Mesh(crestGeom, this.windLipCrestMaterial);
        crestMesh.position.set(wl.x, lipY - 0.06, wl.zLip + 0.25);
        crestMesh.rotation.x = 0.24;
        crestMesh.rotation.y = wl.sideBias * 0.14;
        crestMesh.receiveShadow = true;
        crestMesh.castShadow = true;
        chunk.props.add(crestMesh);
      }
    }

    // Ramp lips & gates (upgraded with illuminated neon jump gate arches on Night Runs)
    for (const r of this.ramps) {
      if (r.zLip <= zTop && r.zLip > zBot) {
        const lipY = this.getHeight(r.centerX, r.zLip + 0.15);
        const barGeom = new THREE.BoxGeometry(r.halfWidth * 1.85, 0.24, 0.75);
        const bar = new THREE.Mesh(barGeom, this.rampLipMaterial);
        bar.position.set(r.centerX, lipY + 0.04, r.zLip + 0.35);
        bar.rotation.x = 0.32;
        chunk.props.add(bar);

        if (this.nightMode) {
          chunk.props.add(this.buildNeonJumpGate(r, lipY));
        } else if (this.assets.gateModel) {
          const leftGate = this.assets.gateModel.clone();
          const lx = r.centerX - r.halfWidth + 0.3;
          leftGate.position.set(lx, this.getHeight(lx, r.zLip + 0.5) - 0.15, r.zLip + 0.5);
          leftGate.rotation.y = Math.PI;
          chunk.props.add(leftGate);

          const rightGate = this.assets.gateModel.clone();
          const rx = r.centerX + r.halfWidth - 0.3;
          rightGate.position.set(rx, this.getHeight(rx, r.zLip + 0.5) - 0.15, r.zLip + 0.5);
          chunk.props.add(rightGate);
        }
      }
    }

    // Collectible glowing flare sticks along the dark slope during Night Runs
    if (this.nightMode) {
      for (const fl of this.flarePickups) {
        if (!fl.collected && fl.z <= zTop && fl.z > zBot) {
          const flMesh = this.buildFlarePickupMesh(fl);
          this.flareMeshById.set(fl.id, flMesh);
          chunk.props.add(flMesh);
        }
      }
    }

    // Grindable steel park rails
    for (const rail of this.rails) {
      if (rail.zStart <= zTop && rail.zStart > zBot) {
        chunk.props.add(this.buildRailMesh(rail));
      }
    }

    // Halfpipe coping rails & pylons
    for (const hp of this.halfpipes) {
      if (hp.zEnd < zTop && hp.zStart > zBot) {
        chunk.props.add(this.buildHalfpipeChunkProps(hp, zTop, zBot));
      }
    }

    // Glowing Neon Stunt Challenge Gates (visible on all runs, extra vibrant on Starry Night)
    for (const ch of this.stuntChallenges) {
      if (ch.z <= zTop && ch.z > zBot) {
        chunk.props.add(this.buildChallengeGate(ch));
      }
    }

    // Paired Neon Slalom Trick Gates along endless slopes
    if (this.endlessMode) {
      for (const gate of this.slalomGates) {
        if (gate.z <= zTop && gate.z > zBot) {
          chunk.props.add(this.buildSlalomGate(gate));
        }
      }
    }

    // Grand 3D Finish Line / Goal Gate at finishZ!
    if (this.finishZ <= zTop && this.finishZ > zBot) {
      chunk.props.add(this.buildFinishGate(this.finishZ));
    }
  }

  private buildSlalomGate(gate: SlalomGateDef): THREE.Group {
    const grp = new THREE.Group();
    const groundY = this.getBaseSlopeHeight(gate.centerX, gate.z);
    const halfSpan = gate.halfWidth;
    const poleH = 4.35;

    const existing = this.slalomGateVisuals.get(gate.id);
    const activeColor = gate.trickCleared ? 0xffca3a : gate.colorHex;
    const neonMat =
      existing?.neonMat ||
      new THREE.MeshStandardMaterial({
        color: activeColor,
        emissive: activeColor,
        emissiveIntensity: gate.triggered ? 3.5 : this.nightMode ? 2.9 : 2.35,
        roughness: 0.14,
        metalness: 0.08,
      });
    const beamMat =
      existing?.beamMat ||
      new THREE.MeshBasicMaterial({
        color: activeColor,
        transparent: true,
        opacity: gate.triggered ? 0.5 : this.nightMode ? 0.34 : 0.24,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    this.slalomGateVisuals.set(gate.id, { neonMat, beamMat });

    const poleGeom = new THREE.CylinderGeometry(0.11, 0.14, poleH, 8);
    const stripeGeom = new THREE.CylinderGeometry(0.145, 0.145, 0.42, 8);
    const baseGeom = new THREE.CylinderGeometry(0.32, 0.42, 0.28, 8);
    const flagGeom = new THREE.PlaneGeometry(1.15, 0.72);
    const crownGeom = new THREE.OctahedronGeometry(0.26, 0);

    // Paired slanted alpine slalom poles (angled slightly outward for unmistakable slalom silhouette)
    for (const sx of [-1, 1]) {
      const px = gate.centerX + sx * halfSpan;
      const py = this.getBaseSlopeHeight(px, gate.z);

      const poleGroup = new THREE.Group();
      poleGroup.position.set(px, py - 0.1, gate.z);
      poleGroup.rotation.z = -sx * 0.14;

      const base = new THREE.Mesh(baseGeom, this.neonArchFrameMaterial);
      base.position.y = 0.14;
      poleGroup.add(base);

      const pole = new THREE.Mesh(poleGeom, neonMat);
      pole.position.y = poleH * 0.5;
      poleGroup.add(pole);

      // Dark contrast slalom bands along pole
      for (const hFrac of [0.28, 0.56, 0.82]) {
        const band = new THREE.Mesh(stripeGeom, this.neonArchFrameMaterial);
        band.position.y = poleH * hFrac;
        poleGroup.add(band);
      }

      // Glowing neon pennant flag pointing inward
      const flag = new THREE.Mesh(flagGeom, neonMat);
      flag.position.set(-sx * 0.62, poleH - 0.68, 0);
      poleGroup.add(flag);

      // Glowing diamond beacon tip
      const crown = new THREE.Mesh(crownGeom, neonMat);
      crown.position.y = poleH + 0.18;
      poleGroup.add(crown);

      grp.add(poleGroup);
    }

    // Glowing snow-level laser threshold strip between the slalom poles
    const stripGeom = new THREE.PlaneGeometry(halfSpan * 2.0, 0.95);
    stripGeom.rotateX(-Math.PI / 2);
    const normal = this.getNormal(gate.centerX, gate.z);
    const strip = new THREE.Mesh(stripGeom, neonMat);
    strip.position.set(gate.centerX, groundY + 0.09, gate.z);
    strip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    grp.add(strip);

    // Low translucent laser ribbon between poles (open sky above so jumps/spins read cleanly)
    const ribbonGeom = new THREE.PlaneGeometry(halfSpan * 1.92, 1.55);
    const ribbon = new THREE.Mesh(ribbonGeom, beamMat);
    ribbon.position.set(gate.centerX, groundY + 1.05, gate.z);
    grp.add(ribbon);

    return grp;
  }

  private buildChallengeGate(ch: StuntChallengeDef): THREE.Group {
    const grp = new THREE.Group();
    const groundY = this.getBaseSlopeHeight(ch.centerX, ch.z);
    const halfSpan = ch.halfWidth;
    const archH = 10.2;

    const existingVis = this.challengeGateVisuals.get(ch.id);
    const tubeColor =
      ch.status === 'completed' ? 0xffca3a : ch.status === 'ready' ? 0x2ee59d : ch.colorHex;
    const tubeIntensity =
      ch.status === 'completed' ? 3.5 : ch.status === 'ready' ? 3.2 : this.nightMode ? 2.8 : 2.1;
    const curtainOpacity =
      ch.status === 'completed' ? 0.08 : ch.status === 'ready' ? 0.28 : ch.status === 'failed' ? 0.04 : this.nightMode ? 0.22 : 0.14;

    const tubeMat =
      existingVis?.tubeMat ||
      new THREE.MeshStandardMaterial({
        color: tubeColor,
        emissive: tubeColor,
        emissiveIntensity: tubeIntensity,
        roughness: 0.14,
        metalness: 0.06,
      });
    const curtainMat =
      existingVis?.curtainMat ||
      new THREE.MeshBasicMaterial({
        color: tubeColor,
        transparent: true,
        opacity: curtainOpacity,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    this.challengeGateVisuals.set(ch.id, { tubeMat, curtainMat });

    // Side pylons + twin glowing neon plasma tubes
    const pillarGeom = new THREE.CylinderGeometry(0.28, 0.36, archH, 8);
    const tubePillarGeom = new THREE.CylinderGeometry(0.14, 0.14, archH - 0.4, 8);
    const ringGeom = new THREE.TorusGeometry(0.55, 0.1, 8, 16);
    ringGeom.rotateX(Math.PI / 2);

    for (const sx of [-1, 1]) {
      const px = ch.centerX + sx * halfSpan;
      const py = this.getBaseSlopeHeight(px, ch.z);

      const pillar = new THREE.Mesh(pillarGeom, this.neonArchFrameMaterial);
      pillar.position.set(px, py + archH * 0.5 - 0.35, ch.z);
      grp.add(pillar);

      const tube = new THREE.Mesh(tubePillarGeom, tubeMat);
      tube.position.set(px - sx * 0.28, py + archH * 0.5 - 0.15, ch.z);
      grp.add(tube);

      const ring = new THREE.Mesh(ringGeom, tubeMat);
      ring.position.set(px, py + archH - 0.3, ch.z);
      grp.add(ring);
    }

    // Overhead dark truss + glowing double neon crossbar
    const topY = groundY + archH - 0.4;
    const beamGeom = new THREE.BoxGeometry(halfSpan * 2 + 0.9, 0.36, 0.48);
    const beam = new THREE.Mesh(beamGeom, this.neonArchFrameMaterial);
    beam.position.set(ch.centerX, topY, ch.z);
    grp.add(beam);

    const neonBarGeom = new THREE.CylinderGeometry(0.15, 0.15, halfSpan * 2 + 0.3, 8);
    neonBarGeom.rotateZ(Math.PI / 2);
    const barLower = new THREE.Mesh(neonBarGeom, tubeMat);
    barLower.position.set(ch.centerX, topY - 0.28, ch.z);
    grp.add(barLower);

    const barUpper = new THREE.Mesh(neonBarGeom, tubeMat);
    barUpper.position.set(ch.centerX, topY + 0.28, ch.z);
    grp.add(barUpper);

    // Overhead glowing holo-banner reading the required stunt (cached CanvasTexture per label)
    const texKey = `${ch.shortLabel}:${ch.accentHex}`;
    let bannerTex = this.challengeBannerTexCache.get(texKey);
    if (!bannerTex) {
      bannerTex = createChallengeBannerTexture(ch.shortLabel, ch.accentHex);
      this.challengeBannerTexCache.set(texKey, bannerTex);
    }
    const bannerMat = new THREE.MeshBasicMaterial({
      map: bannerTex,
      transparent: true,
      opacity: 0.96,
      side: THREE.DoubleSide,
    });
    const bannerGeom = new THREE.PlaneGeometry(halfSpan * 1.15, 2.25);
    const banner = new THREE.Mesh(bannerGeom, bannerMat);
    banner.position.set(ch.centerX, topY - 1.55, ch.z + 0.18);
    grp.add(banner);

    // Translucent additive neon gate curtain
    const curtainGeom = new THREE.PlaneGeometry(halfSpan * 1.92, archH - 2.6);
    const curtain = new THREE.Mesh(curtainGeom, curtainMat);
    curtain.position.set(ch.centerX, groundY + (archH - 2.6) * 0.5, ch.z);
    grp.add(curtain);

    // Glowing snow-level threshold strip
    const stripGeom = new THREE.PlaneGeometry(halfSpan * 1.95, 1.3);
    stripGeom.rotateX(-Math.PI / 2);
    const normal = this.getNormal(ch.centerX, ch.z);
    const strip = new THREE.Mesh(stripGeom, tubeMat);
    strip.position.set(ch.centerX, groundY + 0.09, ch.z);
    strip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    grp.add(strip);

    return grp;
  }

  private buildNeonJumpGate(r: RampDef, lipY: number): THREE.Group {
    const grp = new THREE.Group();
    const colorIdx = Math.abs(r.id) % this.neonTubeMaterials.length;
    const tubeMat = this.neonTubeMaterials[colorIdx];
    const curtainMat = this.neonCurtainMaterials[colorIdx];

    const halfSpan = r.halfWidth - 0.15;
    const archH = 5.4;
    const gateZ = r.zLip + 0.4;

    // Dark metallic side pylons
    const pillarGeom = new THREE.CylinderGeometry(0.22, 0.3, archH, 8);
    const tubePillarGeom = new THREE.CylinderGeometry(0.11, 0.11, archH - 0.35, 8);
    for (const sx of [-1, 1]) {
      const px = r.centerX + sx * halfSpan;
      const py = this.getHeight(px, gateZ);

      const pillar = new THREE.Mesh(pillarGeom, this.neonArchFrameMaterial);
      pillar.position.set(px, py + archH * 0.5 - 0.25, gateZ);
      grp.add(pillar);

      // Vertical inner glowing neon light tube
      const tube = new THREE.Mesh(tubePillarGeom, tubeMat);
      tube.position.set(px - sx * 0.22, py + archH * 0.5 - 0.1, gateZ);
      grp.add(tube);

      // Glowing crown beacon ring
      const ringGeom = new THREE.TorusGeometry(0.42, 0.08, 8, 16);
      ringGeom.rotateX(Math.PI / 2);
      const ring = new THREE.Mesh(ringGeom, tubeMat);
      ring.position.set(px, py + archH - 0.2, gateZ);
      grp.add(ring);
    }

    // Overhead dark truss + bright double neon light arch bar
    const topY = lipY + archH - 0.3;
    const beamGeom = new THREE.BoxGeometry(halfSpan * 2 + 0.6, 0.32, 0.42);
    const beam = new THREE.Mesh(beamGeom, this.neonArchFrameMaterial);
    beam.position.set(r.centerX, topY, gateZ);
    grp.add(beam);

    const neonBarGeom = new THREE.CylinderGeometry(0.13, 0.13, halfSpan * 2 + 0.2, 8);
    neonBarGeom.rotateZ(Math.PI / 2);
    const neonBar = new THREE.Mesh(neonBarGeom, tubeMat);
    neonBar.position.set(r.centerX, topY - 0.24, gateZ);
    grp.add(neonBar);

    const neonBarTop = new THREE.Mesh(neonBarGeom, tubeMat);
    neonBarTop.position.set(r.centerX, topY + 0.24, gateZ);
    grp.add(neonBarTop);

    // Subtle translucent additive light curtain through the gate opening
    const curtainGeom = new THREE.PlaneGeometry(halfSpan * 1.88, archH - 0.9);
    const curtain = new THREE.Mesh(curtainGeom, curtainMat);
    curtain.position.set(r.centerX, lipY + (archH - 0.9) * 0.5, gateZ);
    grp.add(curtain);

    return grp;
  }

  private buildFlarePickupMesh(fl: FlarePickupDef): THREE.Group {
    const grp = new THREE.Group();
    const groundY = this.getHeight(fl.x, fl.z);
    grp.position.set(fl.x, groundY, fl.z);

    // Upright glowing flare stick angled slightly forward for high visibility
    const stick = new THREE.Group();
    stick.position.y = 0.72;
    stick.rotation.z = 0.16;

    const bodyGeom = new THREE.CylinderGeometry(0.09, 0.08, 1.05, 8);
    const body = new THREE.Mesh(bodyGeom, this.flareStickBodyMaterial);
    stick.add(body);

    const capGeom = new THREE.CylinderGeometry(0.11, 0.11, 0.12, 8);
    const cap = new THREE.Mesh(capGeom, this.neonArchFrameMaterial);
    cap.position.y = 0.52;
    stick.add(cap);

    const flameGeom = new THREE.OctahedronGeometry(0.24, 1);
    const flame = new THREE.Mesh(flameGeom, this.flareStickFlameMaterial);
    flame.position.y = 0.74;
    flame.scale.set(0.85, 1.35, 0.85);
    stick.add(flame);

    grp.add(stick);

    // Glowing snow beacon ring around the base so pickups pop clearly in the dark
    const ringGeom = new THREE.RingGeometry(0.62, 0.88, 18);
    ringGeom.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeom, this.flareRingMaterial);
    ring.position.y = 0.09;
    grp.add(ring);

    // Vertical luminous light pillar beacon
    const beamGeom = new THREE.CylinderGeometry(0.06, 0.34, 3.2, 8, 1, true);
    const beam = new THREE.Mesh(beamGeom, this.flareRingMaterial);
    beam.position.y = 1.65;
    grp.add(beam);

    return grp;
  }

  private buildFinishGate(z: number): THREE.Group {
    const grp = new THREE.Group();
    const cx = this.getTrackCenterX(z);
    const groundY = this.getBaseSlopeHeight(cx, z);
    const halfSpan = 11.2;
    const archH = 7.4;

    // Left & right metallic truss towers
    const pillarGeom = new THREE.CylinderGeometry(0.38, 0.48, archH, 10);
    const leftPillar = new THREE.Mesh(pillarGeom, this.finishArchMaterial);
    leftPillar.position.set(cx - halfSpan, groundY + archH * 0.5 - 0.5, z);
    leftPillar.castShadow = true;
    grp.add(leftPillar);

    const rightPillar = new THREE.Mesh(pillarGeom, this.finishArchMaterial);
    rightPillar.position.set(cx + halfSpan, groundY + archH * 0.5 - 0.5, z);
    rightPillar.castShadow = true;
    grp.add(rightPillar);

    // Glowing cyan beacon rings on each tower
    const ringGeom = new THREE.TorusGeometry(0.55, 0.12, 8, 18);
    ringGeom.rotateX(Math.PI / 2);
    for (const sx of [-1, 1]) {
      const ring = new THREE.Mesh(ringGeom, this.finishGlowMaterial);
      ring.position.set(cx + sx * halfSpan, groundY + archH - 0.4, z);
      grp.add(ring);
    }

    // Top steel crossbar
    const beamGeom = new THREE.BoxGeometry(halfSpan * 2 + 1.2, 0.45, 0.55);
    const beam = new THREE.Mesh(beamGeom, this.finishArchMaterial);
    beam.position.set(cx, groundY + archH - 0.25, z);
    beam.castShadow = true;
    grp.add(beam);

    // Overhead SUMMIT FINISH banner
    const bannerGeom = new THREE.BoxGeometry(halfSpan * 1.82, 2.0, 0.24);
    const banner = new THREE.Mesh(bannerGeom, this.finishBannerMaterial);
    banner.position.set(cx, groundY + archH - 1.35, z);
    banner.castShadow = true;
    grp.add(banner);

    // Snow-level glowing finish strip across the track
    const stripGeom = new THREE.PlaneGeometry(halfSpan * 2, 1.8);
    stripGeom.rotateX(-Math.PI / 2);
    const normal = this.getNormal(cx, z);
    const strip = new THREE.Mesh(stripGeom, this.finishGlowMaterial);
    strip.position.set(cx, groundY + 0.1, z);
    strip.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    grp.add(strip);

    return grp;
  }

  private buildHalfpipeChunkProps(hp: HalfpipeDef, zTop: number, zBot: number): THREE.Group {
    const grp = new THREE.Group();
    const segStart = this.halfpipeJamMode ? zTop : Math.min(zTop, hp.zStart - 8.5);
    const segEnd = this.halfpipeJamMode ? zBot : Math.max(zBot, hp.zEnd + 8.5);
    if (segStart <= segEnd + 0.5) return grp;

    const lipDist = hp.flatHalfWidth + hp.wallWidth;
    const up = new THREE.Vector3(0, 1, 0);
    const steps = Math.max(4, Math.ceil((segStart - segEnd) / 4.5));

    for (let side = -1; side <= 1; side += 2) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const z = segStart + (segEnd - segStart) * t;
        const x = this.getTrackCenterX(z) + side * lipDist;
        const y = this.getBaseSlopeHeight(x, z) + 0.16;
        pts.push(new THREE.Vector3(x, y, z));
      }

      for (let i = 0; i < steps; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        const copingGeom = new THREE.CylinderGeometry(0.18, 0.18, len + 0.14, 10);
        const copingMesh = new THREE.Mesh(copingGeom, this.halfpipeCopingMaterial);
        copingMesh.position.copy(mid);
        copingMesh.quaternion.setFromUnitVectors(up, dir.normalize());
        copingMesh.castShadow = true;
        grp.add(copingMesh);
      }

      const pylonStep = this.halfpipeJamMode ? 12 : 14;
      for (let z = Math.floor(segStart / pylonStep) * pylonStep; z >= segEnd; z -= pylonStep) {
        if (!this.halfpipeJamMode && (z > segStart - 1 || z < segEnd + 1)) continue;
        const px = this.getTrackCenterX(z) + side * (lipDist + 1.05);
        const py = this.getBaseSlopeHeight(px, z);
        const pylonGeom = new THREE.ConeGeometry(0.32, 1.85, 6);
        const pylon = new THREE.Mesh(pylonGeom, this.halfpipePylonMaterial);
        pylon.position.set(px, py + 0.85, z);
        pylon.castShadow = true;
        grp.add(pylon);

        // Tall alpine stadium air-height marker flags on alternate poles in Halfpipe Jam
        if (this.halfpipeJamMode && Math.abs(Math.round(z / pylonStep)) % 2 === 0) {
          const mastH = 6.2;
          const mastGeom = new THREE.CylinderGeometry(0.075, 0.1, mastH, 6);
          const mast = new THREE.Mesh(mastGeom, this.neonArchFrameMaterial);
          mast.position.set(px + side * 0.7, py + mastH * 0.5, z);
          grp.add(mast);

          const flagMat =
            Math.abs(Math.round(z / pylonStep)) % 4 === 0
              ? this.halfpipeCopingMaterial
              : this.halfpipePylonMaterial;
          const bannerGeom = new THREE.BoxGeometry(0.12, 1.45, 2.2);
          const banner = new THREE.Mesh(bannerGeom, flagMat);
          banner.position.set(px + side * 0.65, py + mastH - 0.9, z);
          grp.add(banner);
        }
      }
    }

    if (hp.zStart <= zTop && hp.zStart > zBot && this.assets.gateModel) {
      const entryZ = hp.zStart - 2.0;
      const cx = this.getTrackCenterX(entryZ);
      const lx = cx - (hp.flatHalfWidth + 2.4);
      const rx = cx + (hp.flatHalfWidth + 2.4);

      const leftGate = this.assets.gateModel.clone();
      leftGate.position.set(lx, this.getBaseSlopeHeight(lx, entryZ) - 0.15, entryZ);
      leftGate.rotation.y = Math.PI;
      grp.add(leftGate);

      const rightGate = this.assets.gateModel.clone();
      rightGate.position.set(rx, this.getBaseSlopeHeight(rx, entryZ) - 0.15, entryZ);
      grp.add(rightGate);
    }

    return grp;
  }

  private getJibAccentMaterial(hex: number): THREE.MeshStandardMaterial {
    let mat = this.jibAccentMaterials.get(hex);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color: hex,
        emissive: hex,
        emissiveIntensity: this.nightMode ? 0.85 : 0.22,
        roughness: 0.32,
        metalness: 0.28,
      });
      this.jibAccentMaterials.set(hex, mat);
    } else {
      mat.emissiveIntensity = this.nightMode ? 0.85 : 0.22;
    }
    return mat;
  }

  private buildRailMesh(rail: RailDef): THREE.Group {
    const grp = new THREE.Group();
    const segments = 10;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const z = rail.zStart + (rail.zEnd - rail.zStart) * t;
      const sample = this.sampleRail(rail, z);
      pts.push(new THREE.Vector3(sample.x, sample.y, sample.z));
    }

    const up = new THREE.Vector3(0, 1, 0);
    const isJibBox = rail.style === 'flat_box' || rail.style === 'kink_box';
    const accentHex = rail.accentColor ?? (rail.comboGroupId !== undefined ? 0xff5a2a : 0x22d3ee);
    const accentMat = this.getJibAccentMaterial(accentHex);

    if (isJibBox) {
      // Wide urban terrain-park Jib Box (flat or flat-down-flat kinked box)
      const boxWidth = 1.05;
      const boxHeight = 0.56;
      const fwd = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      const mat4 = new THREE.Matrix4();

      for (let i = 0; i < segments; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        const dir = new THREE.Vector3().subVectors(b, a);
        const len = dir.length();
        const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
        fwd.copy(dir).normalize();
        mat4.lookAt(a, b, up);
        quat.setFromRotationMatrix(mat4);

        // Main dark urban side-wall frame
        const bodyGeom = new THREE.BoxGeometry(boxWidth, boxHeight, len + 0.08);
        const bodyMesh = new THREE.Mesh(bodyGeom, this.railPostMaterial);
        bodyMesh.position.set(mid.x, mid.y - boxHeight * 0.5 - 0.04, mid.z);
        bodyMesh.quaternion.copy(quat);
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        grp.add(bodyMesh);

        // Vibrant painted urban side-stripe panels along both flanks
        const stripeGeom = new THREE.BoxGeometry(boxWidth + 0.04, 0.16, len + 0.06);
        const stripeMesh = new THREE.Mesh(stripeGeom, accentMat);
        stripeMesh.position.set(mid.x, mid.y - boxHeight * 0.45, mid.z);
        stripeMesh.quaternion.copy(quat);
        grp.add(stripeMesh);

        // Slick polymer grindable top plate
        const deckGeom = new THREE.BoxGeometry(boxWidth - 0.08, 0.09, len + 0.1);
        const deckMesh = new THREE.Mesh(deckGeom, this.jibBoxDeckMaterial);
        deckMesh.position.set(mid.x, mid.y - 0.02, mid.z);
        deckMesh.quaternion.copy(quat);
        deckMesh.receiveShadow = true;
        grp.add(deckMesh);

        // Twin brushed-steel edge copings along left & right box edges
        for (const sx of [-1, 1]) {
          const copingGeom = new THREE.CylinderGeometry(0.055, 0.055, len + 0.08, 8);
          const copingMesh = new THREE.Mesh(copingGeom, this.railBarMaterial);
          const rightVec = new THREE.Vector3().crossVectors(fwd, up).normalize();
          copingMesh.position.set(
            mid.x + rightVec.x * sx * (boxWidth * 0.48),
            mid.y + 0.01,
            mid.z + rightVec.z * sx * (boxWidth * 0.48)
          );
          copingMesh.quaternion.setFromUnitVectors(up, fwd);
          grp.add(copingMesh);
        }
      }

      // Grounded urban snow-pad supports underneath the jib box
      for (const idx of [0, 5, segments]) {
        const p = pts[idx];
        const groundY = this.getBaseSlopeHeight(p.x, p.z);
        const baseH = Math.max(0.35, p.y - boxHeight - groundY + 0.28);
        const baseGeom = new THREE.BoxGeometry(boxWidth * 0.92, baseH, 0.42);
        const baseMesh = new THREE.Mesh(baseGeom, this.railPostMaterial);
        baseMesh.position.set(p.x, groundY + baseH * 0.5 - 0.18, p.z);
        grp.add(baseMesh);
      }

      return grp;
    }

    const hasUnderBar = rail.style === 'down_kink' || rail.style === 'flat_down_flat' || rail.style === 'stepped';
    for (let i = 0; i < segments; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length();
      const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
      const dirNorm = dir.clone().normalize();

      // Main brushed steel top grind bar
      const barGeom = new THREE.CylinderGeometry(0.118, 0.118, len + 0.08, 12);
      const barMesh = new THREE.Mesh(barGeom, this.railBarMaterial);
      barMesh.position.copy(mid);
      barMesh.quaternion.setFromUnitVectors(up, dirNorm);
      barMesh.castShadow = true;
      barMesh.receiveShadow = true;
      grp.add(barMesh);

      // Urban street-rail lower support bar for kinked & stepped modular sections
      if (hasUnderBar) {
        const subGeom = new THREE.CylinderGeometry(0.058, 0.058, len + 0.05, 8);
        const subMesh = new THREE.Mesh(subGeom, this.railPostMaterial);
        subMesh.position.set(mid.x, mid.y - 0.34, mid.z);
        subMesh.quaternion.setFromUnitVectors(up, dirNorm);
        grp.add(subMesh);
      }
    }

    // Stanchion posts + urban base footings anchored into the snow
    const postIndices = [0, 3, 5, 7, segments];
    const footGeom = new THREE.BoxGeometry(0.48, 0.14, 0.48);
    for (const idx of postIndices) {
      const p = pts[idx];
      const groundY = this.getBaseSlopeHeight(p.x, p.z);
      const postH = Math.max(0.5, p.y - groundY + 0.35);
      const postGeom = new THREE.CylinderGeometry(0.068, 0.09, postH, 8);
      const postMesh = new THREE.Mesh(postGeom, this.railPostMaterial);
      postMesh.position.set(p.x, groundY + postH * 0.5 - 0.3, p.z);
      postMesh.castShadow = true;
      grp.add(postMesh);

      const footMesh = new THREE.Mesh(footGeom, this.railPostMaterial);
      footMesh.position.set(p.x, groundY + 0.02, p.z);
      grp.add(footMesh);
    }

    // High-visibility urban painted entry/exit caps and mid-rail kink/apex collar
    const capGeom = new THREE.CylinderGeometry(0.152, 0.152, 0.54, 10);
    const startDir = new THREE.Vector3().subVectors(pts[1], pts[0]).normalize();
    const startCap = new THREE.Mesh(capGeom, accentMat);
    startCap.position.copy(pts[0]);
    startCap.quaternion.setFromUnitVectors(up, startDir);
    grp.add(startCap);

    const endDir = new THREE.Vector3().subVectors(pts[segments], pts[segments - 1]).normalize();
    const endCap = new THREE.Mesh(capGeom, accentMat);
    endCap.position.copy(pts[segments]);
    endCap.quaternion.setFromUnitVectors(up, endDir);
    grp.add(endCap);

    if (rail.style !== 'flat') {
      const midIdx = Math.floor(segments * 0.5);
      const midDir = new THREE.Vector3().subVectors(pts[midIdx + 1], pts[midIdx - 1]).normalize();
      const collarGeom = new THREE.CylinderGeometry(0.145, 0.145, 0.46, 10);
      const collar = new THREE.Mesh(collarGeom, accentMat);
      collar.position.copy(pts[midIdx]);
      collar.quaternion.setFromUnitVectors(up, midDir);
      grp.add(collar);
    }

    return grp;
  }
}
