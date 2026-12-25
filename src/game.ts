import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import EventEmitter from 'eventemitter3';
import { AudioManager } from './audio';
import { AvalancheSystem } from './avalanche';
import { DailyChallengeSystem, DailyObjectiveKind } from './daily';
import { getBoardDef, getLedDef, getOutfitDef, RiderCustomizer } from './garage';
import { GHOST_RACE_SEED, GhostRaceSystem } from './ghost';
import { RescueHelicopterSystem } from './helicopter';
import { InputManager, InputState } from './input';
import { calculateStars, getAvalancheChaseConfig, getEndlessConfig, getHalfpipeJamConfig, getLevelConfig, getWeatherConfig, LevelConfig, TOTAL_LEVELS, ZonePalette } from './levels';
import { SnowParticleSystem } from './particles';
import { FreestylePhotoMode } from './photomode';
import { DEFAULT_PROGRESS, flushCloudSaveNow, getTotalStars, loadGhostRun, loadProgress, registerAutoSave, saveGhostRun, saveProgress } from './platform';
import { PodiumConfig, PodiumPlacement, VictoryPodiumStage } from './podium';
import { HighlightReelSystem } from './replay';
import { HalfpipeDef, HalfpipeInfo, MountainTerrain, RailDef, StuntChallengeDef } from './terrain';
import { ytPlayables, REWARD_IDS } from './ytPlayables';
import {
  ActiveChallengeHud,
  BoardId,
  CameraCutMode,
  GameEvents,
  GameMode,
  GameScreen,
  GarageCategory,
  GrabType,
  GrindVariation,
  HalfpipeJamHud,
  HudSnapshot,
  JudgeScoreEvent,
  LedStickerId,
  OutfitId,
  PhotoFilterId,
  PlayerProgress,
  RadioStationId,
  RunStats,
  TrickPopupTier,
  WeatherVariantId,
} from './types';

const GRAVITY = 22.8;
const FIXED_DT = 1 / 60;
const MAX_SPIN_SPEED = 6.65;
const NITRO_DURATION = 3.2;
const SLALOM_BOOST_DURATION = 2.4;
const HELI_RESCUE_DURATION = 2.0;
const HELI_RESCUE_COOLDOWN = 28.0;
const HALFPIPE_JAM_DURATION = 60.0;
const HELI_INTRO_LEAP_TIME = 0.92;
const HELI_INTRO_LAND_TIME = 1.92;
const HELI_INTRO_DURATION = 2.45;

interface GrabDef {
  label: string;
  shortLabel: string;
  points: number;
  holdRate: number;
  badge: string;
  tier: TrickPopupTier;
  sparkColor: number;
  sfxPitch: number;
}

const GRAB_SEQUENCE: Exclude<GrabType, 'none'>[] = ['indy', 'melon', 'method', 'stalefish', 'nosegrab', 'tailgrab', 'japan_air'];

const GRAB_DEFS: Record<Exclude<GrabType, 'none'>, GrabDef> = {
  indy: {
    label: 'INDY GRAB',
    shortLabel: 'INDY',
    points: 200,
    holdRate: 160,
    badge: 'INDY',
    tier: 'grab',
    sparkColor: 0x38e8ff,
    sfxPitch: 0.96,
  },
  melon: {
    label: 'MELON GRAB',
    shortLabel: 'MELON',
    points: 240,
    holdRate: 185,
    badge: 'HEEL EDGE',
    tier: 'grab',
    sparkColor: 0x2ee59d,
    sfxPitch: 1.06,
  },
  method: {
    label: 'METHOD',
    shortLabel: 'METHOD',
    points: 300,
    holdRate: 225,
    badge: 'SIGNATURE',
    tier: 'epic',
    sparkColor: 0xffca3a,
    sfxPitch: 1.18,
  },
  stalefish: {
    label: 'STALEFISH',
    shortLabel: 'STALEFISH',
    points: 270,
    holdRate: 205,
    badge: 'BACK HEEL',
    tier: 'grab',
    sparkColor: 0x34d399,
    sfxPitch: 1.14,
  },
  nosegrab: {
    label: 'NOSEGRAB',
    shortLabel: 'NOSE',
    points: 220,
    holdRate: 170,
    badge: 'NOSE',
    tier: 'grab',
    sparkColor: 0x60a5fa,
    sfxPitch: 1.02,
  },
  tailgrab: {
    label: 'TAILGRAB',
    shortLabel: 'TAIL',
    points: 220,
    holdRate: 170,
    badge: 'TAIL',
    tier: 'grab',
    sparkColor: 0xf472b6,
    sfxPitch: 1.12,
  },
  japan_air: {
    label: 'JAPAN AIR',
    shortLabel: 'JAPAN AIR',
    points: 340,
    holdRate: 255,
    badge: 'PRO AIR',
    tier: 'epic',
    sparkColor: 0xf43f8e,
    sfxPitch: 1.24,
  },
};

function normalizeAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function landingYawError(yaw: number): number {
  const a = normalizeAngle(yaw);
  const errRegular = a;
  const errSwitch = normalizeAngle(a - Math.PI);
  return Math.abs(errRegular) <= Math.abs(errSwitch) ? errRegular : errSwitch;
}

export class SnowSummitGame {
  public readonly events = new EventEmitter<GameEvents>();
  public readonly audio = new AudioManager();
  public readonly input: InputManager;

  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private flareLight: THREE.PointLight;
  private gateLight: THREE.PointLight;
  private envMapTex: THREE.Texture | null = null;
  private detailNormalTex: THREE.Texture | null = null;
  private contactShadowMesh: THREE.Mesh;
  private contactShadowMat: THREE.ShaderMaterial;
  private skyDome: THREE.Mesh;
  private skyUniforms: {
    uZenith: { value: THREE.Color };
    uMid: { value: THREE.Color };
    uHorizon: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uAurora: { value: number };
    uNightMode: { value: number };
    uTime: { value: number };
  };
  private starField: THREE.Points;
  private starUniforms: {
    uTime: { value: number };
    uOpacity: { value: number };
  };
  private distantPeaks: THREE.Group;

  private terrain: MountainTerrain;
  private particles: SnowParticleSystem;
  private avalanche: AvalancheSystem;
  private heli: RescueHelicopterSystem;
  private ghost: GhostRaceSystem;
  private customizer = new RiderCustomizer();
  private highlights = new HighlightReelSystem();
  private photoMode = new FreestylePhotoMode();
  private podium = new VictoryPodiumStage();
  private daily = new DailyChallengeSystem();
  private podiumRiderPos = new THREE.Vector3();
  private savedPodiumConfig: PodiumConfig | null = null;
  private returnToPodiumAfterReplay = false;
  private jumpBackflips = 0;
  private bigAirVoicePlayedThisJump = false;

  // Garage live 3D preview state
  private garageOpen = false;
  private garageOrbitYaw = 0.55;
  private garageAutoSpinPaused = 0;
  private runShredPointsEarned = 0;
  private savedReplayPos = new THREE.Vector3();

  // Rider articulated rig
  private riderRoot = new THREE.Group();
  private riderSpinGroup = new THREE.Group();
  private riderBody: THREE.Object3D | null = null;
  private riderLegs: THREE.Object3D | null = null;
  private riderHelmet: THREE.Object3D | null = null;
  private torsoPivot: THREE.Object3D | null = null;
  private frontArmPivot: THREE.Object3D | null = null;
  private backArmPivot: THREE.Object3D | null = null;
  private frontElbowPivot: THREE.Object3D | null = null;
  private backElbowPivot: THREE.Object3D | null = null;
  private fallbackBoard: THREE.Mesh;
  private handheldFlareGroup: THREE.Group;
  private handheldFlareTip: THREE.Mesh;
  private flareWorldPos = new THREE.Vector3();

  // Level, Endless Mode & Progression state
  private progress: PlayerProgress = {
    ...DEFAULT_PROGRESS,
    stars: {},
    bestScores: {},
    garage: {
      ...DEFAULT_PROGRESS.garage,
      unlockedBoards: [...DEFAULT_PROGRESS.garage.unlockedBoards],
      unlockedLeds: [...DEFAULT_PROGRESS.garage.unlockedLeds],
      unlockedOutfits: [...DEFAULT_PROGRESS.garage.unlockedOutfits],
    },
  };
  private mode: GameMode = 'levels';
  private endlessSeed = 9001;
  private lastEndlessZoneIdx = 0;
  private distanceMeters = 0;
  private isNewBestDistance = false;
  private currentLevel = 1;
  private weather: WeatherVariantId = 'clear';
  private isNightRun = false;
  private levelConfig: LevelConfig = getLevelConfig(1);
  private levelPassed = false;
  private starsEarned = 0;

  // Game state
  private screen: GameScreen = 'title';
  private paused = false;
  private score = 0;
  private isNewBest = false;
  private streak = 1;
  private stats: RunStats = {
    bestCombo: 0,
    tricksStomped: 0,
    perfectLandings: 0,
    wipeouts: 0,
    maxAirMeters: 0,
  };

  // Player physics state
  private pos = new THREE.Vector3(0, 0, 0);
  private vx = 0;
  private vy = 0;
  private speed = 24.0;
  private airborne = false;
  private airTime = 0;
  private peakAirHeight = 0;
  private lastRampId = -1;
  private popBoostTimer = 0;
  private carveAngle = 0;
  private onIce = false;
  private landingCompress = 0; // 0..1 knee-bend impact absorption spring
  private stompCelebrationTimer = 0; // brief expressive arm/torso poise after stomping tricks
  private lastObstacleHitId = -1;
  private lastObstacleHopId = -1;
  private stumbleTimer = 0;

  // Night Run Flare & Neon Gate state
  private flareTimer = 0;
  private flareSparkAccum = 0;
  private nightTrailAccum = 0;
  private lastNeonGateId = -1;

  // Neon Slalom Trick Gate & Ghost Trail state
  private slalomBoostTimer = 0;
  private slalomGatesCleared = 0;
  private slalomTrickGates = 0;
  private ghostTrailAccum = 0;

  // Rescue Helicopter, Drop-In Intro & Nitro Boost state
  private nitroTimer = 0;
  private nitroTrailAccum = 0;
  private heliRescuing = false;
  private heliRescueTimer = 0;
  private heliRescueCooldown = 0;
  private rotorWashAccum = 0;
  private heliIntroActive = false;
  private heliIntroElapsed = 0;
  private heliIntroJumped = false;
  private heliIntroLanded = false;
  private heliIntroStartPos = new THREE.Vector3();
  private heliIntroTargetPos = new THREE.Vector3();
  private heliIntroHeliPos = new THREE.Vector3();

  // Chasing Avalanche state
  private avalancheZ = 42;
  private avalancheSpeed = 19.0;
  private avalancheDistance = 42;
  private avalancheDanger = 0;
  private caughtByAvalanche = false;

  // Rail & Halfpipe Lip grinding state
  private grinding = false;
  private activeRail: RailDef | null = null;
  private activeHalfpipeLip: { hp: HalfpipeDef; side: number } | null = null;
  private lastRailId = -1;
  private railExitCooldown = 0;
  private railComboChain = 0;
  private exitedFromRail = false;
  private railToAirAwarded = false;
  private railKinkAwarded = false;
  private grindTime = 0;
  private grindLabel = '';
  private grindVariation: GrindVariation = 'none';
  private grindBoardYaw = 0;
  private grindBoardPitch = 0;
  private grindSlopePitch = -0.25;
  private grindBalance = 0;
  private grindSparkAccum = 0;
  private boardslideAwarded = false;
  private tailpressAwarded = false;

  // Dramatic Slow-Motion Big Air state
  private slowMoIntensity = 0;
  private slowMoActive = false;
  private slowMoElapsed = 0;
  private slowMoTriggeredThisJump = false;
  private launchedFromBigFeature = false;

  // Dynamic Cinematic Camera Cut state
  private camCutMode: CameraCutMode = 'chase';
  private camCutBlend = 0;
  private camCutAngleSign = 1;
  private camCutOrbitPhase = 0;
  private stompHoldTimer = 0;
  private stompHoldDuration = 0.58;
  private hadBigAirThisJump = false;

  // Timed Stunt Challenges at Neon Gates
  private activeChallenge: StuntChallengeDef | null = null;
  private challengesCompleted = 0;
  private challengeFeedback: ActiveChallengeHud | null = null;
  private challengeFeedbackTimer = 0;

  // Halfpipe physics & normal alignment
  private inHalfpipe = false;
  private lastHalfpipeWallSide = 0;
  private halfpipeLaunchCooldown = 0;
  private boardNormalRoll = 0;
  private boardNormalPitch = -0.25;
  private tmpNormal = new THREE.Vector3();

  // Dedicated Halfpipe Jam contest state
  private halfpipeTimeLeft = HALFPIPE_JAM_DURATION;
  private halfpipeHits = 0;
  private halfpipeBestAir = 0;
  private halfpipeCurrentAir = 0;
  private halfpipeLastJudge = 0;
  private halfpipeJudgeSum = 0;
  private jumpUniqueGrabs = new Set<Exclude<GrabType, 'none'>>();
  private airHeightMilestoneIdx = 0;
  private baseFogDensity = 0.0036;
  private wasOnIce = false;

  // Trick state
  private trickYaw = 0;
  private trickPitch = 0;
  private trickRoll = 0;
  private offAxisRoll = 0;
  private activeFlipStyle: 'none' | 'backflip' | 'frontflip' | 'cork' | 'rodeo' | 'misty' = 'none';
  private spinVel = 0;
  private flipVel = 0;
  private totalSpinRad = 0;
  private totalFlipRad = 0;
  private spinMilestones = 0;
  private flipMilestones = 0;
  private activeGrab: GrabType = 'none';
  private previousGrabThisJump: Exclude<GrabType, 'none'> | null = null;
  private lastFlipLabelThisJump: string | null = null;
  private grabComboKeys = new Set<string>();
  private airTimeTickAccum = 0;
  private airTimeMilestoneIdx = 0;
  private lastWindLipId = -1;
  private grabIndex = 0;
  private grabHoldTime = 0;
  private grabWasHeld = false;
  private grabBufferTimer = 0;
  private grabReleaseGrace = 0;
  private grabChainCount = 0;
  private grabBlend = 0;
  private pendingPoints = 0;
  private comboLabels: string[] = [];

  // Wipeout recovery & dynamic camera shake
  private wipeoutTimer = 0;
  private impactShakeElapsed = 0;
  private impactShakeDuration = 0;
  private impactShakeAmp = 0;
  private impactDropOffset = 0;
  private currentCameraShake = 0;
  private lastComboSfxKey = '';
  private camPos = new THREE.Vector3(0, 3, 5);
  private camLook = new THREE.Vector3(0, 0, -10);
  private hudEmitAccum = 0;
  private sprayAccum = 0;
  private elapsed = 0;

  // Loop & lifecycle
  private timer = new THREE.Timer();
  private accumulator = 0;
  private rafId = 0;
  private contextLost = false;
  private disposed = false;
  private unsubscribeAutoSave: () => void = () => {};
  private ytUnsubs: Array<() => void> = [];
  private systemPaused = false;
  private adInProgress = false;
  private adReviveUsedThisRun = false;
  private adDoubleShredUsedThisRun = false;
  private reviveInvulnTimer = 0;
  private completedRuns = 0;
  private lastInterstitialMs = 0;
  private firstFrameRendered = false;
  private hydrated = false;
  private gameReadySent = false;
  private boundResize: () => void;
  private boundContextLost: (e: Event) => void;
  private boundContextRestored: () => void;

  private static replaceCanvas(oldCanvas: HTMLCanvasElement): HTMLCanvasElement {
    const fresh = document.createElement('canvas');
    fresh.id = oldCanvas.id;
    fresh.className = oldCanvas.className;
    fresh.style.cssText = oldCanvas.style.cssText;
    const parent = oldCanvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth || 390;
    const h = parent?.clientHeight || window.innerHeight || 844;
    fresh.width = Math.max(1, w);
    fresh.height = Math.max(1, h);
    if (parent) {
      parent.replaceChild(fresh, oldCanvas);
    }
    return fresh;
  }

  private static createWebGLRenderer(initialCanvas: HTMLCanvasElement): {
    renderer: THREE.WebGLRenderer;
    canvas: HTMLCanvasElement;
    lowSpec: boolean;
  } {
    const parent = initialCanvas.parentElement;
    const initW = Math.max(1, parent?.clientWidth || window.innerWidth || 390);
    const initH = Math.max(1, parent?.clientHeight || window.innerHeight || 844);
    if (initialCanvas.width <= 0 || initialCanvas.height <= 0) {
      initialCanvas.width = initW;
      initialCanvas.height = initH;
    }

    const attempts: {
      params: THREE.WebGLRendererParameters;
      freshCanvas: boolean;
      lowSpec: boolean;
    }[] = [
      {
        params: {
          antialias: true,
          alpha: false,
          depth: true,
          stencil: false,
          powerPreference: 'high-performance',
          failIfMajorPerformanceCaveat: false,
        },
        freshCanvas: false,
        lowSpec: false,
      },
      {
        params: {
          antialias: false,
          alpha: false,
          depth: true,
          stencil: false,
          powerPreference: 'default',
          failIfMajorPerformanceCaveat: false,
        },
        freshCanvas: true,
        lowSpec: true,
      },
      {
        params: {
          antialias: false,
          alpha: false,
          depth: true,
          stencil: false,
          powerPreference: 'low-power',
          failIfMajorPerformanceCaveat: false,
        },
        freshCanvas: true,
        lowSpec: true,
      },
    ];

    let activeCanvas = initialCanvas;
    let lastError: unknown = null;

    for (const attempt of attempts) {
      if (attempt.freshCanvas) {
        activeCanvas = SnowSummitGame.replaceCanvas(activeCanvas);
      }
      try {
        const renderer = new THREE.WebGLRenderer({
          canvas: activeCanvas,
          ...attempt.params,
        });
        return { renderer, canvas: activeCanvas, lowSpec: attempt.lowSpec };
      } catch (err) {
        lastError = err;
      }
    }

    activeCanvas = SnowSummitGame.replaceCanvas(activeCanvas);
    try {
      const gl = activeCanvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        depth: true,
        stencil: false,
        failIfMajorPerformanceCaveat: false,
      });
      if (gl) {
        const renderer = new THREE.WebGLRenderer({
          canvas: activeCanvas,
          context: gl,
          antialias: false,
        });
        return { renderer, canvas: activeCanvas, lowSpec: true };
      }
    } catch (err) {
      lastError = err;
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('THREE.WebGLRenderer: Error creating WebGL context.');
  }

  constructor(canvas: HTMLCanvasElement, actionBtn: HTMLButtonElement) {
    ytPlayables.installHealthHooks();
    const { renderer, canvas: activeCanvas, lowSpec } = SnowSummitGame.createWebGLRenderer(canvas);
    this.canvas = activeCanvas;
    this.renderer = renderer;
    this.audio.setSystemAudioEnabled(ytPlayables.isAudioEnabled());
    this.input = new InputManager(this.canvas, actionBtn, () => this.audio.unlock());

    // High-clarity rendering with half-res selective bloom (capped at 1.5x DPR for smooth 60fps across desktop & mobile)
    const maxDpr = lowSpec ? 1.0 : 1.5;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xc2e6ff, 0.0036);

    // Procedural PMREM alpine sky/snow reflection map for realistic ski goggles, metal bindings & glossy board
    this.envMapTex = this.createAlpineEnvMap();
    this.scene.environment = this.envMapTex;
    this.scene.environmentIntensity = 0.68;
    this.detailNormalTex = this.createDetailNormalMap();

    this.camera = new THREE.PerspectiveCamera(68, 9 / 16, 0.2, 460);

    // Balanced 3-point alpine lighting: Hemisphere fill + high-res soft-shadow Sun + crisp Rim backlight
    this.hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x527ead, 1.48);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff5df, 3.2);
    this.sunLight.castShadow = true;
    const shadowRes = lowSpec ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 96;
    const d = 23;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.022;
    this.sunLight.shadow.radius = 2.6;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Opposite-side rim light for crisp silhouette edge highlights on rider & terrain
    this.rimLight = new THREE.DirectionalLight(0xaeeeff, 0.92);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    // Pooled dynamic point lights (kept visible=true and toggled via intensity=0 to avoid WebGL2 shader recompiles)
    this.flareLight = new THREE.PointLight(0xff6b2b, 0, 28, 1.45);
    this.scene.add(this.flareLight);

    this.gateLight = new THREE.PointLight(0x22d3ee, 0, 34, 1.35);
    this.scene.add(this.gateLight);

    // Atmospheric scattering alpine sky dome with sun/moon disc, wispy cirrus clouds, starry night & aurora shader
    this.skyUniforms = {
      uZenith: { value: new THREE.Color(0x0f56c8) },
      uMid: { value: new THREE.Color(0x4db8ff) },
      uHorizon: { value: new THREE.Color(0xffdfc0) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.45, -0.8).normalize() },
      uSunColor: { value: new THREE.Color(0xfff5df) },
      uAurora: { value: 0.0 },
      uNightMode: { value: 0.0 },
      uTime: { value: 0.0 },
    };
    this.skyDome = this.createSkyDome();
    this.scene.add(this.skyDome);

    // Crisp twinkling 3D starfield dome (shown during Starry Night runs)
    this.starUniforms = {
      uTime: { value: 0.0 },
      uOpacity: { value: 0.0 },
    };
    this.starField = this.createStarField();
    this.scene.add(this.starField);

    // Terrain, sculpted alpine mountain ranges & particle effects
    const texLoader = new THREE.TextureLoader();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Multi-layered sculpted craggy alpine mountain ranges with granite/snow contrast
    this.distantPeaks = this.createDistantPeaks(texLoader, maxAniso);
    this.scene.add(this.distantPeaks);

    this.terrain = new MountainTerrain(texLoader, maxAniso);
    this.terrain.configureLevel(this.levelConfig);
    this.scene.add(this.terrain.group);

    this.particles = new SnowParticleSystem();
    this.scene.add(this.particles.mesh);

    this.avalanche = new AvalancheSystem();
    this.scene.add(this.avalanche.group);

    this.heli = new RescueHelicopterSystem();
    this.scene.add(this.heli.group);

    this.ghost = new GhostRaceSystem();
    this.scene.add(this.ghost.group);

    // Grounded contact-shadow blob-AO decal beneath the snowboarder
    const cs = this.createContactShadow();
    this.contactShadowMesh = cs.mesh;
    this.contactShadowMat = cs.mat;
    this.scene.add(this.contactShadowMesh);

    // Rider rig container
    this.riderRoot.add(this.riderSpinGroup);
    this.scene.add(this.riderRoot);

    const fbGeom = new THREE.BoxGeometry(0.36, 0.06, 1.7);
    const fbMat = new THREE.MeshStandardMaterial({ color: 0xff5a26, roughness: 0.3 });
    this.fallbackBoard = new THREE.Mesh(fbGeom, fbMat);
    this.fallbackBoard.position.y = 0.05;
    this.riderSpinGroup.add(this.fallbackBoard);

    // Handheld glowing flare stick (attached to rider's hand once snowboarder.glb loads)
    const flareParts = this.createHandheldFlare();
    this.handheldFlareGroup = flareParts.group;
    this.handheldFlareTip = flareParts.tip;
    this.handheldFlareGroup.position.set(0.42, 1.15, 0.15);
    this.handheldFlareGroup.visible = false;
    this.riderSpinGroup.add(this.handheldFlareGroup);

    // Selective post-processing pipeline (half-res bloom so sun disc, flares, neon gates & ice glints glow cleanly)
    const initW = Math.max(1, this.canvas.parentElement?.clientWidth || window.innerWidth || 390);
    const initH = Math.max(1, this.canvas.parentElement?.clientHeight || window.innerHeight || 844);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(initW * 0.5)), Math.max(1, Math.floor(initH * 0.5))),
      0.26,
      0.42,
      0.86
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.applyZoneAtmosphere(this.levelConfig.zone);
    this.resetPlayerTransform();
    this.terrain.update(this.pos.z);
    this.updateCamera(1);

    this.boundResize = () => this.handleResize();
    window.addEventListener('resize', this.boundResize);
    this.handleResize();

    this.boundContextLost = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.paused = true;
    };
    this.boundContextRestored = () => {
      this.contextLost = false;
      this.paused = false;
      this.handleResize();
      if (!this.disposed) {
        this.composer.render();
      }
    };
    this.canvas.addEventListener('webglcontextlost', this.boundContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.boundContextRestored, false);

    this.ytUnsubs.push(
      ytPlayables.onAudioEnabledChange((isAudioEnabled) => {
        this.audio.setSystemAudioEnabled(isAudioEnabled);
        this.emitHud();
        this.syncWindowState();
      }),
      ytPlayables.onPause(() => {
        this.handleSystemPause();
      }),
      ytPlayables.onResume(() => {
        this.handleSystemResume();
      })
    );

    void this.loadModels();
    void this.hydrateStorage();
    this.registerWindowHandle();
  }

  private createAlpineEnvMap(): THREE.Texture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#103b8a');
    grad.addColorStop(0.35, '#4eb4ff');
    grad.addColorStop(0.49, '#fff2df');
    grad.addColorStop(0.52, '#d8eeff');
    grad.addColorStop(0.75, '#7ba4c9');
    grad.addColorStop(1.0, '#365578');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    // Bright alpine sun hotspot for specular reflections in goggles & bindings
    const sunGrad = ctx.createRadialGradient(350, 76, 4, 350, 76, 68);
    sunGrad.addColorStop(0, 'rgba(255, 252, 240, 1.0)');
    sunGrad.addColorStop(0.35, 'rgba(255, 235, 195, 0.72)');
    sunGrad.addColorStop(1, 'rgba(255, 235, 195, 0.0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(280, 8, 140, 140);

    const equirect = new THREE.CanvasTexture(canvas);
    equirect.mapping = THREE.EquirectangularReflectionMapping;
    equirect.colorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    const envTex = pmrem.fromEquirectangular(equirect).texture;
    equirect.dispose();
    pmrem.dispose();
    return envTex;
  }

  private createDetailNormalMap(): THREE.Texture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const hField = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const n1 = Math.sin(u * 4 + Math.cos(v * 3)) * 0.45;
        const n2 = Math.cos(u * 9 - v * 7) * 0.25;
        const n3 = Math.sin(u * 17 + v * 15) * 0.15;
        hField[y * size + x] = n1 + n2 + n3;
      }
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const ym = (y - 1 + size) % size;
        const yp = (y + 1) % size;
        const dx = (hField[y * size + xp] - hField[y * size + xm]) * 1.4;
        const dy = (hField[yp * size + x] - hField[ym * size + x]) * 1.4;
        const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        const idx = (y * size + x) * 4;
        d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
        d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
        d[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.needsUpdate = true;
    return tex;
  }

  private createContactShadow(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
    const geom = new THREE.PlaneGeometry(1.45, 2.35);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      uniforms: {
        uOpacity: { value: 0.44 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p);
          float alpha = (1.0 - smoothstep(0.18, 1.0, d)) * uOpacity;
          gl_FragColor = vec4(0.03, 0.06, 0.14, alpha);
        }
      `,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.renderOrder = 2;
    return { mesh, mat };
  }

  private createHandheldFlare(): { group: THREE.Group; tip: THREE.Mesh } {
    const grp = new THREE.Group();
    const bodyGeom = new THREE.CylinderGeometry(0.036, 0.032, 0.44, 8);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xd92638,
      emissive: 0x3b080e,
      roughness: 0.38,
      metalness: 0.25,
    });
    const body = new THREE.Mesh(bodyGeom, bodyMat);
    body.position.y = 0.18;
    grp.add(body);

    const tipGeom = new THREE.SphereGeometry(0.085, 8, 8);
    const tipMat = new THREE.MeshBasicMaterial({
      color: 0xffe49e,
    });
    const tip = new THREE.Mesh(tipGeom, tipMat);
    tip.position.y = 0.43;
    grp.add(tip);

    const haloGeom = new THREE.SphereGeometry(0.22, 10, 10);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xff6b2b,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(haloGeom, haloMat);
    halo.position.y = 0.43;
    grp.add(halo);

    return { group: grp, tip };
  }

  private createStarField(): THREE.Points {
    const count = 680;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xcce8ff),
      new THREE.Color(0xffe6b8),
      new THREE.Color(0xb8c8ff),
    ];

    for (let i = 0; i < count; i++) {
      // Distribute across upper hemisphere dome
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(0.04 + v * 0.96); // keep above horizon
      const r = 335;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      sizes[i] = 1.6 + Math.pow(Math.random(), 2.2) * 3.8;
      phases[i] = Math.random() * Math.PI * 2;
      const col = palette[i % palette.length];
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.starUniforms,
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        attribute vec3 aColor;
        uniform float uTime;
        varying float vTwinkle;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vTwinkle = 0.58 + 0.42 * sin(uTime * (2.1 + mod(aPhase, 2.4)) + aPhase * 6.2831);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (0.85 + 0.35 * vTwinkle), 1.4, 7.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vTwinkle;
        varying vec3 vColor;
        void main() {
          if (uOpacity <= 0.01) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c) * 4.0;
          if (r2 > 1.0) discard;
          float star = exp(-r2 * 4.2);
          gl_FragColor = vec4(vColor, star * vTwinkle * uOpacity);
        }
      `,
    });

    const pts = new THREE.Points(geom, mat);
    pts.frustumCulled = false;
    return pts;
  }

  private createSkyDome(): THREE.Mesh {
    const geom = new THREE.SphereGeometry(360, 32, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uZenith;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uAurora;
        uniform float uNightMode;
        uniform float uTime;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;

          // Smooth atmospheric Rayleigh-style vertical gradient
          vec3 col;
          if (h >= 0.28) {
            col = mix(uMid, uZenith, pow(clamp((h - 0.28) / 0.72, 0.0, 1.0), 0.75));
          } else if (h >= -0.06) {
            col = mix(uHorizon, uMid, pow(clamp((h + 0.06) / 0.34, 0.0, 1.0), 0.85));
          } else {
            col = mix(uHorizon, uMid * 0.78, clamp((-0.06 - h) / 0.45, 0.0, 1.0));
          }

          // Mie solar scattering halo + crepuscular god-ray sun shafts + crisp glowing sun/moon disc
          vec3 sDir = normalize(uSunDir);
          float sunCos = max(0.0, dot(dir, sDir));
          float halo = pow(sunCos, 7.0) * mix(0.32, 0.20, uNightMode) + pow(sunCos, 58.0) * mix(0.56, 0.42, uNightMode);
          // Subtle radial god-ray light shafts emanating from the sun
          vec3 sunRight = normalize(cross(vec3(0.0, 1.0, 0.0), sDir));
          vec3 sunUp = cross(sDir, sunRight);
          float rayAngle = atan(dot(dir, sunUp), dot(dir, sunRight));
          float rays = (0.5 + 0.5 * sin(rayAngle * 7.0 + uTime * 0.08)) * (0.5 + 0.5 * cos(rayAngle * 13.0 - uTime * 0.05));
          float rayMask = pow(sunCos, 5.0) * (1.0 - smoothstep(0.992, 0.999, sunCos)) * (1.0 - uNightMode);
          float disc = smoothstep(mix(0.9983, 0.9968, uNightMode), mix(0.9995, 0.9982, uNightMode), sunCos);
          col += uSunColor * (halo + rays * rayMask * 0.22 + disc * mix(1.68, 1.45, uNightMode));

          // Crisp high-altitude wispy alpine cirrus clouds in daytime/sunset skies
          if (uNightMode < 0.85 && h > 0.04) {
            vec2 cUv = dir.xz / (h + 0.18);
            float w1 = sin(cUv.x * 2.4 + uTime * 0.018 + sin(cUv.y * 1.9) * 1.1);
            float w2 = cos(cUv.x * 5.2 - cUv.y * 3.7 + uTime * 0.012);
            float w3 = sin((cUv.x + cUv.y) * 9.5 - uTime * 0.015) * 0.22;
            float wisp = smoothstep(0.38, 0.96, w1 * 0.54 + w2 * 0.34 + w3);
            float altMask = smoothstep(0.04, 0.20, h) * (1.0 - smoothstep(0.58, 0.92, h));
            vec3 cloudCol = mix(vec3(0.97, 0.99, 1.0), uHorizon * 1.1, 0.32);
            col = mix(col, cloudCol, wisp * altMask * (1.0 - uNightMode) * 0.32);
          }

          // Subtle Milky Way / high-altitude starlit nebula band on Starry Night runs
          if (uNightMode > 0.01 && h > 0.04) {
            float bandDist = abs(dir.x * 0.55 + dir.y * 0.65 - 0.38);
            float milky = exp(-bandDist * bandDist * 18.0) * smoothstep(0.04, 0.25, h);
            col += vec3(0.07, 0.11, 0.24) * milky * uNightMode;
          }

          // Subtle high-altitude aurora ribbon in twilight/aurora/night runs
          if (uAurora > 0.01 && h > 0.08) {
            float wave = sin(dir.x * 7.5 + uTime * 0.45 + sin(dir.z * 4.2) * 1.4);
            float band = exp(-pow((h - 0.36 - wave * 0.08) * 6.5, 2.0));
            float shimmer = 0.65 + 0.35 * sin(dir.x * 18.0 - uTime * 1.1);
            vec3 auroraCol = mix(vec3(0.12, 0.92, 0.68), vec3(0.45, 0.48, 1.0), clamp(dir.x * 0.5 + 0.5, 0.0, 1.0));
            col += auroraCol * band * shimmer * uAurora * 0.62;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geom, mat);
  }

  private createDistantPeaks(texLoader: THREE.TextureLoader, maxAniso: number): THREE.Group {
    const grp = new THREE.Group();
    const aniso = Math.min(16, Math.max(1, maxAniso));

    const rockAlbedo = texLoader.load('assets/textures/alpine_rock.png');
    rockAlbedo.colorSpace = THREE.SRGBColorSpace;
    rockAlbedo.wrapS = THREE.RepeatWrapping;
    rockAlbedo.wrapT = THREE.RepeatWrapping;
    rockAlbedo.repeat.set(22, 3);
    rockAlbedo.anisotropy = aniso;

    const rockNormal = texLoader.load('assets/textures/alpine_rock_normal.png');
    rockNormal.wrapS = THREE.RepeatWrapping;
    rockNormal.wrapT = THREE.RepeatWrapping;
    rockNormal.repeat.set(22, 3);
    rockNormal.anisotropy = aniso;

    const rockRough = texLoader.load('assets/textures/alpine_rock_roughness.png');
    rockRough.wrapS = THREE.RepeatWrapping;
    rockRough.wrapT = THREE.RepeatWrapping;
    rockRough.repeat.set(22, 3);
    rockRough.anisotropy = aniso;

    // Continuous sculpted alpine mountain ridge rings with sharp granite cliff/snowfield contrast
    const layers = [
      { dist: 185, baseY: -62, peakH: 68, seed: 1.3, rockHex: 0x42566e, snowHex: 0xf7fbff, radialAmp: 24 },
      { dist: 255, baseY: -72, peakH: 112, seed: 4.7, rockHex: 0x526b88, snowHex: 0xf2f8ff, radialAmp: 32 },
      { dist: 330, baseY: -82, peakH: 152, seed: 9.1, rockHex: 0x6482a6, snowHex: 0xe8f4ff, radialAmp: 38 },
    ];

    const ridgeProfile = (ang: number, seed: number): number => {
      // Multi-octave ridged multifractal alpine skyline (craggy peaks, arêtes, and glacial saddles)
      const r1 = 1.0 - Math.abs(Math.sin(ang * 3.0 + seed));
      const r2 = 1.0 - Math.abs(Math.sin(ang * 7.0 - seed * 1.7));
      const r3 = 1.0 - Math.abs(Math.sin(ang * 13.0 + seed * 2.3));
      const r4 = 1.0 - Math.abs(Math.cos(ang * 23.0 - seed * 0.9));
      const r5 = 0.5 + 0.5 * Math.sin(ang * 37.0 + seed * 3.1);
      const raw = r1 * 0.44 + r2 * 0.28 + r3 * 0.16 + r4 * 0.08 + r5 * 0.04;
      return Math.pow(Math.max(0.05, raw), 1.44);
    };

    const cRock = new THREE.Color();
    const cGranite = new THREE.Color();
    const cSnow = new THREE.Color();
    const tmp = new THREE.Color();

    for (let li = 0; li < layers.length; li++) {
      const layer = layers[li];
      const mat = new THREE.MeshStandardMaterial({
        map: rockAlbedo,
        normalMap: rockNormal,
        normalScale: new THREE.Vector2(1.32 - li * 0.24, 1.32 - li * 0.24),
        roughnessMap: rockRough,
        roughness: 0.84,
        metalness: 0.04,
        vertexColors: true,
        flatShading: false,
        side: THREE.DoubleSide,
      });

      const segAng = 144;
      const segH = 12;
      const vertCount = (segAng + 1) * (segH + 1);
      const positions = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const colors = new Float32Array(vertCount * 3);
      const indices: number[] = [];

      cRock.setHex(layer.rockHex);
      cGranite.setHex(layer.rockHex).multiplyScalar(0.58);
      cSnow.setHex(layer.snowHex);

      for (let i = 0; i <= segAng; i++) {
        const u = i / segAng;
        const ang = u * Math.PI * 2;
        const crestFactor = ridgeProfile(ang, layer.seed);
        const crestH = layer.peakH * (0.28 + 0.92 * crestFactor);
        // Sculpted rocky buttress spurs projecting inward toward the valley
        const spur =
          Math.sin(ang * 9.0 + layer.seed * 1.4) * 0.55 +
          Math.cos(ang * 19.0 - layer.seed * 2.1) * 0.3 +
          Math.sin(ang * 31.0 + layer.seed) * 0.15;

        for (let j = 0; j <= segH; j++) {
          const v = j / segH; // 0 = valley base, 1 = jagged ridge crest
          const idx = i * (segH + 1) + j;

          // Taper radius inward at base so mountain faces slope dramatically toward the player
          const slopeSpread = (1.0 - v) * (46 + li * 16);
          const cragDisp =
            Math.sin(ang * 25.0 + v * 7.5 + layer.seed) * (1.0 - Math.abs(v - 0.5) * 1.6) * 5.2;
          const rad = layer.dist - slopeSpread + spur * layer.radialAmp * (0.35 + 0.65 * (1.0 - v)) + cragDisp;

          const y = layer.baseY + Math.pow(v, 0.92) * crestH;
          const x = Math.cos(ang) * rad;
          const z = Math.sin(ang) * rad;

          positions[idx * 3] = x;
          positions[idx * 3 + 1] = y;
          positions[idx * 3 + 2] = z;

          uvs[idx * 2] = u;
          uvs[idx * 2 + 1] = v;

          // Sharp alpine snowline + deep granite cliff crevices + bright sunlit ridge crests
          const snowNoise = Math.sin(ang * 17.0 + layer.seed) * 0.12 + Math.cos(ang * 29.0 - v * 6.0) * 0.08;
          const snowBlend = THREE.MathUtils.clamp((v - 0.48 + snowNoise) / 0.26, 0, 1);
          const cliffCrevice = 0.5 + 0.5 * Math.sin(ang * 21.0 + v * 5.0 + layer.seed);
          tmp.copy(cGranite).lerp(cRock, Math.pow(cliffCrevice, 0.85));
          tmp.lerp(cSnow, Math.pow(snowBlend, 0.78));

          // Bright snow-dusted base apron transitioning into the foreground slope
          if (v < 0.22) {
            tmp.lerp(cSnow, (1.0 - v / 0.22) * 0.45);
          }

          colors[idx * 3] = tmp.r;
          colors[idx * 3 + 1] = tmp.g;
          colors[idx * 3 + 2] = tmp.b;
        }
      }

      for (let i = 0; i < segAng; i++) {
        for (let j = 0; j < segH; j++) {
          const a = i * (segH + 1) + j;
          const b = (i + 1) * (segH + 1) + j;
          const c = (i + 1) * (segH + 1) + (j + 1);
          const d = i * (segH + 1) + (j + 1);
          indices.push(a, c, b, a, d, c);
        }
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geom.setIndex(indices);
      geom.computeVertexNormals();

      const ridgeMesh = new THREE.Mesh(geom, mat);
      grp.add(ridgeMesh);
    }

    return grp;
  }

  private applyZoneAtmosphere(zone: ZonePalette): void {
    const w = getWeatherConfig(this.weather);
    const tmpCol = new THREE.Color();
    this.isNightRun = Boolean(w.isNight);

    // Sky dome gradient blended with weather variant
    this.skyUniforms.uZenith.value.setHex(zone.zenithColor);
    if (w.zenithOverride !== undefined && w.skyBlend) {
      this.skyUniforms.uZenith.value.lerp(tmpCol.setHex(w.zenithOverride), w.skyBlend);
    }

    this.skyUniforms.uMid.value.setHex(zone.midColor);
    if (w.midOverride !== undefined && w.skyBlend) {
      this.skyUniforms.uMid.value.lerp(tmpCol.setHex(w.midOverride), w.skyBlend);
    }

    this.skyUniforms.uHorizon.value.setHex(zone.horizonColor);
    if (w.horizonOverride !== undefined && w.skyBlend) {
      this.skyUniforms.uHorizon.value.lerp(tmpCol.setHex(w.horizonOverride), w.skyBlend);
    }

    const sunHex = w.sunColorOverride ?? zone.sunColor;
    this.skyUniforms.uSunColor.value.setHex(sunHex);
    this.skyUniforms.uNightMode.value = this.isNightRun ? 1.0 : 0.0;
    this.starUniforms.uOpacity.value = this.isNightRun ? 1.0 : 0.0;
    this.skyUniforms.uAurora.value = this.isNightRun
      ? Math.max(0.32, zone.auroraStrength * w.auroraMult)
      : zone.auroraStrength * w.auroraMult;

    const elev = w.sunElevationOverride ?? zone.sunElevation;
    const az = w.sunAzimuthOverride ?? zone.sunAzimuth;
    const sunDir = new THREE.Vector3(
      Math.cos(elev) * Math.sin(az),
      Math.sin(elev),
      -Math.cos(elev) * Math.cos(az)
    ).normalize();
    this.skyUniforms.uSunDir.value.copy(sunDir);

    this.sunLight.color.setHex(sunHex);
    this.sunLight.intensity = zone.sunIntensity * w.sunIntensityMult;

    // Crisp rim backlight tuned to zone/weather for silhouette separation
    this.rimLight.color.setHex(
      this.isNightRun ? 0x67e8f9 : this.weather === 'golden_hour' ? 0xffd28a : 0xbef0ff
    );
    this.rimLight.intensity = this.isNightRun ? 1.1 : this.weather === 'golden_hour' ? 1.0 : 0.92;
    this.scene.environmentIntensity = this.isNightRun ? 0.38 : 0.68;

    // Disciplined selective bloom: high threshold in daylight keeps snow & pines razor-sharp while glowing sun/neon/flares
    if (this.bloomPass) {
      this.bloomPass.radius = 0.32;
      if (this.isNightRun) {
        this.bloomPass.strength = 0.36;
        this.bloomPass.threshold = 0.96;
      } else if (this.weather === 'golden_hour' || zone.id === 'alpine_sunset') {
        this.bloomPass.strength = 0.24;
        this.bloomPass.threshold = 1.25;
      } else if (zone.auroraStrength > 0.3) {
        this.bloomPass.strength = 0.28;
        this.bloomPass.threshold = 1.15;
      } else {
        this.bloomPass.strength = 0.16;
        this.bloomPass.threshold = 1.55;
      }
    }

    this.hemiLight.color.setHex(zone.hemiSky);
    if (w.hemiSkyOverride !== undefined && w.hemiBlend) {
      this.hemiLight.color.lerp(tmpCol.setHex(w.hemiSkyOverride), w.hemiBlend);
    }
    this.hemiLight.groundColor.setHex(zone.hemiGround);
    if (w.hemiGroundOverride !== undefined && w.hemiBlend) {
      this.hemiLight.groundColor.lerp(tmpCol.setHex(w.hemiGroundOverride), w.hemiBlend);
    }
    // Keep night ambient fill >= 0.92 so dark moonlit slopes & obstacles stay crisp and readable
    this.hemiLight.intensity = Math.max(this.isNightRun ? 0.92 : 1.28, zone.hemiIntensity * w.hemiIntensityMult);

    // Mutate existing FogExp2 in place to avoid shader recompiles
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.setHex(zone.fogColor);
    if (w.fogColorOverride !== undefined && w.fogBlend) {
      fog.color.lerp(tmpCol.setHex(w.fogColorOverride), w.fogBlend);
    }
    this.baseFogDensity = zone.fogDensity * w.fogDensityMult;
    fog.density = this.baseFogDensity;

    // Toggle illuminated neon jump gates & collectible flare sticks on the terrain
    this.terrain.setNightMode(this.isNightRun);
    if (!this.isNightRun) {
      this.flareLight.intensity = 0;
      this.gateLight.intensity = 0;
      this.handheldFlareGroup.visible = false;
    }

    // Combine zone snowfall baseline with weather variant snow density & wind
    const zoneSnowBoost = this.weather === 'clear' ? Math.max(0.65, Math.min(1.4, zone.snowfallIntensity)) : 1.0;
    this.particles.setWeatherParams({
      activeRatio: Math.min(1.0, w.snowActiveRatio * zoneSnowBoost),
      opacity: Math.min(0.98, w.snowOpacity * (this.weather === 'clear' ? Math.max(0.75, zone.snowfallIntensity) : 1.0)),
      flakeScale: w.snowFlakeScale,
      fallSpeed: w.snowFallSpeed,
      windX: w.snowWindX,
      windZ: w.snowWindZ,
      turbulence: w.snowTurbulence,
      colorHex: w.snowColorHex,
    });
  }

  public setWeather(weather: WeatherVariantId): void {
    const cfg = getWeatherConfig(weather);
    this.weather = cfg.id;
    this.progress.weather = cfg.id;
    this.applyZoneAtmosphere(this.levelConfig.zone);
    if (this.isNightRun && this.flareTimer <= 0) {
      this.flareTimer = 12.0;
    }
    this.audio.setNightRunMusic(this.screen === 'playing' && this.isNightRun);
    this.audio.playSfx('ui_click', 0.45, 1.08);
    void saveProgress(this.progress);
    this.emitHud();
    this.syncWindowState();
    if (!this.contextLost && !this.disposed) {
      this.composer.render();
    }
  }

  public setRadioStation(station: RadioStationId): void {
    this.audio.unlock();
    this.audio.setRadioStation(station, true);
    this.progress.radioStation = this.audio.getRadioStation();
    void saveProgress(this.progress);
    this.emitHud();
    this.syncWindowState();
  }

  public cycleRadioStation(): RadioStationId {
    this.audio.unlock();
    const next = this.audio.cycleRadioStation();
    this.progress.radioStation = next;
    void saveProgress(this.progress);
    this.emitHud();
    this.syncWindowState();
    return next;
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.emitHud();
    this.syncWindowState();
    return muted;
  }

  private enhancePropMaterials(
    root: THREE.Object3D | null,
    normalStrength: number,
    roughnessTarget: number,
    addFallbackNormal = true,
    opts?: { fresnelRim?: boolean; contrastBoost?: number }
  ): void {
    if (!root) return;
    const aniso = Math.min(16, Math.max(1, this.renderer.capabilities.getMaxAnisotropy()));
    const visited = new Set<THREE.Material>();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std && std.isMeshStandardMaterial && !visited.has(std)) {
          visited.add(std);
          if (std.map) std.map.anisotropy = aniso;
          if (std.normalMap) std.normalMap.anisotropy = aniso;
          if (std.roughnessMap) std.roughnessMap.anisotropy = aniso;
          if (addFallbackNormal && !std.normalMap && this.detailNormalTex) {
            std.normalMap = this.detailNormalTex;
            std.normalScale = new THREE.Vector2(normalStrength, normalStrength);
          }
          if (!std.roughnessMap && roughnessTarget > 0) {
            std.roughness = Math.max(0.2, Math.min(0.95, roughnessTarget));
          }
          if (opts?.contrastBoost && std.color) {
            const hsl = { h: 0, s: 0, l: 0 };
            std.color.getHSL(hsl);
            // Deepen dark pine greens while preserving bright snow-dusted branches
            if (hsl.l < 0.65) {
              std.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.18), Math.max(0.08, hsl.l * opts.contrastBoost));
            }
          }
          if (opts?.fresnelRim) {
            std.customProgramCacheKey = () => 'rider_fresnel_rim_v1';
            std.onBeforeCompile = (shader) => {
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <dithering_fragment>',
                `float rimNdotV = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
                float rimFactor = pow(1.0 - rimNdotV, 2.85) * 0.34;
                gl_FragColor.rgb += vec3(0.76, 0.93, 1.0) * rimFactor;
                #include <dithering_fragment>`
              );
            };
          }
          std.needsUpdate = true;
        }
      }
    });
  }

  private async decodeGlbImageBlob(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
    if (typeof createImageBitmap === 'function') {
      try {
        return await createImageBitmap(blob, {
          premultiplyAlpha: 'none',
          colorSpaceConversion: 'none',
        });
      } catch {
        // Fall through to data URI <img> decoding if createImageBitmap rejects in a restricted WebView.
      }
    }
    return new Promise<HTMLImageElement>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to decode glTF image data URI'));
        img.src = String(reader.result);
      };
      reader.onerror = () => reject(reader.error || new Error('Failed to read glTF image blob'));
      reader.readAsDataURL(blob);
    });
  }

  private async loadModels(): Promise<void> {
    const loader = new GLTFLoader();
    // Decode embedded GLB bufferView textures directly in memory without creating/fetching blob: URLs,
    // which can fail or abort under sandboxed cross-origin iframe CSP/Test Suite reloads.
    loader.register((rawParser) => {
      const parser = rawParser as unknown as {
        json?: {
          images?: Array<{
            bufferView?: number;
            mimeType?: string;
            extras?: unknown;
          }>;
        };
        sourceCache: Record<number, Promise<THREE.Texture>>;
        getDependency: (type: 'bufferView', index: number) => Promise<ArrayBuffer>;
        loadImageSource: (sourceIndex: number, texLoader: unknown) => Promise<THREE.Texture>;
      };
      const origLoadImageSource = parser.loadImageSource.bind(parser);
      parser.loadImageSource = (sourceIndex: number, texLoader: unknown): Promise<THREE.Texture> => {
        const sourceDef = parser.json?.images?.[sourceIndex];
        if (!sourceDef || sourceDef.bufferView === undefined) {
          return origLoadImageSource(sourceIndex, texLoader);
        }
        if (parser.sourceCache[sourceIndex] !== undefined) {
          return parser.sourceCache[sourceIndex].then((texture) => texture.clone());
        }
        const bufferViewIndex = sourceDef.bufferView;
        const mimeType = sourceDef.mimeType || 'image/png';
        const promise = parser.getDependency('bufferView', bufferViewIndex).then(async (bufferView) => {
          const blob = new Blob([bufferView], { type: mimeType });
          const image = await this.decodeGlbImageBlob(blob);
          const texture = new THREE.Texture(image);
          texture.needsUpdate = true;
          if (typeof sourceDef.extras === 'object' && sourceDef.extras !== null) {
            texture.userData = { ...(sourceDef.extras as Record<string, unknown>) };
          }
          texture.userData.mimeType = mimeType;
          return texture;
        });
        parser.sourceCache[sourceIndex] = promise;
        return promise;
      };
      return { name: 'SNOW_DIRECT_BUFFER_IMAGE' };
    });
    const loadOne = (url: string) =>
      new Promise<THREE.Group | null>((resolve) => {
        loader.load(
          url,
          (gltf) => {
            gltf.scene.traverse((obj) => {
              if ((obj as THREE.Mesh).isMesh) {
                obj.castShadow = true;
                obj.receiveShadow = true;
              }
            });
            resolve(gltf.scene);
          },
          undefined,
          () => resolve(null)
        );
      });

    const [rider, pine, rock, gate, logJam, snowMound, heliModel, canisterModel] = await Promise.all([
      loadOne('assets/models/snowboarder.glb'),
      loadOne('assets/models/pine_tree.glb'),
      loadOne('assets/models/alpine_rock.glb'),
      loadOne('assets/models/ramp_gate.glb'),
      loadOne('assets/models/log_jam.glb'),
      loadOne('assets/models/snow_mound.glb'),
      loadOne('assets/models/rescue_helicopter.glb'),
      loadOne('assets/models/nitro_canister.glb'),
    ]);

    if (this.disposed) return;

    // Apply crisp anisotropic filtering, Fresnel rim lighting on rider, and sharper contrast on alpine pines & rocks
    this.enhancePropMaterials(rider, 0, 0, false, { fresnelRim: true });
    this.enhancePropMaterials(rock, 0.8, 0, false, { contrastBoost: 0.9 });
    this.enhancePropMaterials(pine, 0.42, 0, false, { contrastBoost: 0.84 });
    this.enhancePropMaterials(logJam, 0.55, 0.82, true);
    this.enhancePropMaterials(snowMound, 0.45, 0.58, true);

    if (rider) {
      this.ghost.setRiderTemplate(rider);
      this.riderSpinGroup.remove(this.fallbackBoard);
      rider.scale.setScalar(1.04);
      this.riderSpinGroup.add(rider);
      this.riderBody = rider.getObjectByName('RiderBody') || null;
      this.riderLegs = rider.getObjectByName('RiderLegs') || null;
      this.riderHelmet = rider.getObjectByName('RiderHelmet') || null;
      this.torsoPivot = rider.getObjectByName('TorsoPivot') || null;
      this.frontArmPivot = rider.getObjectByName('FrontArmPivot') || null;
      this.backArmPivot = rider.getObjectByName('BackArmPivot') || null;
      this.frontElbowPivot = rider.getObjectByName('FrontElbowPivot') || null;
      this.backElbowPivot = rider.getObjectByName('BackElbowPivot') || null;

      // Attach handheld flare stick to the rider's articulated back forearm/glove
      if (this.backElbowPivot) {
        this.handheldFlareGroup.position.set(0.12, -0.14, 0.28);
        this.handheldFlareGroup.rotation.set(0.65, 0, -0.2);
        this.backElbowPivot.add(this.handheldFlareGroup);
      } else if (this.backArmPivot) {
        this.handheldFlareGroup.position.set(0.02, -0.44, 0.1);
        this.handheldFlareGroup.rotation.set(0.55, 0, -0.2);
        this.backArmPivot.add(this.handheldFlareGroup);
      }

      // Bind live snowboard / LED sticker / outfit customizer to loaded rig
      this.customizer.bindRider(rider, this.fallbackBoard);
      this.customizer.applyLoadout(
        this.progress.garage.equippedBoard,
        this.progress.garage.equippedLed,
        this.progress.garage.equippedOutfit
      );
    }

    this.heli.setModels(heliModel, canisterModel);

    this.terrain.setAssets({
      pineModel: pine,
      rockModel: rock,
      gateModel: gate,
      logJamModel: logJam,
      snowMoundModel: snowMound,
    });
  }

  private async hydrateStorage(): Promise<void> {
    try {
      const [saved, savedGhost] = await Promise.all([
        loadProgress(),
        loadGhostRun(),
        this.daily.hydrateFromPlatform(),
        ytPlayables.getLanguage(),
      ]);
      if (this.disposed) return;
      this.daily.refreshLocale();
      this.progress = saved;
      this.customizer.applyLoadout(
        this.progress.garage.equippedBoard,
        this.progress.garage.equippedLed,
        this.progress.garage.equippedOutfit
      );
      if (savedGhost) {
        this.ghost.setSavedGhost(savedGhost);
        if (savedGhost.distance > this.progress.ghostBestDistance) {
          this.progress.ghostBestDistance = savedGhost.distance;
        }
        if (savedGhost.score > this.progress.ghostBestScore) {
          this.progress.ghostBestScore = savedGhost.score;
        }
      }
      if (this.progress.highScore > 0) {
        void ytPlayables.sendScore(this.progress.highScore);
      }
      this.mode = saved.mode || 'levels';
      this.currentLevel = Math.max(1, Math.min(saved.unlockedLevel, saved.currentLevel || 1));
      this.weather = saved.weather || 'clear';
      this.audio.setRadioStation(saved.radioStation || 'synthwave', false);
      const isEndlessSlope = this.mode === 'endless' || this.mode === 'ghost' || this.mode === 'daily';
      const activeSeed =
        this.mode === 'ghost'
          ? GHOST_RACE_SEED
          : this.mode === 'daily'
            ? this.daily.getDailySlopeSeed()
            : this.endlessSeed;
      this.levelConfig =
        this.mode === 'halfpipe'
          ? getHalfpipeJamConfig()
          : this.mode === 'avalanche'
            ? getAvalancheChaseConfig(0, this.endlessSeed)
            : isEndlessSlope
              ? getEndlessConfig(0, activeSeed)
              : getLevelConfig(this.currentLevel);
      if (this.screen === 'title') {
        this.applyZoneAtmosphere(this.levelConfig.zone);
        this.avalanche.setChaseMode(this.mode === 'avalanche');
        if (this.mode === 'halfpipe') {
          this.terrain.configureHalfpipeJam();
        } else if (this.mode === 'avalanche') {
          this.terrain.configureAvalancheChase(this.endlessSeed);
        } else if (isEndlessSlope) {
          this.terrain.configureEndless(activeSeed);
        } else {
          this.terrain.configureLevel(this.levelConfig);
        }
        this.resetPlayerTransform();
        this.terrain.update(this.pos.z);
      }
      this.unsubscribeAutoSave = registerAutoSave(() => this.progress);
      this.emitHud();
      this.syncWindowState();
    } catch {
      ytPlayables.logWarning();
    } finally {
      this.hydrated = true;
      this.tryNotifyGameReady();
    }
  }

  public setMode(mode: GameMode): void {
    if (
      mode !== 'endless' &&
      mode !== 'levels' &&
      mode !== 'avalanche' &&
      mode !== 'ghost' &&
      mode !== 'halfpipe' &&
      mode !== 'daily'
    ) {
      return;
    }
    this.mode = mode;
    this.progress.mode = mode;
    this.audio.playSfx(
      'ui_click',
      0.45,
      mode === 'avalanche'
        ? 0.88
        : mode === 'daily'
          ? 1.32
          : mode === 'halfpipe'
            ? 1.26
            : mode === 'ghost'
              ? 1.2
              : mode === 'endless'
                ? 1.1
                : 0.96
    );
    if (this.screen === 'title') {
      const isEndlessSlope = mode === 'endless' || mode === 'ghost' || mode === 'daily';
      const activeSeed =
        mode === 'ghost'
          ? GHOST_RACE_SEED
          : mode === 'daily'
            ? this.daily.getDailySlopeSeed()
            : this.endlessSeed;
      this.levelConfig =
        mode === 'halfpipe'
          ? getHalfpipeJamConfig()
          : mode === 'avalanche'
            ? getAvalancheChaseConfig(0, this.endlessSeed)
            : isEndlessSlope
              ? getEndlessConfig(0, activeSeed)
              : getLevelConfig(this.currentLevel);
      this.applyZoneAtmosphere(this.levelConfig.zone);
      this.avalanche.setChaseMode(mode === 'avalanche');
      if (mode === 'halfpipe') {
        this.terrain.configureHalfpipeJam();
      } else if (mode === 'avalanche') {
        this.terrain.configureAvalancheChase(this.endlessSeed);
      } else if (isEndlessSlope) {
        this.terrain.configureEndless(activeSeed);
      } else {
        this.terrain.configureLevel(this.levelConfig);
      }
      this.resetPlayerTransform();
      this.terrain.update(this.pos.z);
    }
    void saveProgress(this.progress);
    this.emitHud();
    this.syncWindowState();
  }

  // ==================== SNOWBOARD CUSTOMISATION GARAGE ====================
  public openGarage(): void {
    this.audio.unlock();
    this.audio.playSfx('ui_click', 0.55, 1.12);
    if (this.photoMode.active) this.exitPhotoMode();
    if (this.highlights.isPlaying()) this.highlights.stopPlayback();
    if (this.podium.active) this.exitPodium();
    this.garageOpen = true;
    this.garageOrbitYaw = 0.52;
    this.garageAutoSpinPaused = 0;
    this.customizer.applyLoadout(
      this.progress.garage.equippedBoard,
      this.progress.garage.equippedLed,
      this.progress.garage.equippedOutfit
    );
    this.emitHud();
    this.syncWindowState();
  }

  public closeGarage(): void {
    if (!this.garageOpen) return;
    this.audio.playSfx('ui_click', 0.45, 0.94);
    this.garageOpen = false;
    // Restore equipped gear in case user was previewing a locked item
    this.customizer.applyLoadout(
      this.progress.garage.equippedBoard,
      this.progress.garage.equippedLed,
      this.progress.garage.equippedOutfit
    );
    this.emitHud();
    this.syncWindowState();
  }

  public rotateGarage(deltaYaw: number): void {
    if (!this.garageOpen) return;
    this.garageOrbitYaw += deltaYaw;
    this.garageAutoSpinPaused = 2.2;
  }

  public previewGarageItem(category: GarageCategory, itemId: string): void {
    const g = this.progress.garage;
    const board = category === 'boards' ? (itemId as BoardId) : g.equippedBoard;
    const led = category === 'leds' ? (itemId as LedStickerId) : g.equippedLed;
    const outfit = category === 'outfits' ? (itemId as OutfitId) : g.equippedOutfit;
    this.customizer.applyLoadout(board, led, outfit);
    this.audio.playSfx('ui_click', 0.35, 1.18);
  }

  public selectOrUnlockGarageItem(category: GarageCategory, itemId: string): {
    status: 'equipped' | 'unlocked' | 'insufficient';
    needed?: number;
  } {
    this.audio.unlock();
    const g = this.progress.garage;
    if (category === 'boards') {
      const id = itemId as BoardId;
      const def = getBoardDef(id);
      const unlocked = g.unlockedBoards.includes(id);
      if (unlocked) {
        g.equippedBoard = id;
        this.customizer.applyLoadout(g.equippedBoard, g.equippedLed, g.equippedOutfit);
        this.audio.playSfx('ui_click', 0.55, 1.24);
        void saveProgress(this.progress);
        this.emitHud();
        this.syncWindowState();
        return { status: 'equipped' };
      }
      if (this.progress.shredPoints < def.cost) {
        this.audio.playSfx('ui_click', 0.35, 0.7);
        return { status: 'insufficient', needed: def.cost - this.progress.shredPoints };
      }
      this.progress.shredPoints -= def.cost;
      g.unlockedBoards.push(id);
      g.equippedBoard = id;
    } else if (category === 'leds') {
      const id = itemId as LedStickerId;
      const def = getLedDef(id);
      const unlocked = g.unlockedLeds.includes(id);
      if (unlocked) {
        g.equippedLed = id;
        this.customizer.applyLoadout(g.equippedBoard, g.equippedLed, g.equippedOutfit);
        this.audio.playSfx('ui_click', 0.55, 1.24);
        void saveProgress(this.progress);
        this.emitHud();
        this.syncWindowState();
        return { status: 'equipped' };
      }
      if (this.progress.shredPoints < def.cost) {
        this.audio.playSfx('ui_click', 0.35, 0.7);
        return { status: 'insufficient', needed: def.cost - this.progress.shredPoints };
      }
      this.progress.shredPoints -= def.cost;
      g.unlockedLeds.push(id);
      g.equippedLed = id;
    } else {
      const id = itemId as OutfitId;
      const def = getOutfitDef(id);
      const unlocked = g.unlockedOutfits.includes(id);
      if (unlocked) {
        g.equippedOutfit = id;
        this.customizer.applyLoadout(g.equippedBoard, g.equippedLed, g.equippedOutfit);
        this.audio.playSfx('ui_click', 0.55, 1.24);
        void saveProgress(this.progress);
        this.emitHud();
        this.syncWindowState();
        return { status: 'equipped' };
      }
      if (this.progress.shredPoints < def.cost) {
        this.audio.playSfx('ui_click', 0.35, 0.7);
        return { status: 'insufficient', needed: def.cost - this.progress.shredPoints };
      }
      this.progress.shredPoints -= def.cost;
      g.unlockedOutfits.push(id);
      g.equippedOutfit = id;
    }

    this.customizer.applyLoadout(g.equippedBoard, g.equippedLed, g.equippedOutfit);
    this.audio.playGarageUnlock();
    this.particles.emitBurst(this.pos.x, this.pos.y + 1.0, this.pos.z, 24, 0xffca3a, 4.8);
    void saveProgress(this.progress);
    this.emitHud();
    this.syncWindowState();
    return { status: 'unlocked' };
  }

  public addShredPoints(pts: number): void {
    const clean = Math.max(0, Math.round(pts));
    if (clean <= 0) return;
    this.progress.shredPoints += clean;
    this.runShredPointsEarned += clean;
    void saveProgress(this.progress);
    this.emitHud();
    this.syncWindowState();
  }

  // ==================== IN-GAME FREESTYLE PHOTO MODE ====================
  public togglePhotoMode(): void {
    if (this.photoMode.active) {
      this.exitPhotoMode();
    } else if (this.screen === 'playing' && !this.garageOpen && !this.highlights.isPlaying()) {
      this.enterPhotoMode();
    }
  }

  public enterPhotoMode(): void {
    if (this.screen !== 'playing' || this.photoMode.active) return;
    this.audio.unlock();
    this.audio.playSfx('ui_click', 0.5, 1.22);
    this.photoMode.enter(this.camera, this.bloomPass.strength, this.renderer.toneMappingExposure);
    // Silence continuous motion audio while frozen
    this.audio.setGrindIntensity(0);
    this.audio.setCarveIntensity(0);
    this.audio.setWindState(0, 0, 0, false);
    this.audio.setAvalancheProximity(0);
    this.audio.setHeliProximity(0);
    this.photoMode.applyCamera(this.camera, this.pos);
    this.emitHud();
    this.syncWindowState();
  }

  public exitPhotoMode(): void {
    if (!this.photoMode.active) return;
    this.audio.playSfx('ui_click', 0.45, 0.96);
    const restored = this.photoMode.exit(this.camera, this.canvas);
    this.bloomPass.strength = restored.bloomStrength;
    this.renderer.toneMappingExposure = restored.exposure;
    this.emitHud();
    this.syncWindowState();
  }

  public orbitPhotoMode(deltaYaw: number, deltaPitch: number): void {
    if (!this.photoMode.active) return;
    this.photoMode.orbit(deltaYaw, deltaPitch);
    this.photoMode.applyCamera(this.camera, this.pos);
  }

  public setPhotoZoom(dist: number): void {
    if (!this.photoMode.active) return;
    this.photoMode.setDistance(dist);
    this.photoMode.applyCamera(this.camera, this.pos);
    this.emitHud();
  }

  public resetPhotoAngle(): void {
    if (!this.photoMode.active) return;
    this.photoMode.resetAngle();
    this.photoMode.applyCamera(this.camera, this.pos);
    this.emitHud();
  }

  public setPhotoFilter(filter: PhotoFilterId): void {
    if (!this.photoMode.active) return;
    const def = this.photoMode.setFilter(filter, this.canvas);
    this.bloomPass.strength = Math.min(0.65, this.photoMode.getSavedBloomStrength() + def.bloomBoost);
    this.renderer.toneMappingExposure = this.photoMode.getSavedExposure() * def.exposureMult;
    this.audio.playSfx('ui_click', 0.35, 1.15);
    this.emitHud();
    this.syncWindowState();
  }

  public capturePhoto(): string | null {
    if (!this.photoMode.active) return null;
    this.audio.unlock();
    this.audio.playCameraShutter();
    return this.photoMode.captureSnapshot(this.canvas, () => {
      if (!this.contextLost && !this.disposed) {
        this.composer.render();
      }
    });
  }

  // ==================== CINEMATIC HIGHLIGHT REEL ====================
  public startHighlightReel(): boolean {
    if (!this.highlights.hasHighlights()) return false;
    if (this.photoMode.active) this.exitPhotoMode();
    if (this.garageOpen) this.garageOpen = false;
    if (this.podium.active) {
      this.savedPodiumConfig = this.podium.config;
      this.returnToPodiumAfterReplay = true;
      this.exitPodium();
    } else {
      this.returnToPodiumAfterReplay = false;
    }
    this.savedReplayPos.copy(this.pos);
    const started = this.highlights.startPlayback();
    if (!started) {
      if (this.returnToPodiumAfterReplay && this.savedPodiumConfig) {
        this.returnToPodiumAfterReplay = false;
        this.enterPodiumWithConfig(this.savedPodiumConfig);
      }
      return false;
    }
    this.audio.setSlowMoFactor(0.75);
    this.emitHud();
    this.syncWindowState();
    return true;
  }

  public skipHighlightReel(): void {
    if (!this.highlights.isPlaying()) return;
    this.highlights.stopPlayback();
    this.audio.setSlowMoFactor(0);
    this.pos.copy(this.savedReplayPos);
    this.terrain.update(this.pos.z);
    this.updateEnvironmentFollow();
    if (this.returnToPodiumAfterReplay && this.savedPodiumConfig) {
      const cfg = this.savedPodiumConfig;
      this.returnToPodiumAfterReplay = false;
      this.enterPodiumWithConfig(cfg);
      return;
    }
    this.emitHud();
    this.syncWindowState();
  }

  // ==================== VICTORY PODIUM CELEBRATION ====================
  private buildPodiumConfig(beatGhostRecord: boolean): PodiumConfig {
    if (this.mode === 'halfpipe') {
      const avgJudge =
        this.halfpipeHits > 0 ? Math.round((this.halfpipeJudgeSum / this.halfpipeHits) * 10) / 10 : 0;
      const placement: PodiumPlacement =
        this.score >= 5500 || avgJudge >= 8.8 || (this.halfpipeHits >= 4 && this.score >= 3800)
          ? 1
          : this.score >= 2200 || avgJudge >= 7.5 || this.halfpipeHits >= 2
            ? 2
            : 3;
      const title =
        placement === 1
          ? '1ST PLACE • GOLD TROPHY!'
          : placement === 2
            ? '2ND PLACE • SILVER TROPHY!'
            : '3RD PLACE • BRONZE TROPHY!';
      return {
        mode: 'halfpipe',
        placement,
        title,
        subtitle: `HALFPIPE JAM • ${this.halfpipeHits} VERT HITS`,
        finalScore: this.score,
        scoreLabel: ytPlayables.formatNumber(this.score),
        shredPointsEarned: this.runShredPointsEarned,
        stat1Label: 'PEAK AIR',
        stat1Value: `${this.halfpipeBestAir.toFixed(1)}m`,
        stat2Label: 'AVG JUDGE',
        stat2Value: avgJudge > 0 ? avgJudge.toFixed(1) : '—',
      };
    }

    // Ghost Race Podium
    const ghostBest = this.ghost.getHudState().ghostBestDistance;
    const placement: PodiumPlacement = beatGhostRecord
      ? 1
      : !this.caughtByAvalanche || this.distanceMeters >= Math.max(250, ghostBest * 0.72) || this.score >= 2000
        ? 2
        : 3;
    const title =
      placement === 1
        ? '1ST PLACE • GHOST BEATEN!'
        : placement === 2
          ? '2ND PLACE • SILVER PODIUM!'
          : '3RD PLACE • PODIUM FINISH!';
    return {
      mode: 'ghost',
      placement,
      title,
      subtitle: beatGhostRecord ? 'NEW PERSONAL BEST GHOST SAVED!' : `GHOST RACE • ${this.distanceMeters}m`,
      finalScore: this.score,
      scoreLabel: `${ytPlayables.formatNumber(this.distanceMeters)}m`,
      shredPointsEarned: this.runShredPointsEarned,
      stat1Label: 'RUN SCORE',
      stat1Value: ytPlayables.formatNumber(this.score),
      stat2Label: 'BEST COMBO',
      stat2Value: ytPlayables.formatNumber(this.stats.bestCombo),
    };
  }

  private enterPodiumWithConfig(cfg: PodiumConfig): void {
    this.savedPodiumConfig = cfg;
    this.avalanche.setVisible(false);
    this.handheldFlareGroup.visible = false;
    this.ghost.stop();

    const anchorX = this.terrain.getTrackCenterX(this.pos.z);
    const anchorY = this.terrain.getHeight(anchorX, this.pos.z);
    const anchor = new THREE.Vector3(anchorX, anchorY, this.pos.z);

    // Attach 3D trophy to rider's front hand/elbow pivot
    const attachNode = this.frontElbowPivot || this.frontArmPivot || null;
    this.podium.enter(this.scene, anchor, cfg, attachNode);

    // Golden-hour rim lighting & warm spotlight via pooled lights (zero shader recompiles)
    this.sunLight.color.setHex(0xffd28a);
    this.sunLight.intensity = 3.1;
    this.rimLight.color.setHex(0xffe194);
    this.rimLight.intensity = 1.45;
    this.flareLight.color.setHex(0xffc966);
    this.flareLight.intensity = 18.0;
    this.gateLight.color.setHex(0x38bdf8);
    this.gateLight.intensity = 11.0;

    this.podium.getRiderStepWorldPosition(this.podiumRiderPos);
    this.pos.copy(this.podiumRiderPos);
    this.riderRoot.position.copy(this.podiumRiderPos);
    this.riderRoot.rotation.set(0, Math.PI, 0);
    this.riderSpinGroup.rotation.set(0, 0, 0);

    // Place camera in front of the podium immediately for crisp first frame
    const isPortrait = window.innerHeight > window.innerWidth;
    const focusX = THREE.MathUtils.lerp(anchor.x, this.podiumRiderPos.x, isPortrait ? 0.52 : 0.25);
    this.camera.position.set(
      focusX + 0.35,
      anchor.y + (isPortrait ? 3.05 : 2.65),
      anchor.z + (isPortrait ? 9.6 : 6.6)
    );
    this.camera.lookAt(focusX, anchor.y + (isPortrait ? 1.5 : 1.95), anchor.z);
    this.camera.fov = isPortrait ? 58 : 50;
    this.camera.updateProjectionMatrix();

    this.audio.playPodiumFanfare(cfg.placement);
    this.audio.playRiderVoice('stomp');
    this.emitHud();
    this.syncWindowState();
  }

  private exitPodium(): void {
    if (!this.podium.active) return;
    this.podium.exit(this.scene);
    this.flareLight.intensity = 0;
    this.gateLight.intensity = 0;
    this.applyZoneAtmosphere(this.levelConfig.zone);
    this.riderRoot.rotation.set(0, 0, 0);
    this.riderSpinGroup.rotation.set(0, 0, 0);
  }

  public returnToMenu(): void {
    this.audio.playSfx('ui_click', 0.5, 0.95);
    this.returnToPodiumAfterReplay = false;
    this.savedPodiumConfig = null;
    if (this.podium.active) this.exitPodium();
    if (this.photoMode.active) this.exitPhotoMode();
    if (this.highlights.isPlaying()) this.highlights.stopPlayback();
    if (this.garageOpen) this.closeGarage();

    this.screen = 'title';
    this.heliIntroActive = false;
    this.caughtByAvalanche = false;
    this.avalanche.setVisible(false);
    this.ghost.stop();
    this.audio.setNightRunMusic(false);
    this.audio.setSlowMoFactor(0);
    this.audio.setCarveIntensity(0);
    this.audio.setGrindIntensity(0);
    this.audio.setWindState(0, 0, 0, false);
    this.audio.setAvalancheProximity(0);
    this.audio.setHeliProximity(0);

    const isEndlessSlope = this.mode === 'endless' || this.mode === 'ghost' || this.mode === 'daily';
    const activeSeed =
      this.mode === 'ghost'
        ? GHOST_RACE_SEED
        : this.mode === 'daily'
          ? this.daily.getDailySlopeSeed()
          : this.endlessSeed;
    this.levelConfig =
      this.mode === 'halfpipe'
        ? getHalfpipeJamConfig()
        : this.mode === 'avalanche'
          ? getAvalancheChaseConfig(0, this.endlessSeed)
          : isEndlessSlope
            ? getEndlessConfig(0, activeSeed)
            : getLevelConfig(this.currentLevel);
    this.applyZoneAtmosphere(this.levelConfig.zone);
    this.avalanche.setChaseMode(this.mode === 'avalanche');
    if (this.mode === 'halfpipe') {
      this.terrain.configureHalfpipeJam();
    } else if (this.mode === 'avalanche') {
      this.terrain.configureAvalancheChase(this.endlessSeed);
    } else if (isEndlessSlope) {
      this.terrain.configureEndless(activeSeed);
    } else {
      this.terrain.configureLevel(this.levelConfig);
    }
    this.resetPlayerTransform();
    this.terrain.update(this.pos.z);
    this.updateCamera(1);
    this.events.emit('screen', 'title');
    this.emitHud();
    this.syncWindowState();
  }

  // ==================== DAILY TRICK CHALLENGE TRACKER ====================
  private recordDailyProgress(kind: DailyObjectiveKind, amount: number, isAbsolute = false): void {
    if (this.mode !== 'daily' || this.screen !== 'playing') return;
    const rewards = this.daily.recordProgress(kind, amount, isAbsolute);
    for (const r of rewards) {
      this.addShredPoints(r.objective.rewardShredPoints);
      this.audio.playChallengeComplete();
      this.particles.emitBurst(this.pos.x, this.pos.y + 1.2, this.pos.z, 26, 0xffca3a, 6.2);
      this.emitTrickPopup(
        `DAILY: ${r.objective.shortTitle.toUpperCase()}`,
        r.objective.rewardShredPoints,
        'epic',
        'SHRED BONUS'
      );
      if (r.allClearTriggered && r.allClearBonus > 0) {
        this.addShredPoints(r.allClearBonus);
        this.audio.playPodiumFanfare(1);
        this.events.emit('callout', {
          title: 'ALL DAILY CHALLENGES CLEAR!',
          subtitle: `+${r.allClearBonus} BONUS SHRED PTS!`,
          tone: 'perfect',
        });
      }
    }
  }

  private handleSystemPause(): void {
    this.systemPaused = true;
    this.audio.setSystemPaused(true);
    this.input.clearHeldInputs();
    void flushCloudSaveNow();
    this.emitHud();
    this.syncWindowState();
  }

  private handleSystemResume(): void {
    this.systemPaused = false;
    this.audio.setSystemPaused(false);
    this.accumulator = 0;
    this.timer.reset();
    void ytPlayables.getLanguage().then(() => {
      this.daily.refreshLocale();
      this.emitHud();
    });
    this.emitHud();
    this.syncWindowState();
  }

  private tryNotifyGameReady(): void {
    if (this.gameReadySent || this.disposed) return;
    if (this.firstFrameRendered && this.hydrated) {
      this.gameReadySent = true;
      ytPlayables.notifyGameReady();
    }
  }

  private async requestInterstitialSafely(): Promise<void> {
    if (this.adInProgress) return;
    this.adInProgress = true;
    this.audio.setAdPlaying(true);
    this.input.clearHeldInputs();
    this.emitHud();
    try {
      const ok = await ytPlayables.requestInterstitialAd();
      if (ok) {
        this.lastInterstitialMs = Date.now();
      }
    } finally {
      this.adInProgress = false;
      this.audio.setAdPlaying(false);
      this.accumulator = 0;
      this.timer.reset();
      this.emitHud();
    }
  }

  private async maybeShowInterstitialBeforeRun(): Promise<void> {
    if (this.adInProgress) return;
    if (this.completedRuns >= 1 && Date.now() - this.lastInterstitialMs >= 45000) {
      await this.requestInterstitialSafely();
    }
  }

  public async restartWithAd(): Promise<void> {
    if (this.adInProgress) return;
    await this.maybeShowInterstitialBeforeRun();
    this.startRun();
  }

  public async nextLevelWithAd(): Promise<void> {
    if (this.adInProgress) return;
    await this.maybeShowInterstitialBeforeRun();
    this.nextLevel();
  }

  public async claimRewardedSecondWind(): Promise<{ earned: boolean; inPlayables: boolean }> {
    const inPlayables = ytPlayables.isInPlayablesEnv();
    if (this.adInProgress || this.adReviveUsedThisRun || this.screen !== 'gameover' || !this.caughtByAvalanche) {
      return { earned: false, inPlayables };
    }
    this.adInProgress = true;
    this.audio.setAdPlaying(true);
    this.input.clearHeldInputs();
    this.emitHud();

    let earned = false;
    try {
      earned = await ytPlayables.requestRewardedAd(REWARD_IDS.SECOND_WIND);
    } catch {
      earned = false;
    } finally {
      this.adInProgress = false;
      this.audio.setAdPlaying(false);
      this.accumulator = 0;
      this.timer.reset();
    }

    if (!earned) {
      this.emitHud();
      return { earned: false, inPlayables };
    }

    this.adReviveUsedThisRun = true;
    this.reviveInvulnTimer = 2.8;
    this.caughtByAvalanche = false;
    this.screen = 'playing';
    this.paused = false;
    this.wipeoutTimer = 0;
    this.stumbleTimer = 0;
    this.airborne = true;
    this.grinding = false;
    this.activeRail = null;
    this.activeHalfpipeLip = null;
    this.trickYaw = 0;
    this.trickPitch = 0;
    this.trickRoll = 0;
    this.spinVel = 0;
    this.flipVel = 0;
    const trackX = this.terrain.getTrackCenterX(this.pos.z);
    this.pos.x = trackX;
    this.pos.y = this.terrain.getHeight(trackX, this.pos.z) + 1.3;
    this.vx = 0;
    this.vy = 5.4;
    this.speed = Math.max(this.speed, this.levelConfig.baseSpeed + 4);
    this.avalancheZ = this.pos.z + Math.max(34, this.levelConfig.avalancheStartGap);
    this.avalancheDistance = Math.max(34, this.levelConfig.avalancheStartGap);
    this.avalancheDanger = 0.08;
    this.avalanche.setVisible(true);
    this.audio.setNightRunMusic(this.isNightRun);
    this.audio.playGarageUnlock();
    this.particles.emitBurst(this.pos.x, this.pos.y + 0.8, this.pos.z, 30, 0xffca3a, 6.2);
    this.events.emit('screen', 'playing');
    this.events.emit('callout', {
      title: 'SECOND WIND!',
      subtitle: 'OUTRUN THE AVALANCHE!',
      tone: 'perfect',
    });
    this.emitHud();
    this.syncWindowState();
    return { earned: true, inPlayables };
  }

  public async claimRewardedDoubleShred(): Promise<{ earned: boolean; bonus: number; inPlayables: boolean }> {
    const inPlayables = ytPlayables.isInPlayablesEnv();
    if (this.adInProgress || this.adDoubleShredUsedThisRun || this.screen !== 'gameover' || this.runShredPointsEarned < 20) {
      return { earned: false, bonus: 0, inPlayables };
    }
    this.adInProgress = true;
    this.audio.setAdPlaying(true);
    this.input.clearHeldInputs();
    this.emitHud();

    let earned = false;
    try {
      earned = await ytPlayables.requestRewardedAd(REWARD_IDS.DOUBLE_SHRED);
    } catch {
      earned = false;
    } finally {
      this.adInProgress = false;
      this.audio.setAdPlaying(false);
      this.accumulator = 0;
      this.timer.reset();
    }

    if (!earned) {
      this.emitHud();
      return { earned: false, bonus: 0, inPlayables };
    }

    this.adDoubleShredUsedThisRun = true;
    const bonus = this.runShredPointsEarned;
    this.progress.shredPoints += bonus;
    this.runShredPointsEarned += bonus;
    if (this.podium.active && this.podium.config) {
      this.podium.config.shredPointsEarned = this.runShredPointsEarned;
    }
    this.audio.playGarageUnlock();
    void saveProgress(this.progress);
    this.emitHud();
    this.syncWindowState();
    return { earned: true, bonus, inPlayables };
  }

  public async claimRewardedGarageShred(): Promise<{ earned: boolean; bonus: number; inPlayables: boolean }> {
    const inPlayables = ytPlayables.isInPlayablesEnv();
    if (this.adInProgress || !this.garageOpen) {
      return { earned: false, bonus: 0, inPlayables };
    }
    this.adInProgress = true;
    this.audio.setAdPlaying(true);
    this.input.clearHeldInputs();
    this.emitHud();

    let earned = false;
    try {
      earned = await ytPlayables.requestRewardedAd(REWARD_IDS.GARAGE_SHRED);
    } catch {
      earned = false;
    } finally {
      this.adInProgress = false;
      this.audio.setAdPlaying(false);
      this.accumulator = 0;
      this.timer.reset();
    }

    if (!earned) {
      this.emitHud();
      return { earned: false, bonus: 0, inPlayables };
    }

    const bonus = 500;
    this.progress.shredPoints += bonus;
    this.audio.playGarageUnlock();
    this.particles.emitBurst(this.pos.x, this.pos.y + 1.0, this.pos.z, 24, 0xffca3a, 4.8);
    void saveProgress(this.progress);
    this.emitHud();
    this.syncWindowState();
    return { earned: true, bonus, inPlayables };
  }

  public start(): void {
    if (this.disposed) return;
    if (!this.contextLost) {
      this.composer.render();
      if (!this.firstFrameRendered) {
        this.firstFrameRendered = true;
        ytPlayables.notifyFirstFrameReady();
        this.tryNotifyGameReady();
      }
    }
    const loop = (now: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(loop);
      this.timer.update(now);
      const dt = Math.max(0, Math.min(this.timer.getDelta(), 0.05));
      if (!this.paused && !this.systemPaused && !this.adInProgress && !this.contextLost) {
        this.accumulator += dt;
        while (this.accumulator >= FIXED_DT) {
          this.step(FIXED_DT);
          this.accumulator -= FIXED_DT;
        }
      } else {
        this.accumulator = 0;
      }
      if (!this.contextLost) {
        this.composer.render();
        if (!this.firstFrameRendered) {
          this.firstFrameRendered = true;
          ytPlayables.notifyFirstFrameReady();
        }
        this.tryNotifyGameReady();
      }
    };
    this.rafId = requestAnimationFrame(loop);
    this.events.emit('screen', this.screen);
    this.emitHud();
  }

  public selectLevel(level: number): void {
    const clamped = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(level)));
    if (clamped > this.progress.unlockedLevel) return;
    this.mode = 'levels';
    this.progress.mode = 'levels';
    this.currentLevel = clamped;
    this.progress.currentLevel = clamped;
    this.levelConfig = getLevelConfig(clamped);
    this.startRun(clamped, 'levels');
  }

  public nextLevel(): void {
    this.mode = 'levels';
    this.progress.mode = 'levels';
    const target = Math.min(TOTAL_LEVELS, this.currentLevel + 1);
    if (target <= this.progress.unlockedLevel) {
      this.startRun(target, 'levels');
    } else {
      this.startRun(this.currentLevel, 'levels');
    }
  }

  public startRun(levelOverride?: number, modeOverride?: GameMode): void {
    this.audio.unlock();
    this.audio.playSfx('ui_click', 0.6);
    this.returnToPodiumAfterReplay = false;
    this.savedPodiumConfig = null;
    if (this.podium.active) this.exitPodium();
    if (this.garageOpen) this.closeGarage();
    if (this.photoMode.active) this.exitPhotoMode();
    if (this.highlights.isPlaying()) this.highlights.stopPlayback();
    this.highlights.reset();
    this.runShredPointsEarned = 0;
    this.adReviveUsedThisRun = false;
    this.adDoubleShredUsedThisRun = false;
    this.reviveInvulnTimer = 0;

    if (
      modeOverride === 'endless' ||
      modeOverride === 'levels' ||
      modeOverride === 'avalanche' ||
      modeOverride === 'ghost' ||
      modeOverride === 'halfpipe' ||
      modeOverride === 'daily'
    ) {
      this.mode = modeOverride;
      this.progress.mode = modeOverride;
    } else if (typeof levelOverride === 'number' && Number.isFinite(levelOverride)) {
      this.mode = 'levels';
      this.progress.mode = 'levels';
    }

    if (this.mode === 'halfpipe') {
      this.levelConfig = getHalfpipeJamConfig();
      this.applyZoneAtmosphere(this.levelConfig.zone);
      this.terrain.configureHalfpipeJam();
    } else if (this.mode === 'avalanche') {
      this.endlessSeed = (this.endlessSeed + 173) % 99991 + 2011;
      this.lastEndlessZoneIdx = 1;
      this.levelConfig = getAvalancheChaseConfig(0, this.endlessSeed);
      this.applyZoneAtmosphere(this.levelConfig.zone);
      this.terrain.configureAvalancheChase(this.endlessSeed);
    } else if (this.mode === 'ghost') {
      this.lastEndlessZoneIdx = 0;
      this.levelConfig = getEndlessConfig(0, GHOST_RACE_SEED);
      this.applyZoneAtmosphere(this.levelConfig.zone);
      this.terrain.configureEndless(GHOST_RACE_SEED);
    } else if (this.mode === 'daily') {
      this.daily.startRun();
      const dailySeed = this.daily.getDailySlopeSeed();
      this.lastEndlessZoneIdx = 0;
      this.levelConfig = getEndlessConfig(0, dailySeed);
      this.applyZoneAtmosphere(this.levelConfig.zone);
      this.terrain.configureEndless(dailySeed);
    } else if (this.mode === 'endless') {
      this.endlessSeed = (this.endlessSeed + 137) % 99991 + 1009;
      this.lastEndlessZoneIdx = 0;
      this.levelConfig = getEndlessConfig(0, this.endlessSeed);
      this.applyZoneAtmosphere(this.levelConfig.zone);
      this.terrain.configureEndless(this.endlessSeed);
    } else {
      if (typeof levelOverride === 'number' && Number.isFinite(levelOverride)) {
        this.currentLevel = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(levelOverride)));
        this.progress.currentLevel = this.currentLevel;
      }
      this.levelConfig = getLevelConfig(this.currentLevel);
      this.applyZoneAtmosphere(this.levelConfig.zone);
      this.terrain.configureLevel(this.levelConfig);
    }

    this.particles.resetTracks();

    this.screen = 'playing';
    this.score = 0;
    this.distanceMeters = 0;
    this.isNewBest = false;
    this.isNewBestDistance = false;
    this.levelPassed = false;
    this.starsEarned = 0;
    this.caughtByAvalanche = false;
    this.streak = 1;
    this.challengesCompleted = 0;
    this.slalomGatesCleared = 0;
    this.slalomTrickGates = 0;
    this.slalomBoostTimer = 0;
    this.activeChallenge = null;
    this.challengeFeedback = null;
    this.challengeFeedbackTimer = 0;
    this.halfpipeTimeLeft = HALFPIPE_JAM_DURATION;
    this.halfpipeHits = 0;
    this.halfpipeBestAir = 0;
    this.halfpipeCurrentAir = 0;
    this.halfpipeLastJudge = 0;
    this.halfpipeJudgeSum = 0;
    this.wasOnIce = false;
    this.stats = {
      bestCombo: 0,
      tricksStomped: 0,
      perfectLandings: 0,
      wipeouts: 0,
      maxAirMeters: 0,
    };
    this.resetPlayerTransform();

    if (this.mode === 'ghost') {
      this.ghost.startRace(this.terrain);
    } else {
      this.ghost.stop();
    }

    this.audio.setNightRunMusic(this.isNightRun);
    const showAvalanche = this.mode !== 'halfpipe';
    this.avalanche.setChaseMode(this.mode === 'avalanche');
    this.avalanche.setVisible(showAvalanche);
    if (showAvalanche) {
      this.avalanche.update(0.016, this.avalancheZ, this.avalancheSpeed, this.terrain);
    }

    // Launch cinematic helicopter drop-in intro for all downhill mountain runs (levels, endless, avalanche, ghost, daily)
    if (this.mode !== 'halfpipe') {
      this.heliIntroActive = true;
      this.heliIntroElapsed = 0;
      this.heliIntroJumped = false;
      this.heliIntroLanded = false;
      const landX = this.terrain.getTrackCenterX(0);
      this.heliIntroTargetPos.set(landX, this.terrain.getHeight(landX, 0), 0);
      const skidPos = this.heli.startDropIntro(0, this.terrain);
      this.heliIntroStartPos.copy(skidPos);
      this.pos.copy(skidPos);
      this.airborne = true;
      this.terrain.update(0);
      // Frame helicopter, rider on skid, and sweeping downhill alpine valley on frame 1
      this.heli.getHeliPosition(this.heliIntroHeliPos);
      const isPortrait = window.innerHeight > window.innerWidth;
      this.camPos.set(
        this.heliIntroHeliPos.x + (isPortrait ? 5.6 : 6.4),
        this.heliIntroHeliPos.y + 2.1,
        this.heliIntroHeliPos.z + (isPortrait ? 9.4 : 8.2)
      );
      this.camLook.set(this.heliIntroHeliPos.x + 0.35, this.heliIntroHeliPos.y - 0.5, this.heliIntroHeliPos.z - 4.5);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.updateRiderVisuals(1);
      this.updateEnvironmentFollow();
    } else {
      this.heliIntroActive = false;
      this.terrain.update(this.pos.z);
      this.updateCamera(1);
      this.emitRunStartCallout();
      this.audio.playCrowdCheer(0.65, 1.35);
    }

    this.events.emit('screen', 'playing');
    this.emitHud();
    this.syncWindowState();
  }

  private emitRunStartCallout(): void {
    this.events.emit('callout', {
      title:
        this.mode === 'avalanche'
          ? 'AVALANCHE CHASE!'
          : this.mode === 'daily'
            ? 'DAILY CHALLENGE!'
            : this.mode === 'halfpipe'
              ? 'HALFPIPE JAM!'
              : this.mode === 'ghost'
                ? 'GHOST RACE!'
                : this.mode === 'endless'
                  ? 'ENDLESS RUN'
                  : `LEVEL ${this.currentLevel}`,
      subtitle:
        this.mode === 'avalanche'
          ? 'OUTRUN THE WALL OF SNOW!'
          : this.mode === 'daily'
            ? 'COMPLETE OBJECTIVES FOR SHRED PTS!'
            : this.mode === 'halfpipe'
              ? 'VERT AIR CONTEST!'
              : this.mode === 'ghost'
                ? this.ghost.hasSavedGhost()
                  ? 'BEAT YOUR PERSONAL BEST!'
                  : 'BEAT PACE GHOST & SET PB!'
                : this.mode === 'endless'
                  ? 'OUTRUN THE AVALANCHE!'
                  : this.levelConfig.name.toUpperCase(),
      tone: this.mode === 'avalanche' ? 'wipeout' : 'clean',
    });
  }

  public skipHeliIntro(): void {
    if (!this.heliIntroActive || this.screen !== 'playing') return;
    this.heliIntroActive = false;
    this.heliIntroElapsed = HELI_INTRO_DURATION;
    this.heliIntroJumped = true;
    this.heliIntroLanded = true;
    this.heli.finishDropIntro();

    const landX = this.terrain.getTrackCenterX(0);
    const landY = this.terrain.getHeight(landX, 0);
    this.pos.set(landX, landY, 0);
    this.vx = 0;
    this.vy = 0;
    this.speed = this.levelConfig.baseSpeed;
    this.airborne = false;
    this.activeGrab = 'none';
    this.trickYaw = 0;
    this.trickPitch = 0;
    this.trickRoll = 0;
    this.landingCompress = 0.6;
    this.avalancheZ = this.pos.z + this.levelConfig.avalancheStartGap;
    this.avalancheDistance = this.levelConfig.avalancheStartGap;

    this.audio.playBoardSlap('stomp', 0.85);
    this.audio.playSfx('land_clean', 0.72);
    this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, 1.15);
    this.triggerImpactShake(0.12, 0.18, 0.05);
    this.terrain.update(this.pos.z);
    this.updateRiderVisuals(1);
    this.updateCamera(1);
    this.updateEnvironmentFollow();
    this.emitRunStartCallout();
    this.emitHud();
    this.syncWindowState();
  }

  public endRun(caughtByAvalanche = false): void {
    if (this.screen === 'gameover') return;
    this.heliIntroActive = false;
    if (this.photoMode.active) this.exitPhotoMode();

    this.caughtByAvalanche = caughtByAvalanche;
    this.distanceMeters = Math.max(this.distanceMeters, Math.floor(Math.max(0, -this.pos.z)));

    // Bank any live pending combo points if ending upright (not caught by avalanche)
    if (!caughtByAvalanche && this.pendingPoints > 0 && this.wipeoutTimer <= 0) {
      const earned = Math.round(this.pendingPoints * this.streak);
      this.score += earned;
      this.progress.shredPoints += earned;
      this.runShredPointsEarned += earned;
      this.stats.bestCombo = Math.max(this.stats.bestCombo, earned);
      this.stats.tricksStomped++;
      const trickLabel = this.comboLabels.slice(-3).join(' + ') || 'FINISH COMBO';
      this.highlights.markHighlightMoment(trickLabel, earned, this.peakAirHeight, this.airTime);
      this.pendingPoints = 0;
      this.comboLabels = [];
    }

    if (this.mode === 'daily') {
      this.recordDailyProgress('run_score', this.score, true);
    }

    this.highlights.flushPending();
    this.screen = 'gameover';
    this.activeChallenge = null;
    this.challengeFeedback = null;
    this.challengeFeedbackTimer = 0;
    this.slowMoActive = false;
    this.slowMoIntensity = 0;
    this.nitroTimer = 0;
    this.slalomBoostTimer = 0;
    this.heliRescuing = false;
    this.heliRescueTimer = 0;
    this.heli.reset();
    this.audio.setNightRunMusic(false);
    this.audio.setSlowMoFactor(0);
    this.audio.setCarveIntensity(0);
    this.audio.setGrindIntensity(0);
    this.audio.setWindState(0, 0, 0, false);
    this.audio.setAvalancheProximity(0);
    this.audio.setHeliProximity(0);

    if (caughtByAvalanche) {
      this.starsEarned = 0;
      this.levelPassed = false;
      this.pendingPoints = 0;
      this.comboLabels = [];
      this.audio.playSfx('wipeout', 0.92, 0.78);
      this.audio.playBoardSlap('bail', 1.25);
      this.audio.playRiderVoice('bail');
      this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, 1.8);
      this.particles.emitBurst(this.pos.x, this.pos.y + 1.2, this.pos.z, 34, 0xf0f9ff, 7.5);
    } else if (this.mode === 'levels') {
      this.starsEarned = calculateStars(this.score, this.levelConfig);
      this.levelPassed = this.starsEarned >= 1;
    }

    let beatGhostRecord = false;
    if (this.mode === 'halfpipe') {
      const roundedBestAir = Math.round(this.halfpipeBestAir * 10) / 10;
      if (this.score > this.progress.halfpipeBestScore) {
        this.progress.halfpipeBestScore = this.score;
        this.isNewBest = true;
      }
      if (roundedBestAir > this.progress.halfpipeBestAir) {
        this.progress.halfpipeBestAir = roundedBestAir;
        this.isNewBestDistance = true;
      }
      this.audio.playCrowdCheer(1.05, 1.9);
      this.audio.playSfx('land_perfect', 0.82, 1.06);
      this.particles.emitBurst(this.pos.x, this.pos.y + 1.6, this.pos.z, 32, 0xffca3a, 6.8);
    } else if (this.mode === 'ghost') {
      const ghostResult = this.ghost.finishRace(this.distanceMeters, this.score, this.pos);
      beatGhostRecord = ghostResult.beatGhost;
      if (this.distanceMeters > this.progress.ghostBestDistance) {
        this.progress.ghostBestDistance = this.distanceMeters;
        this.isNewBestDistance = true;
      }
      if (this.score > this.progress.ghostBestScore) {
        this.progress.ghostBestScore = this.score;
      }
      if (ghostResult.newGhostRun) {
        void saveGhostRun(ghostResult.newGhostRun);
      }
      if (ghostResult.beatGhost) {
        this.audio.playGhostRecordSfx();
        this.particles.emitBurst(this.pos.x, this.pos.y + 1.5, this.pos.z, 32, 0x38e8ff, 7.0);
      }
    } else if (this.mode === 'avalanche') {
      if (this.distanceMeters > this.progress.avalancheBestDistance) {
        this.progress.avalancheBestDistance = this.distanceMeters;
        this.isNewBestDistance = true;
      }
      if (this.score > this.progress.avalancheBestScore) {
        this.progress.avalancheBestScore = this.score;
        this.isNewBest = true;
      }
    } else if (this.mode === 'endless' || this.mode === 'daily') {
      if (this.distanceMeters > this.progress.bestDistance) {
        this.progress.bestDistance = this.distanceMeters;
        this.isNewBestDistance = true;
      }
      if (this.score > this.progress.endlessHighScore) {
        this.progress.endlessHighScore = this.score;
        this.isNewBest = true;
      }
    } else {
      const prevBestLvl = this.progress.bestScores[this.currentLevel] || 0;
      if (this.score > prevBestLvl) {
        this.progress.bestScores[this.currentLevel] = this.score;
      }

      if (this.levelPassed) {
        const prevStars = this.progress.stars[this.currentLevel] || 0;
        if (this.starsEarned > prevStars) {
          this.progress.stars[this.currentLevel] = this.starsEarned;
        }
        if (this.currentLevel >= this.progress.unlockedLevel && this.currentLevel < TOTAL_LEVELS) {
          this.progress.unlockedLevel = this.currentLevel + 1;
        }
        this.audio.playSfx('land_perfect', 0.85, 1.08);
        this.particles.emitBurst(this.pos.x, this.pos.y + 1.5, this.pos.z, 28, 0xffd24d, 6.5);
      } else if (!caughtByAvalanche) {
        this.audio.playSfx('wipeout', 0.55, 0.85);
      }
    }

    if (this.score > this.progress.highScore) {
      this.progress.highScore = this.score;
      this.isNewBest = true;
    }

    this.completedRuns++;
    if (this.score > 0) {
      void ytPlayables.sendScore(this.score);
    }

    void saveProgress(this.progress);

    // Victory Podium Celebration Scene triggers automatically after Halfpipe Jam or Ghost Race!
    if (this.mode === 'halfpipe' || this.mode === 'ghost') {
      const podiumCfg = this.buildPodiumConfig(beatGhostRecord);
      this.enterPodiumWithConfig(podiumCfg);
      this.events.emit('screen', 'gameover');
      this.emitHud();
      this.syncWindowState();
      return;
    }

    // Auto-trigger Cinematic Slow-Motion Highlight Reel after completing a high-scoring run in other modes
    const qualifyHighlight =
      !caughtByAvalanche &&
      this.highlights.hasHighlights() &&
      (this.levelPassed || this.isNewBest || this.score >= 900);

    if (qualifyHighlight) {
      this.savedReplayPos.copy(this.pos);
      this.highlights.startPlayback();
      this.audio.setSlowMoFactor(0.75);
    }

    this.events.emit('screen', 'gameover');
    this.emitHud();
    this.syncWindowState();
  }

  private resetPlayerTransform(): void {
    this.pos.set(this.terrain.getTrackCenterX(0), this.terrain.getHeight(0, 0), 0);
    this.vx = 0;
    this.vy = 0;
    this.speed = this.levelConfig.baseSpeed;
    this.airborne = false;
    this.airTime = 0;
    this.lastRampId = -1;
    this.lastWindLipId = -1;
    this.lastObstacleHitId = -1;
    this.lastObstacleHopId = -1;
    this.stumbleTimer = 0;
    this.popBoostTimer = 0;
    this.carveAngle = 0;
    this.onIce = false;
    this.landingCompress = 0;
    this.stompCelebrationTimer = 0;
    this.wipeoutTimer = 0;
    this.nitroTimer = 0;
    this.nitroTrailAccum = 0;
    this.slalomBoostTimer = 0;
    this.ghostTrailAccum = 0;
    this.heliRescuing = false;
    this.heliRescueTimer = 0;
    this.heliRescueCooldown = 0;
    this.rotorWashAccum = 0;
    this.heli.reset();
    this.grinding = false;
    this.activeRail = null;
    this.activeHalfpipeLip = null;
    this.lastRailId = -1;
    this.railExitCooldown = 0;
    this.grindTime = 0;
    this.grindLabel = '';
    this.grindVariation = 'none';
    this.grindBoardYaw = 0;
    this.grindBoardPitch = 0;
    this.grindBalance = 0;
    this.boardslideAwarded = false;
    this.tailpressAwarded = false;
    this.slowMoIntensity = 0;
    this.slowMoActive = false;
    this.slowMoElapsed = 0;
    this.slowMoTriggeredThisJump = false;
    this.launchedFromBigFeature = false;
    this.camCutMode = 'chase';
    this.camCutBlend = 0;
    this.camCutOrbitPhase = 0;
    this.stompHoldTimer = 0;
    this.hadBigAirThisJump = false;
    this.activeChallenge = null;
    this.challengeFeedback = null;
    this.challengeFeedbackTimer = 0;
    this.flareTimer = this.isNightRun ? 12.0 : 0;
    this.flareSparkAccum = 0;
    this.nightTrailAccum = 0;
    this.lastNeonGateId = -1;
    this.inHalfpipe = false;
    this.lastHalfpipeWallSide = 0;
    this.halfpipeLaunchCooldown = 0;
    this.boardNormalRoll = 0;
    this.boardNormalPitch = -this.levelConfig.slopeGrade;

    // Reset chasing avalanche behind the starting line using level-scaled head start
    const startGap = this.levelConfig.avalancheStartGap;
    this.avalancheZ = this.pos.z + startGap;
    this.avalancheSpeed = this.levelConfig.baseSpeed * this.levelConfig.avalancheSpeedRatio;
    this.avalancheDistance = startGap;
    this.avalancheDanger = 0;
    this.caughtByAvalanche = false;

    this.audio.setSlowMoFactor(0);
    this.audio.setGrindIntensity(0);
    this.audio.setWindState(0, 0, 0, false);
    this.audio.setAvalancheProximity(0);
    this.audio.setHeliProximity(0);
    this.impactShakeElapsed = 0;
    this.impactShakeDuration = 0;
    this.impactShakeAmp = 0;
    this.impactDropOffset = 0;
    this.currentCameraShake = 0;
    this.resetAirTricks();
  }

  private triggerImpactShake(amplitude: number, duration: number, dropPunch = 0): void {
    const remainingRatio =
      this.impactShakeDuration > 0
        ? Math.max(0, 1 - this.impactShakeElapsed / this.impactShakeDuration)
        : 0;
    const currentEffective = this.impactShakeAmp * remainingRatio * remainingRatio;
    if (amplitude >= currentEffective * 0.85) {
      this.impactShakeAmp = Math.max(amplitude, currentEffective);
      this.impactShakeDuration = Math.max(duration, 0.1);
      this.impactShakeElapsed = 0;
    }
    if (dropPunch > 0) {
      this.impactDropOffset = Math.max(this.impactDropOffset, dropPunch);
    }
  }

  private emitTrickPopup(
    name: string,
    points: number | undefined,
    tier: TrickPopupTier,
    badge?: string,
    variant?: string
  ): void {
    const comboCount = Math.max(1, this.comboLabels.length);
    const multiplier = Math.max(1, this.streak);
    this.events.emit('trickPopup', {
      name,
      points,
      badge,
      tier,
      variant,
      comboCount,
      multiplier,
    });

    // Procedural Web Audio trick popup whoosh-pop chime (escalates pitch with combo & multiplier)
    this.audio.playTrickPopupSfx(tier, comboCount, multiplier);

    // Trigger ascending combo multiplier synth chime when multiplier badge activates or increments
    const comboKey = `${multiplier}:${comboCount}`;
    if ((comboCount >= 2 || multiplier > 1) && comboKey !== this.lastComboSfxKey) {
      this.lastComboSfxKey = comboKey;
      this.audio.playComboMultiplierSfx(multiplier, comboCount, 0.06);
    }

    this.emitHud();
  }

  private resetAirTricks(): void {
    this.trickYaw = 0;
    this.trickPitch = 0;
    this.trickRoll = 0;
    this.offAxisRoll = 0;
    this.activeFlipStyle = 'none';
    this.spinVel = 0;
    this.flipVel = 0;
    this.totalSpinRad = 0;
    this.totalFlipRad = 0;
    this.spinMilestones = 0;
    this.flipMilestones = 0;
    this.activeGrab = 'none';
    this.previousGrabThisJump = null;
    this.lastFlipLabelThisJump = null;
    this.grabComboKeys.clear();
    this.airTimeTickAccum = 0;
    this.airTimeMilestoneIdx = 0;
    this.grabHoldTime = 0;
    this.grabWasHeld = false;
    this.grabBufferTimer = 0;
    this.grabReleaseGrace = 0;
    this.grabChainCount = 0;
    this.grabBlend = 0;
    this.jumpUniqueGrabs.clear();
    this.airHeightMilestoneIdx = 0;
    this.railComboChain = 0;
    this.exitedFromRail = false;
    this.railToAirAwarded = false;
    this.railKinkAwarded = false;
    this.pendingPoints = 0;
    this.comboLabels = [];
    this.lastComboSfxKey = '';
    this.jumpBackflips = 0;
    this.bigAirVoicePlayedThisJump = false;
  }

  public sim(seconds: number): void {
    if (this.disposed) return;
    const steps = Math.max(1, Math.round(seconds / FIXED_DT));
    for (let i = 0; i < steps; i++) {
      this.step(FIXED_DT);
    }
    if (!this.contextLost) {
      this.composer.render();
    }
  }

  private resolveGrindVariation(fromAir: boolean, inp: InputState): Exclude<GrindVariation, 'none'> {
    const yawErrDeg = Math.abs(THREE.MathUtils.radToDeg(landingYawError(this.trickYaw)));
    const pitchNorm = normalizeAngle(this.trickPitch);
    // Tailpress: leaning back (S/Down/drag down) or pitched back on contact
    if (inp.leanY < -0.25 || inp.flipY < -0.22 || (fromAir && pitchNorm < -0.22)) {
      return 'tailpress';
    }
    // Boardslide: landed rotated sideways, or approaching at a sharp carve angle / steering hard
    if (
      (fromAir && yawErrDeg >= 32) ||
      (!fromAir && (Math.abs(this.vx) > 5.2 || Math.abs(this.carveAngle) > 0.3)) ||
      Math.abs(inp.steerX) > 0.65
    ) {
      return 'boardslide';
    }
    return '50-50';
  }

  private trySnapToRail(fromAir: boolean, inp: InputState): boolean {
    if (this.railExitCooldown > 0 || this.wipeoutTimer > 0 || this.heliRescuing) return false;

    // 1. Check alpine park / urban modular steel rails
    const rail = this.terrain.getRailAtZ(this.pos.z, this.pos.x);
    if (rail && rail.id !== this.lastRailId && this.pos.z >= rail.zEnd + 1.2) {
      const sample = this.terrain.sampleRail(rail, this.pos.z);
      const dx = Math.abs(this.pos.x - sample.x);
      const dy = this.pos.y - sample.y;
      const boxExtra = rail.style === 'flat_box' || rail.style === 'kink_box' ? 0.36 : 0;

      if (fromAir) {
        // Generous snap tolerance during rail-to-rail transfers so urban jib lines chain smoothly
        const maxDx = (this.exitedFromRail ? 1.95 : 1.55) + boxExtra;
        const maxDy = this.exitedFromRail ? 1.75 : 1.5;
        if (dx <= maxDx && dy >= -0.85 && dy <= maxDy && this.vy <= 5.6) {
          this.startGrind(rail, sample.slopePitch, fromAir, inp);
          return true;
        }
      } else {
        if (this.pos.z >= rail.zStart - 3.8 && dx <= 1.38 + boxExtra) {
          this.startGrind(rail, sample.slopePitch, fromAir, inp);
          return true;
        }
      }
    }

    // 2. Check halfpipe lip coping grind when airborne near the orange coping lip (disabled in Halfpipe Jam so vert hits land cleanly into transitions)
    if (fromAir && this.vy <= 5.4 && this.mode !== 'halfpipe') {
      const hpInfo = this.terrain.getHalfpipeInfo(this.pos.x, this.pos.z);
      if (hpInfo && hpInfo.blend >= 0.65 && hpInfo.wallSide !== 0 && hpInfo.wallProgress >= 0.78) {
        const lipX = hpInfo.centerX + hpInfo.wallSide * hpInfo.lipDist;
        const lipY = this.terrain.getBaseSlopeHeight(lipX, this.pos.z) + 0.14;
        const dxLip = Math.abs(this.pos.x - lipX);
        const dyLip = this.pos.y - lipY;
        if (dxLip <= 1.55 && dyLip >= -0.7 && dyLip <= 1.55 && this.pos.z > hpInfo.hp.zEnd + 8) {
          this.startHalfpipeLipGrind(hpInfo, inp);
          return true;
        }
      }
    }

    return false;
  }

  private applyGrindVariationStart(
    variation: Exclude<GrindVariation, 'none'>,
    isPipeLip: boolean,
    steerHint: number
  ): void {
    this.grindVariation = variation;
    this.boardslideAwarded = variation === 'boardslide';
    this.tailpressAwarded = variation === 'tailpress';
    const lipBonus = isPipeLip ? 60 : 0;
    const badge = isPipeLip ? 'PIPE LIP' : 'RAIL';

    if (variation === 'boardslide') {
      const sign =
        Math.abs(steerHint) > 0.2 ? -Math.sign(steerHint) : Math.sin(this.trickYaw) >= 0 ? 1 : -1;
      this.grindBoardYaw = sign * (Math.PI * 0.5);
      this.grindBoardPitch = 0;
      this.grindLabel = 'BOARDSLIDE';
      const pts = 280 + lipBonus;
      this.pendingPoints += pts;
      this.pushComboLabel('BOARDSLIDE');
      this.emitTrickPopup('BOARDSLIDE', pts, 'rail', badge);
    } else if (variation === 'tailpress') {
      this.grindBoardYaw = 0;
      this.grindBoardPitch = 0.42; // Nose lifted high!
      this.grindLabel = 'TAILPRESS';
      const pts = 320 + lipBonus;
      this.pendingPoints += pts;
      this.pushComboLabel('TAILPRESS');
      this.emitTrickPopup('TAILPRESS', pts, 'rail', isPipeLip ? 'PIPE PRESS' : 'PRESS');
    } else {
      this.grindBoardYaw = 0;
      this.grindBoardPitch = 0;
      this.grindLabel = '50-50 GRIND';
      const pts = 200 + lipBonus;
      this.pendingPoints += pts;
      this.pushComboLabel('50-50 GRIND');
      this.emitTrickPopup('50-50 GRIND', pts, 'rail', badge);
    }
  }

  private startGrind(rail: RailDef, slopePitch: number, fromAir: boolean, inp: InputState): void {
    const variation = this.resolveGrindVariation(fromAir, inp);
    const isRailTransfer = fromAir && this.exitedFromRail;

    this.grinding = true;
    this.activeRail = rail;
    this.activeHalfpipeLip = null;
    this.airborne = false;
    this.slowMoActive = false;
    this.vy = 0;
    this.grindTime = 0;
    this.grindSlopePitch = slopePitch;
    this.grindBalance = 0;
    this.grindSparkAccum = 0;
    this.railKinkAwarded = false;
    this.exitedFromRail = false;
    this.railToAirAwarded = false;
    this.spinVel = 0;
    this.flipVel = 0;
    this.trickPitch = 0;
    this.trickRoll = 0;
    this.activeGrab = 'none';
    this.grabWasHeld = false;
    this.grabBlend = 0;
    this.landingCompress = 0.35;

    if (isRailTransfer) {
      this.railComboChain++;
      this.streak = Math.min(8, this.streak + 1);
      const transferPts = 320 + this.railComboChain * 120;
      const transferLabel =
        this.railComboChain >= 3 ? 'TRIPLE TRANSFER!' : this.railComboChain === 2 ? 'DOUBLE TRANSFER!' : 'RAIL TRANSFER!';
      this.pendingPoints += transferPts;
      this.pushComboLabel(transferLabel);
      this.emitTrickPopup(transferLabel, transferPts, 'epic', `JIB CHAIN ×${this.streak}`);
    } else {
      this.railComboChain = 1;
    }

    this.applyGrindVariationStart(variation, false, inp.steerX);
    this.recordDailyProgress('rail_grind', 1);
    if (rail.style === 'rainbow') {
      this.recordDailyProgress('rainbow_rail', 1);
    }

    this.speed = Math.min(this.levelConfig.maxSpeed, Math.max(this.speed + 2.4, this.levelConfig.baseSpeed + 2.2));
    this.audio.setCarveIntensity(0);
    this.audio.playRailClink();
    this.audio.setGrindIntensity(0.92, this.speed / this.levelConfig.baseSpeed, this.grindVariation);
    this.particles.emitRailLockIn(this.pos.x, this.pos.y, this.pos.z);
    try {
      navigator.vibrate?.(14);
    } catch {
      // Ignore
    }
  }

  private startHalfpipeLipGrind(hpInfo: HalfpipeInfo, inp: InputState): void {
    const variation = this.resolveGrindVariation(true, inp);

    this.grinding = true;
    this.activeRail = null;
    this.activeHalfpipeLip = { hp: hpInfo.hp, side: hpInfo.wallSide };
    this.airborne = false;
    this.slowMoActive = false;
    this.vy = 0;
    this.grindTime = 0;
    this.grindSlopePitch = -this.levelConfig.slopeGrade;
    this.grindBalance = 0;
    this.grindSparkAccum = 0;
    this.spinVel = 0;
    this.flipVel = 0;
    this.trickPitch = 0;
    this.trickRoll = 0;
    this.activeGrab = 'none';
    this.grabWasHeld = false;
    this.grabBlend = 0;
    this.landingCompress = 0.35;

    this.applyGrindVariationStart(variation, true, inp.steerX);

    this.speed = Math.min(this.levelConfig.maxSpeed, Math.max(this.speed + 2.0, this.levelConfig.baseSpeed + 2.0));
    this.audio.setCarveIntensity(0);
    this.audio.playRailClink();
    this.audio.setGrindIntensity(0.92, this.speed / this.levelConfig.baseSpeed, this.grindVariation);
    this.particles.emitRailLockIn(this.pos.x, this.pos.y, this.pos.z);
    try {
      navigator.vibrate?.(14);
    } catch {
      // Ignore
    }
  }

  private exitGrind(ollie: boolean): void {
    if (!this.activeRail && !this.activeHalfpipeLip) return;
    const railId = this.activeRail ? this.activeRail.id : -1;
    const pipeLipSide = this.activeHalfpipeLip ? this.activeHalfpipeLip.side : 0;

    this.grinding = false;
    this.activeRail = null;
    this.activeHalfpipeLip = null;
    this.grindVariation = 'none';
    this.grindBoardPitch = 0;
    if (railId >= 0) {
      this.lastRailId = railId;
      this.exitedFromRail = true;
      this.railToAirAwarded = false;
    }
    // Brief cooldown prevents re-snapping to the same rail while allowing instant rail-to-rail transfers
    this.railExitCooldown = 0.14;
    this.audio.setGrindIntensity(0);
    if (ollie) {
      this.audio.playRailRelease();
    }

    if (pipeLipSide !== 0) {
      // Drop smoothly back into the halfpipe bowl
      this.vx = -pipeLipSide * (ollie ? 7.8 : 5.4);
      this.halfpipeLaunchCooldown = 0.45;
    }

    this.trickYaw = this.grindBoardYaw * 0.25;
    this.launchAir(ollie ? 11.8 : 5.4, ollie, true, false);
    if (ollie) {
      this.pendingPoints += 140;
      this.pushComboLabel(pipeLipSide !== 0 ? 'LIP POP' : 'RAIL POP');
      this.emitTrickPopup(pipeLipSide !== 0 ? 'LIP POP' : 'RAIL POP', 140, 'rail', 'TRANSITION');
    }
  }

  private updateSlowMo(dt: number, heightAbove: number): void {
    const SLOW_MO_DURATION = 0.9;
    const EASE_IN = 0.16;
    const EASE_OUT = 0.24;

    if (this.slowMoActive) {
      this.slowMoElapsed += dt;
      const approachingGround = this.vy < -2.2 && heightAbove < 3.5;
      if (!this.airborne || this.grinding || approachingGround || this.slowMoElapsed >= SLOW_MO_DURATION) {
        this.slowMoActive = false;
      }
    }

    if (this.slowMoActive) {
      let target = 1.0;
      if (this.slowMoElapsed < EASE_IN) {
        const t = this.slowMoElapsed / EASE_IN;
        target = t * t * (3 - 2 * t);
      } else if (this.slowMoElapsed > SLOW_MO_DURATION - EASE_OUT) {
        const t = Math.max(0, (SLOW_MO_DURATION - this.slowMoElapsed) / EASE_OUT);
        target = t * t * (3 - 2 * t);
      }
      this.slowMoIntensity = THREE.MathUtils.lerp(this.slowMoIntensity, target, Math.min(1, dt * 14));
    } else {
      this.slowMoIntensity = Math.max(0, this.slowMoIntensity - dt * 5.2);
    }

    this.audio.setSlowMoFactor(this.slowMoIntensity);
  }

  private triggerWipeout(title = 'WIPEOUT!'): void {
    this.stats.wipeouts++;
    this.streak = 1;
    this.wipeoutTimer = 1.0;
    this.triggerImpactShake(0.42, 0.45, 0.16);
    this.pendingPoints = 0;
    this.comboLabels = [];
    this.railComboChain = 0;
    this.exitedFromRail = false;
    this.railToAirAwarded = false;
    this.railKinkAwarded = false;
    this.airborne = false;
    this.grinding = false;
    this.activeRail = null;
    this.activeHalfpipeLip = null;
    this.grindVariation = 'none';
    this.grindBoardPitch = 0;
    this.slowMoActive = false;
    this.camCutMode = 'chase';
    this.stompHoldTimer = 0;
    this.audio.setGrindIntensity(0);
    this.audio.playSfx('wipeout', 0.85);
    this.audio.playBoardSlap('bail', 1.15);
    this.audio.playRiderVoice('bail');
    this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, 1.55);
    this.events.emit('callout', { title, tone: 'wipeout' });
    try {
      navigator.vibrate?.(45);
    } catch {
      // Ignore
    }
  }

  public triggerAvalancheRescue(): void {
    if (this.screen !== 'playing' || this.heliRescuing) return;
    this.heliRescuing = true;
    this.heliRescueTimer = HELI_RESCUE_DURATION;
    this.heliRescueCooldown = HELI_RESCUE_COOLDOWN;
    this.wipeoutTimer = 0;
    this.stumbleTimer = 0;
    this.grinding = false;
    this.activeRail = null;
    this.activeHalfpipeLip = null;
    this.grindVariation = 'none';
    this.grindBoardPitch = 0;
    this.airborne = true;
    this.slowMoActive = false;
    this.camCutMode = 'chase';
    this.stompHoldTimer = 0;
    this.trickYaw = 0;
    this.trickPitch = 0;
    this.trickRoll = 0;
    this.spinVel = 0;
    this.flipVel = 0;
    this.activeGrab = 'none';
    this.vy = 0;

    // Push avalanche back slightly as the helicopter surges the rider downhill
    this.avalancheZ = Math.max(this.avalancheZ, this.pos.z + 16);
    this.heli.startAvalancheRescue(this.pos);
    this.audio.setGrindIntensity(0);
    this.audio.setCarveIntensity(0);
    this.audio.playHeliRescue();
    this.particles.emitRotorWash(this.pos.x, this.pos.y, this.pos.z);
    this.triggerImpactShake(0.24, 0.35, 0.08);
    this.events.emit('callout', {
      title: 'HELI RESCUE!',
      subtitle: 'AVALANCHE EVADED!',
      tone: 'perfect',
    });
    this.emitTrickPopup('AIRLIFT SAVE', 400, 'epic', 'RESCUE');
    this.score += 400;
    try {
      navigator.vibrate?.([25, 30, 35]);
    } catch {
      // Ignore
    }
  }

  private awardNeonGateBonus(rampId: number): void {
    if (!this.isNightRun || rampId === this.lastNeonGateId) return;
    this.lastNeonGateId = rampId;
    const gateColor = this.terrain.getRampGateColor(rampId);
    this.pendingPoints += 300;
    this.pushComboLabel('NEON GATE');
    this.emitTrickPopup('NEON GATE', 300, 'epic', 'NIGHT BONUS');
    this.particles.emitNeonGateBurst(this.pos.x, this.pos.y + 0.4, this.pos.z, gateColor);
    this.audio.playNeonGateLaunch();
    this.audio.playCrowdCheer(0.72, 1.35);
  }

  private updateStuntChallenges(dt: number, simDt: number): void {
    if (this.challengeFeedbackTimer > 0) {
      this.challengeFeedbackTimer = Math.max(0, this.challengeFeedbackTimer - dt);
      if (this.challengeFeedbackTimer <= 0) {
        this.challengeFeedback = null;
      }
    }

    const challenges = this.terrain.getStuntChallenges();
    // 1. Activate upcoming challenge when approaching within 82m of the glowing neon gate
    if (!this.activeChallenge) {
      for (let i = 0; i < challenges.length; i++) {
        const ch = challenges[i];
        if (ch.status !== 'pending') continue;
        const dist = this.pos.z - ch.z;
        if (dist > 0 && dist <= 82) {
          ch.status = 'active';
          ch.stuntDone = false;
          ch.timeLimit = Math.max(3.2, dist / Math.max(16, this.speed) + 0.95);
          ch.timeLeft = ch.timeLimit;
          this.activeChallenge = ch;
          this.challengeFeedback = null;
          this.challengeFeedbackTimer = 0;
          break;
        }
      }
    }

    const ch = this.activeChallenge;
    if (!ch) return;

    // 2. Countdown timer while approaching the gate
    if (ch.timeLeft > 0) {
      ch.timeLeft = Math.max(0, ch.timeLeft - simDt);
    }

    // 3. Check stunt requirement fulfillment before crossing the gate
    if (!ch.stuntDone && ch.timeLeft > 0) {
      let satisfied = false;
      if (ch.kind === 'grab' && ch.targetGrab) {
        satisfied = this.activeGrab === ch.targetGrab;
      } else if (ch.kind === 'spin' && ch.targetSpinDeg) {
        satisfied = this.spinMilestones * 180 >= ch.targetSpinDeg;
      }
      if (satisfied) {
        ch.stuntDone = true;
        ch.status = 'ready';
        this.terrain.setChallengeGateVisualState(ch.id, 'ready');
        this.audio.playChallengeLockIn();
        this.emitTrickPopup(`${ch.shortLabel} LOCKED!`, undefined, 'air', 'CLEAR GATE');
      }
    }

    // 4. Resolve when passing through the glowing neon gate
    if (this.pos.z <= ch.z) {
      const cleared = ch.stuntDone && ch.timeLeft > 0;
      if (cleared) {
        ch.status = 'completed';
        this.challengesCompleted++;
        const bonus = ch.bonusPoints;
        this.score += bonus;
        this.streak = Math.min(8, this.streak + 1);
        if (this.airborne || this.grinding) {
          this.pendingPoints += Math.round(bonus * 0.35);
          this.pushComboLabel('STUNT GATE');
        }
        this.terrain.setChallengeGateVisualState(ch.id, 'completed');
        this.particles.emitNeonGateBurst(this.pos.x, this.pos.y + 0.6, this.pos.z, ch.colorHex);
        this.audio.playChallengeComplete();
        this.audio.playCrowdCheer(0.95, 1.7);
        this.emitTrickPopup(`${ch.shortLabel} GATE!`, bonus, 'epic', 'CHALLENGE CLEAR');
        this.events.emit('callout', {
          title: 'STUNT GATE CLEARED!',
          subtitle: `+${bonus} • ×${this.streak}`,
          tone: 'perfect',
        });
        try {
          navigator.vibrate?.([15, 20, 25]);
        } catch {
          // Ignore
        }
      } else {
        ch.status = 'failed';
        this.terrain.setChallengeGateVisualState(ch.id, 'failed');
        this.audio.playChallengeFailed();
      }

      this.challengeFeedback = {
        id: ch.id,
        prompt: ch.prompt,
        shortLabel: ch.shortLabel,
        kind: ch.kind,
        status: cleared ? 'completed' : 'failed',
        timeLeft: Math.round(ch.timeLeft * 10) / 10,
        timeLimit: Math.round(ch.timeLimit * 10) / 10,
        distanceMeters: 0,
        bonusPoints: ch.bonusPoints,
        accentHex: ch.accentHex,
      };
      this.challengeFeedbackTimer = cleared ? 1.25 : 0.85;
      this.activeChallenge = null;
    }
  }

  private buildActiveChallengeHud(): ActiveChallengeHud | null {
    if (this.activeChallenge) {
      const ch = this.activeChallenge;
      return {
        id: ch.id,
        prompt: ch.prompt,
        shortLabel: ch.shortLabel,
        kind: ch.kind,
        status: ch.stuntDone ? 'ready' : 'active',
        timeLeft: Math.round(ch.timeLeft * 10) / 10,
        timeLimit: Math.round(ch.timeLimit * 10) / 10,
        distanceMeters: Math.max(0, Math.ceil(this.pos.z - ch.z)),
        bonusPoints: ch.bonusPoints,
        accentHex: ch.accentHex,
      };
    }
    return this.challengeFeedback;
  }

  private updateNightEffects(dt: number, isPreview: boolean): void {
    if (!this.isNightRun) {
      this.handheldFlareGroup.visible = false;
      this.flareLight.intensity = 0;
      this.gateLight.intensity = 0;
      return;
    }

    if (!isPreview && this.flareTimer > 0) {
      this.flareTimer = Math.max(0, this.flareTimer - dt);
    }

    const flareLit = isPreview || this.flareTimer > 0;
    this.handheldFlareGroup.visible = flareLit;

    // Glowing board trail behind the snowboarder during Night Runs
    this.nightTrailAccum += dt * (this.airborne ? 28 : 22);
    if (this.nightTrailAccum >= 1) {
      this.nightTrailAccum = 0;
      this.particles.emitNightTrail(this.pos.x, this.pos.y, this.pos.z, this.carveAngle, this.airborne);
    }

    if (flareLit) {
      this.riderRoot.updateMatrixWorld(true);
      this.handheldFlareTip.getWorldPosition(this.flareWorldPos);

      // Warm flickering dynamic point light illuminating the dark snowy terrain around the rider
      const flicker =
        1.0 + Math.sin(this.elapsed * 29.0) * 0.1 + Math.cos(this.elapsed * 47.0) * 0.06;
      const lowWarn = !isPreview && this.flareTimer < 2.0 ? Math.max(0.25, this.flareTimer / 2.0) : 1.0;
      this.flareLight.position.set(
        this.flareWorldPos.x,
        this.flareWorldPos.y + 0.55,
        this.flareWorldPos.z - 0.6
      );
      this.flareLight.intensity = 16.5 * flicker * lowWarn;

      this.flareSparkAccum += dt * 26;
      if (this.flareSparkAccum >= 1) {
        this.flareSparkAccum = 0;
        this.particles.emitFlareSparks(
          this.flareWorldPos.x,
          this.flareWorldPos.y,
          this.flareWorldPos.z,
          this.speed / Math.max(1, this.levelConfig.baseSpeed)
        );
      }
    } else {
      this.flareLight.intensity = 0;
    }

    // Dynamic neon light at the nearest upcoming neon challenge gate or jump gate
    const upcoming = this.terrain.getUpcomingRamp(this.pos.z);
    const chGate = this.activeChallenge;
    const chDist = chGate ? this.pos.z - chGate.z : 9999;
    const rampDist = upcoming ? this.pos.z - upcoming.zLip : 9999;
    if (chGate && chDist < 56 && chDist > -12 && chDist <= rampDist) {
      const gateY = this.terrain.getBaseSlopeHeight(chGate.centerX, chGate.z) + 4.4;
      this.gateLight.position.set(chGate.centerX, gateY, chGate.z + 0.5);
      this.gateLight.color.setHex(chGate.stuntDone ? 0x2ee59d : chGate.colorHex);
      const pulse = 0.88 + 0.12 * Math.sin(this.elapsed * 7.5 + chGate.id);
      this.gateLight.intensity = 24.0 * pulse;
    } else if (upcoming && rampDist < 56 && rampDist > -12) {
      const gateY = this.terrain.getHeight(upcoming.centerX, upcoming.zLip) + 3.2;
      this.gateLight.position.set(upcoming.centerX, gateY, upcoming.zLip + 0.5);
      this.gateLight.color.setHex(this.terrain.getRampGateColor(upcoming.id));
      const pulse = 0.88 + 0.12 * Math.sin(this.elapsed * 6.5 + upcoming.id);
      this.gateLight.intensity = 22.0 * pulse;
    } else {
      this.gateLight.intensity = 0;
    }
  }

  private updateAvalanche(simDt: number): boolean {
    const baseAvSpeed = this.levelConfig.baseSpeed * this.levelConfig.avalancheSpeedRatio;
    const isAvalancheChase = this.mode === 'avalanche';
    const isEndlessSlope =
      this.mode === 'endless' || isAvalancheChase || this.mode === 'ghost' || this.mode === 'daily';
    const progressNorm = isEndlessSlope
      ? Math.min(1, this.distanceMeters / 3000)
      : Math.min(1, Math.max(0, -this.pos.z / this.levelConfig.lengthMeters));
    // Elastic rubber-banding: keeps constant heart-pounding pressure while rewarding clean stomps & boosts
    const gap = this.avalancheZ - this.pos.z;
    const rubberbandGap = this.levelConfig.avalancheRubberbandGap;
    const catchupRate = isAvalancheChase ? 0.74 : 0.64;
    const maxCatchup = isAvalancheChase ? 13.0 : 11.5;
    const catchupBoost = gap > rubberbandGap ? Math.min(maxCatchup, (gap - rubberbandGap) * catchupRate) : 0;

    let chaseDynamics = 0;
    if (isAvalancheChase) {
      const playerImpaired = this.wipeoutTimer > 0 || this.stumbleTimer > 0;
      const playerBoosting = this.nitroTimer > 0 || this.onIce || this.grinding;
      if (playerImpaired) {
        // Mistakes let the roaring wall of snow surge menacingly close
        chaseDynamics = 3.2;
      } else if (gap < 11.5) {
        // Fair close-range taper: clean high-speed riding or boosts let skilled players claw back breathing room
        const speedMargin = Math.max(0, this.speed - this.levelConfig.baseSpeed);
        const skillRelief = Math.min(3.8, speedMargin * 0.42 + (playerBoosting ? 1.8 : 0) + (this.streak >= 3 ? 0.8 : 0));
        chaseDynamics = -skillRelief;
      }
    }

    const targetAvSpeed = Math.max(
      baseAvSpeed * 0.84,
      baseAvSpeed + progressNorm * this.levelConfig.avalancheProgressSurge + catchupBoost + chaseDynamics
    );

    const avLerp = isAvalancheChase ? 3.2 : 2.6;
    this.avalancheSpeed = THREE.MathUtils.lerp(this.avalancheSpeed, targetAvSpeed, Math.min(1, simDt * avLerp));
    this.avalancheZ -= this.avalancheSpeed * simDt;
    this.avalancheDistance = Math.max(0, this.avalancheZ - this.pos.z);

    // Smooth non-linear danger curve driven by level-tuned warning distance
    const warnDist = this.levelConfig.avalancheWarningDist;
    const rawDanger = THREE.MathUtils.clamp(1 - this.avalancheDistance / warnDist, 0, 1);
    this.avalancheDanger = Math.pow(rawDanger, 1.15);

    this.avalanche.update(simDt, this.avalancheZ, this.avalancheSpeed, this.terrain);
    this.audio.setAvalancheProximity(this.avalancheDanger);

    // Emergency Helicopter Rescue right before the avalanche engulfs the player (disabled in dedicated Avalanche Chase survival mode)
    if (
      this.mode !== 'avalanche' &&
      this.avalancheDistance <= 5.5 &&
      !this.heliRescuing &&
      this.heliRescueCooldown <= 0
    ) {
      this.triggerAvalancheRescue();
      return false;
    }

    if (this.avalancheDistance <= 0.6 && !this.heliRescuing && this.reviveInvulnTimer <= 0) {
      this.triggerImpactShake(0.62, 0.65, 0.22);
      this.events.emit('callout', {
        title: 'CAUGHT BY THE AVALANCHE!',
        tone: 'wipeout',
      });
      try {
        navigator.vibrate?.([60, 40, 80]);
      } catch {
        // Ignore
      }
      this.endRun(true);
      return true;
    }
    return false;
  }

  private step(dt: number): void {
    this.elapsed += dt;
    this.skyUniforms.uTime.value = this.elapsed;
    this.starUniforms.uTime.value = this.elapsed;
    this.customizer.update(this.elapsed);

    // 1. Freestyle Photo Mode: freeze simulation mid-air while allowing live camera orbit, zoom & filters
    if (this.photoMode.active) {
      this.photoMode.applyCamera(this.camera, this.pos);
      this.updateEnvironmentFollow();
      this.syncWindowState();
      return;
    }

    // 2. Cinematic Slow-Motion Highlight Reel Playback
    if (this.highlights.isPlaying()) {
      const res = this.highlights.updatePlayback(dt);
      if (res.finished) {
        this.audio.setSlowMoFactor(0);
        this.pos.copy(this.savedReplayPos);
        this.terrain.update(this.pos.z);
        this.updateEnvironmentFollow();
        if (this.returnToPodiumAfterReplay && this.savedPodiumConfig) {
          const cfg = this.savedPodiumConfig;
          this.returnToPodiumAfterReplay = false;
          this.enterPodiumWithConfig(cfg);
          return;
        }
        this.emitHud();
        this.syncWindowState();
        return;
      }
      if (res.frame && res.clip) {
        const f = res.frame;
        this.pos.set(f.x, f.y, f.z);
        this.riderRoot.position.copy(this.pos);
        this.riderRoot.rotation.set(f.rootRotX, f.rootRotY, f.rootRotZ);
        this.riderSpinGroup.rotation.set(f.spinRotX, f.spinRotY, f.spinRotZ);
        this.terrain.update(this.pos.z);
        this.particles.update(dt * res.speedScale, this.pos, 0.45, false);

        // Grounded contact shadow follows replayed rider
        const shadowGroundY = this.terrain.getHeight(this.pos.x, this.pos.z);
        const hAbove = Math.max(0, this.pos.y - shadowGroundY);
        const nShadow = this.terrain.getNormal(this.pos.x, this.pos.z, this.tmpNormal);
        this.contactShadowMesh.position.set(this.pos.x, shadowGroundY + 0.04, this.pos.z);
        this.contactShadowMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nShadow);
        const sc = 1 + Math.min(1.4, hAbove * 0.14);
        this.contactShadowMesh.scale.set(sc, 1, sc);
        this.contactShadowMat.uniforms.uOpacity.value = 0.42 * Math.max(0.06, 1 - hAbove / 11.5);

        // Dynamic cinematic camera angles per highlight clip
        const p = res.progressNorm;
        const preset = res.clip.cameraPreset;
        let camX = this.pos.x;
        let camY = this.pos.y + 1.4;
        let camZ = this.pos.z + 4.4;
        if (preset === 0) {
          // Low-angle dramatic hero orbit sweeping around the rider
          const ang = -0.85 + p * 1.9;
          const dist = 4.1 - Math.sin(p * Math.PI) * 0.55;
          camX = this.pos.x + Math.sin(ang) * dist;
          camZ = this.pos.z + Math.cos(ang) * dist;
          camY = this.pos.y + 0.65 + Math.sin(p * Math.PI) * 0.45;
        } else if (preset === 1) {
          // Side-sweeping telephoto dolly shot
          const side = res.clip.id % 2 === 0 ? 1 : -1;
          camX = this.pos.x + side * (3.6 - p * 0.5);
          camY = this.pos.y + 1.15 - p * 0.25;
          camZ = this.pos.z + 2.4 - p * 3.8;
        } else {
          // High alpine crane swooping down toward the stomp
          const ang = 0.55 - p * 1.1;
          const dist = 4.9 - p * 1.1;
          camX = this.pos.x + Math.sin(ang) * dist;
          camZ = this.pos.z + Math.cos(ang) * dist;
          camY = this.pos.y + 2.5 - p * 1.2;
        }
        this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 8.5));
        this.camera.lookAt(this.pos.x, this.pos.y + 0.85, this.pos.z);
        if (Math.abs(this.camera.fov - 56) > 0.1) {
          this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 56, Math.min(1, dt * 6));
          this.camera.updateProjectionMatrix();
        }
        this.updateEnvironmentFollow();
        this.tickHud(dt);
        this.syncWindowState();
      }
      return;
    }

    // 3. Snowboard Customisation Garage Live 3D Turntable Preview
    if (this.garageOpen) {
      if (this.garageAutoSpinPaused > 0) {
        this.garageAutoSpinPaused = Math.max(0, this.garageAutoSpinPaused - dt);
      } else {
        this.garageOrbitYaw += dt * 0.52;
      }
      this.pos.x = this.terrain.getTrackCenterX(this.pos.z);
      this.pos.y = this.terrain.getHeight(this.pos.x, this.pos.z);
      this.riderRoot.position.copy(this.pos);
      this.riderRoot.rotation.set(0, 0, 0);
      this.riderSpinGroup.rotation.set(0, 0, 0);
      this.carveAngle = 0;

      // Ground contact shadow right beneath rider
      const n = this.terrain.getNormal(this.pos.x, this.pos.z, this.tmpNormal);
      this.contactShadowMesh.position.set(this.pos.x, this.pos.y + 0.04, this.pos.z);
      this.contactShadowMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      this.contactShadowMesh.scale.set(1.05, 1, 1.05);
      this.contactShadowMat.uniforms.uOpacity.value = 0.48;

      const isPortrait = window.innerHeight > window.innerWidth;
      const dist = isPortrait ? 4.05 : 3.45;
      const camX = this.pos.x + Math.sin(this.garageOrbitYaw) * dist;
      const camZ = this.pos.z + Math.cos(this.garageOrbitYaw) * dist;
      const camY = this.pos.y + (isPortrait ? 1.48 : 1.3);
      this.camera.position.lerp(new THREE.Vector3(camX, camY, camZ), Math.min(1, dt * 10));
      // Offset lookAt slightly downward so rider & board sit cleanly in upper half above the bottom garage drawer
      this.camera.lookAt(this.pos.x, this.pos.y + (isPortrait ? 0.34 : 0.65), this.pos.z);
      if (Math.abs(this.camera.fov - 52) > 0.1) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 52, Math.min(1, dt * 8));
        this.camera.updateProjectionMatrix();
      }
      this.terrain.update(this.pos.z);
      this.particles.update(dt * 0.65, this.pos, 0.15, false);
      this.updateEnvironmentFollow();
      this.syncWindowState();
      return;
    }

    // 4. Victory Podium Celebration Scene (Halfpipe Jam & Ghost Race)
    if (this.podium.active) {
      this.podium.update(dt);
      this.podium.getRiderStepWorldPosition(this.podiumRiderPos);
      const anchor = this.podium.getAnchor();
      const bounce = Math.abs(Math.sin(this.elapsed * 3.4)) * 0.055;
      this.pos.set(this.podiumRiderPos.x, this.podiumRiderPos.y + bounce, this.podiumRiderPos.z);
      this.riderRoot.position.copy(this.pos);
      this.riderRoot.rotation.set(0, Math.PI + Math.sin(this.elapsed * 0.85) * 0.14, 0);
      this.riderSpinGroup.rotation.set(0, 0, 0);

      // Raised-arm trophy celebration pose on the articulated rider rig
      const dampP = 1 - Math.exp(-10 * dt);
      if (this.riderBody) {
        this.riderBody.position.y = THREE.MathUtils.lerp(this.riderBody.position.y, 0.04, dampP);
        this.riderBody.position.x = THREE.MathUtils.lerp(this.riderBody.position.x, 0, dampP);
      }
      if (this.riderLegs) {
        this.riderLegs.scale.y = THREE.MathUtils.lerp(this.riderLegs.scale.y, 1.0, dampP);
      }
      if (this.torsoPivot) {
        this.torsoPivot.rotation.z = THREE.MathUtils.lerp(this.torsoPivot.rotation.z, -0.05, dampP);
        this.torsoPivot.rotation.y = THREE.MathUtils.lerp(
          this.torsoPivot.rotation.y,
          Math.sin(this.elapsed * 1.6) * 0.12,
          dampP
        );
      }
      if (this.frontArmPivot) {
        this.frontArmPivot.rotation.x = THREE.MathUtils.lerp(
          this.frontArmPivot.rotation.x,
          -2.45 + Math.sin(this.elapsed * 3.6) * 0.14,
          dampP
        );
        this.frontArmPivot.rotation.z = THREE.MathUtils.lerp(this.frontArmPivot.rotation.z, -0.24, dampP);
      }
      if (this.backArmPivot) {
        this.backArmPivot.rotation.x = THREE.MathUtils.lerp(
          this.backArmPivot.rotation.x,
          -1.68 + Math.sin(this.elapsed * 4.2 + 0.9) * 0.24,
          dampP
        );
        this.backArmPivot.rotation.z = THREE.MathUtils.lerp(this.backArmPivot.rotation.z, 0.44, dampP);
      }
      if (this.frontElbowPivot) {
        this.frontElbowPivot.rotation.z = THREE.MathUtils.lerp(this.frontElbowPivot.rotation.z, -0.22, dampP);
      }
      if (this.backElbowPivot) {
        this.backElbowPivot.rotation.z = THREE.MathUtils.lerp(this.backElbowPivot.rotation.z, -0.45, dampP);
      }
      if (this.riderHelmet) {
        this.riderHelmet.rotation.y = THREE.MathUtils.lerp(
          this.riderHelmet.rotation.y,
          Math.sin(this.elapsed * 1.5) * 0.16,
          dampP
        );
      }

      // Grounded contact shadow on top of the earned podium step
      this.contactShadowMesh.position.set(this.podiumRiderPos.x, this.podiumRiderPos.y + 0.015, this.podiumRiderPos.z);
      this.contactShadowMesh.quaternion.set(0, 0, 0, 1);
      this.contactShadowMesh.scale.set(0.92, 1, 0.92);
      this.contactShadowMat.uniforms.uOpacity.value = 0.42;

      // Golden-hour spotlight + cool rim fill positioning
      this.flareLight.position.set(this.podiumRiderPos.x + 1.4, this.podiumRiderPos.y + 3.4, this.podiumRiderPos.z + 2.4);
      this.gateLight.position.set(anchor.x - 2.6, anchor.y + 3.2, anchor.z - 2.2);

      // Gentle heroic camera sway framing the podium steps & rider with trophy cleanly above bottom overlay
      const isPortrait = window.innerHeight > window.innerWidth;
      const focusX = THREE.MathUtils.lerp(anchor.x, this.podiumRiderPos.x, isPortrait ? 0.52 : 0.25);
      const swayX = Math.sin(this.elapsed * 0.55) * (isPortrait ? 0.65 : 1.15);
      const camTargetX = focusX + swayX;
      const camTargetY = anchor.y + (isPortrait ? 3.05 : 2.65) + Math.sin(this.elapsed * 0.7) * 0.12;
      const camTargetZ = anchor.z + (isPortrait ? 9.6 : 6.6);
      this.camera.position.lerp(new THREE.Vector3(camTargetX, camTargetY, camTargetZ), Math.min(1, dt * 4.5));
      this.camera.lookAt(focusX, anchor.y + (isPortrait ? 1.5 : 1.95), anchor.z);

      this.particles.update(dt * 0.55, anchor, 0.18, false);
      this.updateEnvironmentFollow();
      this.syncWindowState();
      return;
    }

    const inp = this.input.poll();

    if (this.screen === 'title' || this.screen === 'gameover') {
      this.slowMoActive = false;
      this.slowMoIntensity = 0;
      this.camCutMode = 'chase';
      this.camCutBlend = 0;
      this.stompHoldTimer = 0;
      this.audio.setSlowMoFactor(0);
      this.audio.setWindState(0, 0, 0, false);
      this.audio.setAvalancheProximity(0);
      this.audio.setHeliProximity(0);
      this.heli.update(dt, this.pos, 0, this.terrain, false);
      const showTitleAvalanche = this.screen === 'title' && this.mode === 'avalanche';
      this.avalanche.setVisible((this.screen === 'gameover' && this.caughtByAvalanche) || showTitleAvalanche);
      if (this.screen === 'gameover' && this.caughtByAvalanche) {
        this.avalanche.update(dt * 0.5, this.pos.z + 2.5, 16, this.terrain);
        this.particles.update(dt, this.pos, 0.25, false, 0.45);
        this.updateCamera(dt);
        this.updateEnvironmentFollow();
        this.syncWindowState();
        return;
      }
      this.speed = this.mode === 'avalanche' ? 24 : 19;
      this.pos.z -= this.speed * dt;
      // Loop smoothly if scenic preview passes far beyond finish or 850m in endless/avalanche/ghost/halfpipe/daily preview
      const previewLimitZ =
        this.mode === 'endless' ||
        this.mode === 'avalanche' ||
        this.mode === 'ghost' ||
        this.mode === 'halfpipe' ||
        this.mode === 'daily'
          ? -850
          : this.terrain.getFinishZ() - 160;
      if (this.pos.z < previewLimitZ) {
        this.pos.z = 0;
        this.particles.resetTracks();
      }
      const targetX =
        this.terrain.getTrackCenterX(this.pos.z) +
        Math.sin(this.elapsed * (this.mode === 'halfpipe' ? 1.55 : 1.3)) *
          (this.mode === 'halfpipe' ? 6.8 : 3.8);
      this.pos.x += (targetX - this.pos.x) * Math.min(1, dt * 3.5);
      this.pos.y = this.terrain.getHeight(this.pos.x, this.pos.z);
      this.carveAngle = Math.cos(this.elapsed * 1.3) * 0.34;
      this.audio.setCarveIntensity(0);
      this.audio.setGrindIntensity(0);
      this.sprayAccum += dt * (10 + Math.abs(this.carveAngle) * 32);
      if (this.sprayAccum >= 1) {
        this.sprayAccum = 0;
        this.particles.emitEdgeCarveSpray(this.pos.x, this.pos.y, this.pos.z, this.carveAngle, 0.72);
      }
      const n = this.terrain.getNormal(this.pos.x, this.pos.z, this.tmpNormal);
      this.particles.stampCarveTrack(this.pos.x, this.pos.y, this.pos.z, n, this.carveAngle, false, this.isNightRun);
      if (showTitleAvalanche) {
        this.avalanche.update(dt, this.pos.z + 17, 24, this.terrain);
      }
      this.terrain.update(this.pos.z);
      this.updateRiderVisuals(dt);
      this.updateNightEffects(dt, true);
      this.particles.update(dt, this.pos, showTitleAvalanche ? 0.45 : 0.18, false, showTitleAvalanche ? 0.45 : 0.1);
      this.updateCamera(dt);
      this.updateEnvironmentFollow();
      this.syncWindowState();
      return;
    }

    // 5. Cinematic Helicopter Drop-In Intro Sequence (skippable via Space / tap)
    if (this.heliIntroActive) {
      if (inp.jumpQueued && this.heliIntroElapsed > 0.14) {
        this.skipHeliIntro();
        return;
      }

      this.heliIntroElapsed += dt;
      const phaseNorm = Math.min(1, this.heliIntroElapsed / HELI_INTRO_DURATION);
      const heliRes = this.heli.updateDropIntro(dt, phaseNorm, 0, this.terrain);
      this.audio.setHeliProximity(heliRes.heliProximity, false);

      // Rotor wash swirling snow on the slope beneath the helicopter
      this.heli.getHeliPosition(this.heliIntroHeliPos);
      const washGroundY = this.terrain.getHeight(this.heliIntroHeliPos.x, this.heliIntroHeliPos.z);
      this.rotorWashAccum += dt * (this.heliIntroJumped ? 10 : 20);
      if (this.rotorWashAccum >= 1) {
        this.rotorWashAccum = 0;
        this.particles.emitRotorWash(this.heliIntroHeliPos.x, washGroundY, this.heliIntroHeliPos.z);
      }

      const isPortrait = window.innerHeight > window.innerWidth;

      if (this.heliIntroElapsed < HELI_INTRO_LEAP_TIME) {
        // Phase 1: Perched on helicopter skid overlooking sweeping alpine vistas
        this.pos.copy(heliRes.skidPos);
        this.airborne = true;
        this.activeGrab = 'none';
        this.trickYaw = 0;
        this.trickPitch = -0.18;
        this.trickRoll = 0.08;
        this.audio.setWindState(0.85, 8.5, 0, true, 0.28, true);

        const t1 = this.heliIntroElapsed / HELI_INTRO_LEAP_TIME;
        const panAngle = THREE.MathUtils.lerp(0.62, 0.34, t1);
        const radius = isPortrait ? 10.6 : 9.4;
        const targetCamX = this.heliIntroHeliPos.x + Math.sin(panAngle) * radius;
        const targetCamZ = this.heliIntroHeliPos.z + Math.cos(panAngle) * radius;
        const targetCamY = this.heliIntroHeliPos.y + THREE.MathUtils.lerp(2.2, 1.3, t1);
        this.camPos.lerp(new THREE.Vector3(targetCamX, targetCamY, targetCamZ), Math.min(1, dt * 6.5));
        this.camLook.lerp(
          new THREE.Vector3(this.heliIntroHeliPos.x + 0.35, this.heliIntroHeliPos.y - 0.55, this.heliIntroHeliPos.z - 4.8),
          Math.min(1, dt * 7.5)
        );
      } else if (this.heliIntroElapsed < HELI_INTRO_LAND_TIME) {
        // Phase 2: Leaping out from the skid down onto the starting slope!
        if (!this.heliIntroJumped) {
          this.heliIntroJumped = true;
          this.heliIntroStartPos.copy(this.pos);
          this.audio.playSfx('jump', 0.82, 1.06);
          this.audio.playRiderVoice('big_air');
          this.particles.emitBurst(this.pos.x, this.pos.y, this.pos.z, 12, 0xe8f9ff, 3.8);
        }

        const t2 = (this.heliIntroElapsed - HELI_INTRO_LEAP_TIME) / (HELI_INTRO_LAND_TIME - HELI_INTRO_LEAP_TIME);
        const easeHoriz = t2 * (2 - t2);
        const arcLift = Math.sin(t2 * Math.PI) * 2.45;
        const x = THREE.MathUtils.lerp(this.heliIntroStartPos.x, this.heliIntroTargetPos.x, easeHoriz);
        const z = THREE.MathUtils.lerp(this.heliIntroStartPos.z, this.heliIntroTargetPos.z, easeHoriz);
        const yLin = THREE.MathUtils.lerp(this.heliIntroStartPos.y, this.heliIntroTargetPos.y, t2 * t2);
        this.pos.set(x, yLin + arcLift, z);
        this.airborne = true;
        this.activeGrab = t2 > 0.18 && t2 < 0.78 ? 'indy' : 'none';
        this.trickYaw = Math.sin(t2 * Math.PI) * 0.42;
        this.trickPitch = THREE.MathUtils.lerp(-0.22, -0.05, t2);
        this.trickRoll = Math.sin(t2 * Math.PI) * 0.24;
        this.audio.setWindState(1.15, Math.max(0, this.pos.y - this.heliIntroTargetPos.y), 0, true, 0.52, true);

        // Swoop camera smoothly behind the falling snowboarder into chase alignment
        const swoopEase = t2 * t2 * (3 - 2 * t2);
        const chaseDistZ = isPortrait ? 3.55 : 3.9;
        const chaseDistY = isPortrait ? 2.15 : 2.1;
        const sideSweepX = THREE.MathUtils.lerp(4.2, 0, swoopEase);
        const backSweepZ = THREE.MathUtils.lerp(7.8, chaseDistZ, swoopEase);
        const liftY = THREE.MathUtils.lerp(2.6, chaseDistY, swoopEase);
        this.camPos.lerp(
          new THREE.Vector3(this.pos.x + sideSweepX, this.pos.y + liftY, this.pos.z + backSweepZ),
          Math.min(1, dt * 8.0)
        );
        this.camLook.lerp(
          new THREE.Vector3(this.pos.x, this.pos.y + THREE.MathUtils.lerp(0.1, -0.9, swoopEase), this.pos.z - THREE.MathUtils.lerp(5.5, 11.8, swoopEase)),
          Math.min(1, dt * 9.5)
        );
      } else {
        // Phase 3: Touchdown snow kick-up & smooth acceleration into the downhill run
        if (!this.heliIntroLanded) {
          this.heliIntroLanded = true;
          this.airborne = false;
          this.activeGrab = 'none';
          this.trickYaw = 0;
          this.trickPitch = 0;
          this.trickRoll = 0;
          this.landingCompress = 0.78;
          this.speed = this.levelConfig.baseSpeed * 0.96;
          this.pos.copy(this.heliIntroTargetPos);
          this.audio.playBoardSlap('stomp', 0.95);
          this.audio.playSfx('land_clean', 0.8);
          this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, 1.4);
          this.particles.emitRotorWash(this.pos.x, this.pos.y, this.pos.z);
          this.triggerImpactShake(0.14, 0.22, 0.06);
          this.emitRunStartCallout();
        }

        this.landingCompress = Math.max(0, this.landingCompress - dt * 3.8);
        this.speed = THREE.MathUtils.lerp(this.speed, this.levelConfig.baseSpeed, Math.min(1, dt * 4.5));
        this.pos.z -= this.speed * dt;
        const centerX = this.terrain.getTrackCenterX(this.pos.z);
        this.pos.x = THREE.MathUtils.lerp(this.pos.x, centerX, Math.min(1, dt * 4.0));
        this.pos.y = this.terrain.getHeight(this.pos.x, this.pos.z);
        const n = this.terrain.getNormal(this.pos.x, this.pos.z, this.tmpNormal);
        this.particles.stampCarveTrack(this.pos.x, this.pos.y, this.pos.z, n, 0, false, this.isNightRun);
        this.audio.setWindState(0.95, 0, 0, true, 0.28, false);

        const chaseDistZ = isPortrait ? 3.55 : 3.9;
        const chaseDistY = isPortrait ? 2.15 : 2.1;
        this.camPos.lerp(
          new THREE.Vector3(this.pos.x, this.pos.y + chaseDistY, this.pos.z + chaseDistZ),
          Math.min(1, dt * 10.5)
        );
        this.camLook.lerp(
          new THREE.Vector3(this.pos.x, this.pos.y - 1.15, this.pos.z - 12.5),
          Math.min(1, dt * 11.5)
        );
      }

      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      const introFov = isPortrait ? 70 : 60;
      if (Math.abs(this.camera.fov - introFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, introFov, Math.min(1, dt * 5));
        this.camera.updateProjectionMatrix();
      }

      // Hold chasing avalanche at start gap behind rider so it looms visibly without closing during intro
      this.avalancheZ = this.pos.z + this.levelConfig.avalancheStartGap;
      this.avalancheDistance = this.levelConfig.avalancheStartGap;
      this.avalanche.update(dt, this.avalancheZ, this.avalancheSpeed, this.terrain);

      this.terrain.update(this.pos.z);
      this.updateRiderVisuals(dt);
      this.updateNightEffects(dt, false);
      this.particles.update(dt, this.pos, 0.35, false, this.mode === 'avalanche' ? 0.3 : 0.12);
      this.updateEnvironmentFollow();

      if (this.heliIntroElapsed >= HELI_INTRO_DURATION) {
        this.heliIntroActive = false;
        this.heli.finishDropIntro();
      }

      this.tickHud(dt);
      this.syncWindowState();
      return;
    }

    // Dynamic Blizzard Whiteout gusty visibility & wind surges
    let blizzardGust = 0;
    if (this.weather === 'blizzard') {
      blizzardGust = 0.5 + 0.5 * Math.sin(this.elapsed * 1.15) * Math.cos(this.elapsed * 0.47 + 0.8);
      const fog = this.scene.fog as THREE.FogExp2;
      fog.density = this.baseFogDensity * (0.86 + blizzardGust * 0.42);
    }

    // Halfpipe Jam 60-second contest timer (lets you finish your final mid-air hit before buzzer ends run)
    if (this.mode === 'halfpipe') {
      this.halfpipeTimeLeft = Math.max(0, this.halfpipeTimeLeft - dt);
      if (this.halfpipeTimeLeft <= 0 && !this.airborne && !this.grinding) {
        this.endRun(false);
        return;
      }
    }

    // Track distance & escalate Endless / Avalanche Chase / Ghost Race / Daily Challenge difficulty smoothly over distance
    this.distanceMeters = Math.max(this.distanceMeters, Math.floor(Math.max(0, -this.pos.z)));
    if (this.mode === 'endless' || this.mode === 'avalanche' || this.mode === 'ghost' || this.mode === 'daily') {
      const seed =
        this.mode === 'ghost'
          ? GHOST_RACE_SEED
          : this.mode === 'daily'
            ? this.daily.getDailySlopeSeed()
            : this.endlessSeed;
      const nextCfg =
        this.mode === 'avalanche'
          ? getAvalancheChaseConfig(this.distanceMeters, seed)
          : getEndlessConfig(this.distanceMeters, seed);
      this.levelConfig = nextCfg;
      if (nextCfg.zoneIndex !== this.lastEndlessZoneIdx) {
        this.lastEndlessZoneIdx = nextCfg.zoneIndex;
        this.applyZoneAtmosphere(nextCfg.zone);
        this.events.emit('callout', {
          title: nextCfg.zone.name.toUpperCase(),
          subtitle: `${this.distanceMeters}m REACHED!`,
          tone: 'perfect',
        });
      }
    }

    if (this.nitroTimer > 0) this.nitroTimer = Math.max(0, this.nitroTimer - dt);
    if (this.slalomBoostTimer > 0) this.slalomBoostTimer = Math.max(0, this.slalomBoostTimer - dt);
    if (this.heliRescueCooldown > 0) this.heliRescueCooldown = Math.max(0, this.heliRescueCooldown - dt);
    if (this.reviveInvulnTimer > 0) this.reviveInvulnTimer = Math.max(0, this.reviveInvulnTimer - dt);

    // Helicopter Avalanche Rescue Air-Lift Sequence
    if (this.heliRescuing) {
      this.heliRescueTimer -= dt;
      const liftPhase = Math.max(0, Math.min(1, 1 - this.heliRescueTimer / HELI_RESCUE_DURATION));
      const surgeSpeed = this.levelConfig.maxSpeed + 16.0;
      this.speed = THREE.MathUtils.lerp(this.speed, surgeSpeed, Math.min(1, dt * 7));
      this.pos.z -= this.speed * dt;
      const centerX = this.terrain.getTrackCenterX(this.pos.z);
      this.pos.x = THREE.MathUtils.lerp(this.pos.x, centerX, Math.min(1, dt * 5.2));
      const groundY = this.terrain.getHeight(this.pos.x, this.pos.z);
      const liftArc = Math.sin(liftPhase * Math.PI) * 3.8;
      this.pos.y = groundY + Math.max(0.35, liftArc);
      this.trickYaw = THREE.MathUtils.lerp(this.trickYaw, 0, Math.min(1, dt * 10));
      this.trickPitch = THREE.MathUtils.lerp(this.trickPitch, 0, Math.min(1, dt * 10));
      this.trickRoll = THREE.MathUtils.lerp(this.trickRoll, 0, Math.min(1, dt * 10));

      // Keep avalanche pushed back safely behind the player
      this.avalancheZ = Math.max(this.avalancheZ, this.pos.z + 24);

      this.rotorWashAccum += dt * 18;
      if (this.rotorWashAccum >= 1) {
        this.rotorWashAccum = 0;
        this.particles.emitRotorWash(this.pos.x, groundY, this.pos.z);
      }

      const heliRes = this.heli.update(dt, this.pos, this.speed, this.terrain, true);
      this.audio.setHeliProximity(heliRes.heliProximity, true);
      this.audio.setWindState(1.45, liftArc, 0, true);

      const reachedFinish = this.mode === 'levels' && this.pos.z <= this.terrain.getFinishZ();
      if (this.heliRescueTimer <= 0 || reachedFinish) {
        this.heliRescuing = false;
        this.airborne = false;
        this.vy = 0;
        this.pos.y = this.terrain.getHeight(this.pos.x, this.pos.z);
        this.landingCompress = 0.55;
        this.heli.endAvalancheRescue();
        this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, 0.9, 0x38e8ff);
        this.audio.playSfx('land_clean', 0.7);
      }

      if (reachedFinish) {
        this.endRun(false);
        return;
      }

      this.updateAvalanche(dt);
      this.terrain.update(this.pos.z);
      this.updateRiderVisuals(dt);
      this.particles.update(dt, this.pos);
      this.updateCamera(dt);
      this.updateEnvironmentFollow();
      this.tickHud(dt);
      this.syncWindowState();
      return;
    }

    const preGroundY = this.terrain.getHeight(this.pos.x, this.pos.z);
    const currentAirHeight = this.airborne ? Math.max(0, this.pos.y - preGroundY) : 0;
    this.halfpipeCurrentAir = this.mode === 'halfpipe' ? currentAirHeight : 0;
    this.updateSlowMo(dt, currentAirHeight);
    const timeScale = THREE.MathUtils.lerp(1.0, 0.4, this.slowMoIntensity);
    const simDt = dt * timeScale;
    const trickDt = dt * THREE.MathUtils.lerp(timeScale, 1.0, 0.62);

    // Dynamic wind whoosh & high-speed wind rush SFX responds continuously to speed, steep descents, big air & slow-mo
    const weatherCfg = getWeatherConfig(this.weather);
    const slopeNorm = this.terrain.getNormal(this.pos.x, this.pos.z, this.tmpNormal);
    const terrainSteep = THREE.MathUtils.clamp((Math.max(0, -slopeNorm.z) - 0.16) / 0.3, 0, 1);
    const airDropSteep = this.airborne ? THREE.MathUtils.clamp(-this.vy / 18.0, 0, 1) : 0;
    const descentSteepness = Math.max(terrainSteep, airDropSteep);
    const windSpeedRatio =
      this.speed / Math.max(1, this.levelConfig.baseSpeed) + weatherCfg.ambientWindBoost + blizzardGust * 0.38;
    this.audio.setWindState(windSpeedRatio, currentAirHeight, this.slowMoIntensity, true, descentSteepness, this.airborne);

    if (this.popBoostTimer > 0) this.popBoostTimer -= dt;
    if (this.impactShakeDuration > 0 && this.impactShakeElapsed < this.impactShakeDuration) {
      this.impactShakeElapsed = Math.min(this.impactShakeDuration, this.impactShakeElapsed + dt);
    }
    this.impactDropOffset = Math.max(0, this.impactDropOffset - dt * 1.4);
    if (this.railExitCooldown > 0) this.railExitCooldown -= dt;
    if (this.halfpipeLaunchCooldown > 0) this.halfpipeLaunchCooldown -= dt;
    if (this.stumbleTimer > 0) this.stumbleTimer = Math.max(0, this.stumbleTimer - dt);
    this.landingCompress = Math.max(0, this.landingCompress - dt * 3.8);

    // Check Finish Gate crossing (Levels mode only — Endless, Ghost Race & Halfpipe Jam never use finish gate)
    if (this.mode === 'levels' && this.pos.z <= this.terrain.getFinishZ()) {
      this.endRun(false);
      return;
    }

    // Wipeout tumble recovery (avalanche keeps closing in outside Halfpipe Jam!)
    if (this.wipeoutTimer > 0) {
      this.wipeoutTimer -= dt;
      this.slowMoActive = false;
      this.speed = THREE.MathUtils.lerp(this.speed, 10.5, dt * 4);
      this.pos.z -= this.speed * dt;
      const centerX = this.terrain.getTrackCenterX(this.pos.z);
      this.pos.x += (centerX - this.pos.x) * dt * 1.8;
      this.pos.y = this.terrain.getHeight(this.pos.x, this.pos.z);
      this.trickRoll += dt * 7.8;
      this.audio.setCarveIntensity(0);
      this.audio.setGrindIntensity(0);
      if (this.wipeoutTimer <= 0) {
        this.resetAirTricks();
        this.speed = this.levelConfig.baseSpeed * 0.88;
      }
      if (this.mode !== 'halfpipe') {
        const heliResW = this.heli.update(dt, this.pos, this.speed, this.terrain, true);
        this.audio.setHeliProximity(heliResW.heliProximity, false);
        if (this.mode === 'ghost') {
          this.ghost.update(dt, this.pos, this.trickYaw, this.trickPitch, this.trickRoll, 'none', this.elapsed);
        }
        if (this.updateAvalanche(dt)) return;
      }
      this.terrain.update(this.pos.z);
      this.updateRiderVisuals(dt);
      this.particles.update(dt, this.pos);
      this.updateCamera(dt);
      this.updateEnvironmentFollow();
      this.tickHud(dt);
      this.syncWindowState();
      return;
    }

    // Downhill acceleration driven by level/endless speed curve, streak, ice boost, Nitro, Slalom Boost & obstacle stumble
    const iceSpeedBonus = this.onIce ? 6.5 : 0;
    const nitroSpeedBonus = this.nitroTimer > 0 ? 10.8 : 0;
    const slalomSpeedBonus = this.slalomBoostTimer > 0 ? 7.2 : 0;
    const progressNorm =
      this.mode === 'endless' || this.mode === 'avalanche' || this.mode === 'ghost' || this.mode === 'daily'
        ? Math.min(1, this.distanceMeters / 3000)
        : Math.min(1, Math.max(0, -this.pos.z / this.levelConfig.lengthMeters));
    const baseTargetSpeed = Math.min(
      this.levelConfig.maxSpeed + iceSpeedBonus + nitroSpeedBonus + slalomSpeedBonus,
      this.levelConfig.baseSpeed +
        (this.streak - 1) * 1.45 +
        progressNorm * 3.8 +
        iceSpeedBonus +
        nitroSpeedBonus +
        slalomSpeedBonus
    );
    const targetSpeed =
      this.stumbleTimer > 0 && this.nitroTimer <= 0 && this.slalomBoostTimer <= 0
        ? Math.min(baseTargetSpeed, this.levelConfig.baseSpeed * 0.48)
        : baseTargetSpeed;
    this.speed = THREE.MathUtils.lerp(
      this.speed,
      targetSpeed,
      simDt * (this.nitroTimer > 0 || this.slalomBoostTimer > 0 ? 5.8 : this.stumbleTimer > 0 ? 5.5 : 2.1)
    );

    // Emit flame & ice-crystal jet trail while Nitro Boost is active
    if (this.nitroTimer > 0) {
      this.nitroTrailAccum += simDt * 34;
      if (this.nitroTrailAccum >= 1) {
        this.nitroTrailAccum = 0;
        this.particles.emitNitroTrail(this.pos.x, this.pos.y, this.pos.z, this.speed / this.levelConfig.baseSpeed);
      }
    }

    const prevZ = this.pos.z;
    this.pos.z -= this.speed * simDt;

    const trackCenter = this.terrain.getTrackCenterX(this.pos.z);
    const ramp = this.terrain.getRampAt(this.pos.x, this.pos.z);
    const hpInfo = this.terrain.getHalfpipeInfo(this.pos.x, this.pos.z);
    this.inHalfpipe = Boolean(hpInfo);

    if (this.grinding && (this.activeRail || this.activeHalfpipeLip)) {
      this.onIce = false;
      this.grindTime += simDt;
      this.audio.setCarveIntensity(0);
      this.audio.setGrindIntensity(0.92, this.speed / this.levelConfig.baseSpeed, this.grindVariation);

      let reachedEnd = false;
      if (this.activeRail) {
        const sample = this.terrain.sampleRail(this.activeRail, this.pos.z);
        const snapLerp = this.grindTime < 0.1 ? Math.min(1, simDt * 28) : 1;
        this.pos.x = THREE.MathUtils.lerp(this.pos.x, sample.x, snapLerp);
        this.pos.y = THREE.MathUtils.lerp(this.pos.y, sample.y + 0.08, snapLerp);
        this.grindSlopePitch = THREE.MathUtils.lerp(this.grindSlopePitch, sample.slopePitch, simDt * 14);
        reachedEnd = this.pos.z <= this.activeRail.zEnd;

        // Award crisp modular rail/box transition bonus at the mid-rail kink, rainbow apex, or jib box press
        if (!this.railKinkAwarded && this.activeRail.style !== 'flat' && sample.t >= 0.46) {
          this.railKinkAwarded = true;
          const styleName =
            this.activeRail.style === 'rainbow'
              ? 'RAINBOW SLIDE'
              : this.activeRail.style === 'stepped'
                ? 'STEP DROP'
                : this.activeRail.style === 'kink_box'
                  ? 'KINK BOX SLIDE'
                  : this.activeRail.style === 'flat_box'
                    ? 'URBAN JIB BOX'
                    : 'KINK SLIDE';
          const stylePts =
            this.activeRail.style === 'rainbow'
              ? 220
              : this.activeRail.style === 'kink_box'
                ? 210
                : 180;
          this.pendingPoints += stylePts;
          this.pushComboLabel(styleName);
          this.emitTrickPopup(styleName, stylePts, 'rail', 'URBAN JIB');
        }
      } else if (this.activeHalfpipeLip) {
        const lip = this.activeHalfpipeLip;
        const cx = this.terrain.getTrackCenterX(this.pos.z);
        const lipDist = lip.hp.flatHalfWidth + lip.hp.wallWidth;
        const lipX = cx + lip.side * lipDist;
        const lipY = this.terrain.getBaseSlopeHeight(lipX, this.pos.z) + 0.14;
        const snapLerp = this.grindTime < 0.1 ? Math.min(1, simDt * 28) : 1;
        this.pos.x = THREE.MathUtils.lerp(this.pos.x, lipX, snapLerp);
        this.pos.y = THREE.MathUtils.lerp(this.pos.y, lipY, snapLerp);
        this.grindSlopePitch = THREE.MathUtils.lerp(this.grindSlopePitch, -this.levelConfig.slopeGrade, simDt * 12);
        reachedEnd = this.pos.z <= lip.hp.zEnd + 7.5;
      }
      this.vx = 0;

      // Live mid-grind style transitions:
      // - Lean back (S / Down / drag down) -> TAILPRESS
      // - Hard lateral steer -> BOARDSLIDE
      if (inp.leanY < -0.35 || inp.flipY < -0.35) {
        this.grindVariation = 'tailpress';
        if (!this.tailpressAwarded) {
          this.tailpressAwarded = true;
          this.grindLabel = 'TAILPRESS';
          this.pendingPoints += 180;
          this.pushComboLabel('TAILPRESS');
          this.emitTrickPopup('TAILPRESS', 180, 'rail', 'PRESS');
        }
      } else if (Math.abs(inp.steerX) > 0.42) {
        this.grindVariation = 'boardslide';
        if (!this.boardslideAwarded) {
          this.boardslideAwarded = true;
          this.grindLabel = 'BOARDSLIDE';
          this.pendingPoints += 160;
          this.pushComboLabel('BOARDSLIDE');
          this.emitTrickPopup('BOARDSLIDE', 160, 'rail', 'STYLE');
        }
      }

      const targetBoardYaw =
        this.grindVariation === 'boardslide'
          ? (Math.abs(inp.steerX) > 0.25
              ? -Math.sign(inp.steerX)
              : this.grindBoardYaw >= 0
                ? 1
                : -1) * (Math.PI * 0.5)
          : 0;
      const targetBoardPitch = this.grindVariation === 'tailpress' ? 0.44 : 0;

      this.grindBoardYaw = THREE.MathUtils.lerp(this.grindBoardYaw, targetBoardYaw, simDt * 11);
      this.grindBoardPitch = THREE.MathUtils.lerp(this.grindBoardPitch, targetBoardPitch, simDt * 12);
      this.grindBalance = THREE.MathUtils.lerp(this.grindBalance, -inp.steerX * 0.24, simDt * 8);

      const grindRate =
        this.grindVariation === 'tailpress' ? 340 : this.grindVariation === 'boardslide' ? 305 : 245;
      this.pendingPoints += Math.round(grindRate * simDt);

      this.grindSparkAccum += simDt * 36;
      if (this.grindSparkAccum >= 1) {
        this.grindSparkAccum = 0;
        this.particles.emitRailSparks(this.pos.x, this.pos.y - 0.04, this.pos.z, this.speed / this.levelConfig.baseSpeed);
      }

      if (inp.jumpQueued) {
        this.exitGrind(true);
      } else if (reachedEnd) {
        this.exitGrind(false);
      }
    } else if (!this.airborne) {
      this.audio.setGrindIntensity(0);
      this.onIce = !hpInfo && this.terrain.isOnIce(this.pos.x, this.pos.z);

      if (hpInfo) {
        const isJam = this.mode === 'halfpipe';
        const steerForce = inp.steerX * (isJam ? 28.5 : 24.4);
        const wallGravityPull = -hpInfo.wallSide * hpInfo.wallProgress * (isJam ? 13.6 : 11.8);
        const targetVx = steerForce + wallGravityPull;
        this.vx = THREE.MathUtils.lerp(this.vx, targetVx, Math.min(1, simDt * (isJam ? 9.6 : 8.6)));
        this.pos.x += this.vx * simDt;

        const maxPipeX = hpInfo.lipDist - 0.14;
        const clampedLocalX = Math.max(-maxPipeX, Math.min(maxPipeX, this.pos.x - hpInfo.centerX));
        this.pos.x = hpInfo.centerX + clampedLocalX;
      } else {
        // Sharp, grippy alpine carving friction with low-grip drift on glossy glacier ice patches
        const reversingEdge = Math.abs(inp.steerX) > 0.08 && inp.steerX * this.vx < -0.5;
        const neutralLine = Math.abs(inp.steerX) < 0.06;
        const baseGrip = this.onIce ? 2.6 : 11.5;
        const grip = this.onIce
          ? baseGrip
          : reversingEdge
            ? 15.8
            : neutralLine
              ? 13.2
              : baseGrip;
        const steerForce = inp.steerX * (this.onIce ? 13.5 : 19.2);
        let autoCenter = (trackCenter - this.pos.x) * (this.onIce ? 0.35 : 0.72);
        const upcoming = this.terrain.getUpcomingRamp(this.pos.z);
        if (upcoming && neutralLine) {
          autoCenter = (upcoming.centerX - this.pos.x) * 1.65;
        }
        this.vx = THREE.MathUtils.lerp(this.vx, steerForce + autoCenter, Math.min(1, simDt * grip));
        this.pos.x += this.vx * simDt;

        const upcomingPipe = this.terrain.getUpcomingHalfpipe(this.pos.z);
        const corridorHalf = upcomingPipe ? upcomingPipe.flatHalfWidth + upcomingPipe.wallWidth - 1.2 : 12.2;
        const minX = trackCenter - corridorHalf;
        const maxX = trackCenter + corridorHalf;
        this.pos.x = Math.max(minX, Math.min(maxX, this.pos.x));
      }

      this.carveAngle = THREE.MathUtils.lerp(this.carveAngle, -inp.steerX * 0.54, Math.min(1, simDt * 15.5));
      const groundY = this.terrain.getHeight(this.pos.x, this.pos.z);
      this.pos.y = groundY;

      // Persistent snow carve tracks & snow spray
      const n = this.terrain.getNormal(this.pos.x, this.pos.z, this.tmpNormal);
      this.particles.stampCarveTrack(this.pos.x, this.pos.y, this.pos.z, n, this.carveAngle, this.onIce, this.isNightRun);

      // Dynamic snow carving & icy edge-scrape SFX modulated by turning speed, snow density, ice & halfpipe wall steepness
      const speedRatio = Math.max(0.5, this.speed / this.levelConfig.baseSpeed);
      const absCarve = Math.min(1, Math.abs(this.carveAngle) / 0.45);
      const lateralTurn = Math.min(1, Math.abs(this.vx) / 14.0);
      const turnSpeedNorm = Math.min(1, absCarve * 0.58 + lateralTurn * 0.42);
      const weatherDensity =
        this.weather === 'blizzard'
          ? 0.9
          : this.weather === 'heavy_snow'
            ? 0.68
            : this.weather === 'golden_hour'
              ? 0.34
              : 0.24;
      const offCenterPowder = Math.min(0.24, (Math.abs(this.pos.x - trackCenter) / 12.0) * 0.24);
      const snowDensity = this.onIce ? 0.0 : Math.min(1, weatherDensity + offCenterPowder);

      const wallSteepness = hpInfo ? hpInfo.wallProgress : 0;
      const pipeWallSpray = wallSteepness * 0.4;
      const carveMag = Math.min(1, turnSpeedNorm * 0.72 + pipeWallSpray + descentSteepness * 0.22 + 0.28 * Math.min(1.3, speedRatio));
      this.audio.setCarveState(carveMag, turnSpeedNorm, speedRatio, snowDensity, this.onIce, descentSteepness, wallSteepness);

      // Crisp icy board edge-scrape burst + glistening crystal spray on entering glacier ice or biting hard into a steep halfpipe wall
      if ((this.onIce && (!this.wasOnIce || turnSpeedNorm > 0.52)) || (wallSteepness > 0.62 && turnSpeedNorm > 0.58)) {
        this.audio.playIceScrapeBurst(this.onIce ? 0.96 : 0.72);
        if (this.onIce) {
          this.particles.emitBurst(this.pos.x, this.pos.y + 0.15, this.pos.z, 8, 0xa8f0ff, 3.8);
        }
      }
      this.wasOnIce = this.onIce;

      this.sprayAccum += simDt * (12 + (absCarve + pipeWallSpray) * 34) * speedRatio;
      if (this.sprayAccum >= 1) {
        this.sprayAccum = 0;
        this.particles.emitEdgeCarveSpray(this.pos.x, this.pos.y, this.pos.z, this.carveAngle, speedRatio, this.onIce || wallSteepness > 0.55);
      }

      // Check in-track backcountry obstacle collision (hidden tree stumps, log jams, snow mounds, rocks & pine trees)
      const hitOb = this.reviveInvulnTimer > 0 ? null : this.terrain.checkObstacleCollision(this.pos.x, this.pos.y, this.pos.z);
      if (hitOb && hitOb.id !== this.lastObstacleHitId) {
        this.lastObstacleHitId = hitOb.id;
        if (hitOb.type === 'stump') {
          // Low-profile hidden tree stump clips board, trips/slows rider (can be ollied over!)
          this.stumbleTimer = 0.78;
          this.speed = Math.min(this.speed * 0.56, this.levelConfig.baseSpeed * 0.52);
          this.streak = 1;
          this.landingCompress = 0.86;
          this.triggerImpactShake(0.28, 0.3, 0.12);
          this.audio.playObstacleHit('stump');
          this.particles.emitBurst(this.pos.x, this.pos.y + 0.3, this.pos.z, 12, 0x7c5334, 4.4);
          this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, 1.15);
          this.events.emit('callout', {
            title: 'TREE STUMP!',
            subtitle: 'TRIPPED • OLLIE OVER!',
            tone: 'wipeout',
          });
          try {
            navigator.vibrate?.(28);
          } catch {
            // Ignore
          }
        } else if (hitOb.type === 'snow_mound') {
          // Heavy stumble + speed loss feeding into avalanche tension
          this.stumbleTimer = 0.9;
          this.speed = Math.min(this.speed * 0.52, this.levelConfig.baseSpeed * 0.48);
          this.streak = 1;
          this.landingCompress = 0.92;
          this.triggerImpactShake(0.32, 0.36, 0.14);
          this.audio.playObstacleHit('mound');
          this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, 1.45);
          this.events.emit('callout', {
            title: 'SNOW MOUND!',
            subtitle: 'SLOWED!',
            tone: 'wipeout',
          });
          try {
            navigator.vibrate?.(32);
          } catch {
            // Ignore
          }
        } else if (hitOb.type === 'log_jam') {
          this.audio.playObstacleHit('log');
          this.particles.emitBurst(this.pos.x, this.pos.y + 0.45, this.pos.z, 16, 0x8b5a2b, 5.4);
          this.triggerWipeout('LOG JAM!');
        } else {
          this.triggerWipeout(hitOb.type === 'pine' ? 'TREE HIT!' : 'ROCK HIT!');
        }
      } else if (!this.trySnapToRail(false, inp)) {
        const hpNow = this.terrain.getHalfpipeInfo(this.pos.x, this.pos.z);
        const windLip = !hpNow ? this.terrain.getWindLipAt(this.pos.x, this.pos.z) : null;
        let launchedFromPipe = false;

        if (hpNow && this.halfpipeLaunchCooldown <= 0 && hpNow.blend >= 0.5 && hpNow.wallSide !== 0) {
          const isJam = this.mode === 'halfpipe';
          const outwardSpeed = this.vx * hpNow.wallSide;
          const autoLip = hpNow.wallProgress >= (isJam ? 0.74 : 0.78) && outwardSpeed > 1.5;
          const popLip = inp.jumpQueued && hpNow.wallProgress >= (isJam ? 0.45 : 0.52);
          if (autoLip || popLip) {
            launchedFromPipe = true;
            this.halfpipeLaunchCooldown = 0.46;
            this.lastHalfpipeWallSide = hpNow.wallSide;
            const boosted = popLip || this.popBoostTimer > 0 || outwardSpeed > 7.5;
            const speedExtra = isJam ? Math.min(3.8, Math.max(0, outwardSpeed - 4.0) * 0.32) : 0;
            const launchVy = isJam
              ? (boosted ? 19.6 : 16.8) + speedExtra
              : boosted
                ? 15.8
                : 13.6;

            const steeringAcross = Math.sign(inp.steerX) === -hpNow.wallSide;
            this.vx = -hpNow.wallSide * (isJam ? (steeringAcross ? 12.4 : 8.2) : steeringAcross ? 10.2 : 6.4);

            this.launchAir(launchVy, boosted, false, true, inp.steerX);
            this.pendingPoints += isJam ? 250 : 200;
            this.pushComboLabel(isJam ? 'VERT WALL AIR' : 'HALFPIPE AIR');
            this.emitTrickPopup(isJam ? 'VERT LAUNCH!' : 'HALFPIPE AIR', isJam ? 250 : 200, 'air', 'VERT');
          }
        }

        if (!launchedFromPipe) {
          // Natural Wind Lip mini-kicker launch with dramatic snow-spray burst
          if (
            windLip &&
            windLip.id !== this.lastWindLipId &&
            ((inp.jumpQueued && this.pos.z <= windLip.zLip + 4.0) || (prevZ >= windLip.zLip && this.pos.z < windLip.zLip))
          ) {
            this.lastWindLipId = windLip.id;
            const boosted = inp.jumpQueued || this.popBoostTimer > 0;
            this.launchAir(boosted ? 13.8 : 11.4, boosted, false, true, inp.steerX);
            this.audio.playWindLipLaunch();
            this.particles.emitTakeoffBurst(this.pos.x, this.pos.y, this.pos.z, 1.6);
            this.particles.emitBurst(this.pos.x, this.pos.y + 0.3, this.pos.z, 20, 0xe8f8ff, 5.8);
            this.pendingPoints += 220;
            this.pushComboLabel('WIND LIP');
            this.emitTrickPopup('WIND LIP!', 220, 'air', 'BONUS AIR');
          } else if (inp.jumpQueued) {
            this.popBoostTimer = 0.42;
            if (!ramp) {
              this.launchAir(9.2, false, false, false, inp.steerX);
            } else if (this.pos.z <= ramp.zLip + 6.5) {
              this.lastRampId = ramp.id;
              this.launchAir(14.8, true, false, true, inp.steerX);
              this.awardNeonGateBonus(ramp.id);
            }
          }

          if (!this.airborne && ramp && ramp.id !== this.lastRampId && prevZ >= ramp.zLip && this.pos.z < ramp.zLip) {
            this.lastRampId = ramp.id;
            const boosted = this.popBoostTimer > 0;
            this.launchAir(boosted ? 15.2 : 12.0, boosted, false, true, inp.steerX);
            this.awardNeonGateBonus(ramp.id);
          }
        }
      }
    } else {
      // AIRBORNE BIG AIR PHYSICS & TRICK COMBO
      this.onIce = false;
      this.wasOnIce = false;
      this.airTime += simDt;
      this.audio.setCarveIntensity(0);
      this.audio.setGrindIntensity(0);

      if (hpInfo) {
        const airSteerTarget = Math.abs(inp.steerX) > 0.08 ? inp.steerX * 11.2 : this.vx * 0.96;
        this.vx = THREE.MathUtils.lerp(this.vx, airSteerTarget, simDt * 1.9);
        this.pos.x += this.vx * simDt;
        const maxAirX = hpInfo.lipDist - 0.35;
        const clampedLocal = Math.max(-maxAirX, Math.min(maxAirX, this.pos.x - hpInfo.centerX));
        this.pos.x = hpInfo.centerX + clampedLocal;
      } else {
        this.vx = THREE.MathUtils.lerp(this.vx, (trackCenter - this.pos.x) * 0.45, simDt * 1.4);
        this.pos.x += this.vx * simDt;
      }

      this.vy -= GRAVITY * simDt;
      this.pos.y += this.vy * simDt;

      if (this.trySnapToRail(true, inp)) {
        const heliSnap = this.heli.update(dt, this.pos, this.speed, this.terrain, true);
        this.audio.setHeliProximity(heliSnap.heliProximity, false);
        this.terrain.update(this.pos.z);
        this.updateRiderVisuals(dt);
        this.updateNightEffects(simDt, false);
        this.particles.update(simDt, this.pos);
        this.updateCamera(dt);
        this.updateEnvironmentFollow();
        this.tickHud(dt);
        this.syncWindowState();
        return;
      }

      const groundY = this.terrain.getHeight(this.pos.x, this.pos.z);
      const heightAbove = this.pos.y - groundY;
      this.peakAirHeight = Math.max(this.peakAirHeight, heightAbove);

      // Cleanly ollieing over a hidden tree stump, log jam, or snow mound awards a bonus popup!
      const hopOb = this.terrain.checkObstacleHopOver(this.pos.x, this.pos.y, this.pos.z);
      if (hopOb && hopOb.id !== this.lastObstacleHopId) {
        this.lastObstacleHopId = hopOb.id;
        const hopPts = hopOb.type === 'stump' ? 180 : hopOb.type === 'log_jam' ? 220 : 160;
        const hopLabel = hopOb.type === 'stump' ? 'STUMP HOP!' : hopOb.type === 'log_jam' ? 'LOG HOP!' : 'MOUND HOP!';
        this.pendingPoints += hopPts;
        this.pushComboLabel(hopOb.type === 'stump' ? 'STUMP HOP' : 'OBSTACLE HOP');
        this.emitTrickPopup(hopLabel, hopPts, 'air', 'OLLIE CLEAR');
        this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, 0x2ee59d);
      }

      // Scaled Air-Time tick rewards & Hang-Time milestones for lofty big air
      if (this.airTime > 0.75 && heightAbove > 1.2) {
        this.airTimeTickAccum += trickDt;
        if (this.airTimeTickAccum >= 0.45) {
          this.airTimeTickAccum -= 0.45;
          const airTickPts = Math.round(55 + this.airTime * 68 + Math.min(14, heightAbove) * 14);
          this.pendingPoints += airTickPts;
        }
        const hangMilestones = [
          { t: 1.45, name: 'HANG TIME!', badge: 'BIG AIR', pts: 200, tier: 'air' as TrickPopupTier },
          { t: 2.25, name: 'MEGA HANG TIME!', badge: 'LOFTY ×1.3', pts: 380, tier: 'epic' as TrickPopupTier },
          { t: 3.05, name: 'SKYMASTER AIR!', badge: 'STRATOSPHERE', pts: 650, tier: 'epic' as TrickPopupTier },
        ];
        while (
          this.airTimeMilestoneIdx < hangMilestones.length &&
          this.airTime >= hangMilestones[this.airTimeMilestoneIdx].t
        ) {
          const hm = hangMilestones[this.airTimeMilestoneIdx++];
          this.pendingPoints += hm.pts;
          this.pushComboLabel(hm.badge);
          this.emitTrickPopup(hm.name, hm.pts, hm.tier, hm.badge);
          this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, 0x38e8ff);
        }
      }

      // Live Halfpipe Jam air-height milestone callouts (meters + feet)
      if (this.mode === 'halfpipe') {
        this.halfpipeCurrentAir = Math.max(0, heightAbove);
        const milestones = [
          { m: 4.5, label: '4.5m / 15 FT!', badge: 'BIG AIR', pts: 150, tier: 'air' as TrickPopupTier },
          { m: 7.5, label: '7.5m / 25 FT!', badge: 'MEGA VERT', pts: 250, tier: 'epic' as TrickPopupTier },
          { m: 10.5, label: '10.5m / 35 FT!', badge: 'SKY HIGH!', pts: 400, tier: 'epic' as TrickPopupTier },
          { m: 13.5, label: '13.5m / 45 FT!', badge: 'STRATOSPHERE!', pts: 600, tier: 'epic' as TrickPopupTier },
        ];
        while (
          this.airHeightMilestoneIdx < milestones.length &&
          heightAbove >= milestones[this.airHeightMilestoneIdx].m
        ) {
          const ms = milestones[this.airHeightMilestoneIdx++];
          this.pendingPoints += ms.pts;
          this.pushComboLabel(ms.badge);
          this.emitTrickPopup(ms.label, ms.pts, ms.tier, ms.badge);
          this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, 0xffca3a);
        }
      }

      if (
        !this.slowMoTriggeredThisJump &&
        ((this.launchedFromBigFeature && heightAbove >= 5.2 && this.vy < 8.2 && this.vy > -4.2) ||
          (this.launchedFromBigFeature &&
            heightAbove >= 4.2 &&
            (this.activeGrab !== 'none' || this.spinMilestones >= 1 || this.comboLabels.length >= 2)) ||
          heightAbove >= 7.2)
      ) {
        this.slowMoTriggeredThisJump = true;
        this.slowMoActive = true;
        this.slowMoElapsed = 0;
        this.hadBigAirThisJump = true;
        this.audio.playSlowMoSwell();
        if (!this.bigAirVoicePlayedThisJump) {
          this.bigAirVoicePlayedThisJump = true;
          this.audio.playRiderVoice('big_air');
        }
        this.emitTrickPopup('MEGA AIR', undefined, 'epic', 'SLOW-MO');
      }

      if (
        this.peakAirHeight >= 3.6 ||
        this.spinMilestones >= 1 ||
        this.flipMilestones >= 1 ||
        this.activeGrab !== 'none' ||
        this.comboLabels.length >= 2
      ) {
        this.hadBigAirThisJump = true;
      }

      // Arcade-tight aerial spin control with instant snap & crisp landing braking
      if (Math.abs(inp.steerX) > 0.04) {
        const targetSpin = -inp.steerX * MAX_SPIN_SPEED;
        const reversingSpin = targetSpin * this.spinVel < -0.2;
        const spinAccel = reversingSpin ? 28.0 : 21.5;
        this.spinVel = THREE.MathUtils.lerp(this.spinVel, targetSpin, Math.min(1, trickDt * spinAccel));
      } else {
        this.spinVel = THREE.MathUtils.lerp(this.spinVel, 0, Math.min(1, trickDt * 24.0));
        if (Math.abs(this.spinVel) < 0.06) this.spinVel = 0;

        if (this.vy < -1.0 && heightAbove < 4.8 && Math.abs(this.spinVel) < 2.2) {
          const err = landingYawError(this.trickYaw);
          if (Math.abs(err) < THREE.MathUtils.degToRad(this.levelConfig.cleanYawTol * 0.72)) {
            this.trickYaw -= err * Math.min(1, trickDt * 6.8);
          }
        }
      }

      const dYaw = this.spinVel * trickDt;
      this.trickYaw += dYaw;
      this.totalSpinRad += Math.abs(dYaw);

      // Progressive rotation tier scoring + Off-Axis Cork 720/900/1080+ detection
      const newSpinSteps = Math.floor((this.totalSpinRad + 0.36) / Math.PI);
      if (newSpinSteps > this.spinMilestones) {
        this.spinMilestones = newSpinSteps;
        const deg = this.spinMilestones * 180;
        const isOffAxisCork =
          deg >= 720 &&
          (Math.abs(this.flipVel) > 1.1 || Math.abs(this.offAxisRoll) > 0.28 || this.totalFlipRad > 1.1);
        const spinTierPts =
          deg === 180
            ? 200
            : deg === 360
              ? 340
              : deg === 540
                ? 520
                : deg === 720
                  ? 780
                  : deg === 900
                    ? 1120
                    : 1500 + Math.max(0, this.spinMilestones - 6) * 450;
        const corkBonus = isOffAxisCork ? 280 : 0;
        const totalSpinPts = spinTierPts + corkBonus;
        const spinLabel = isOffAxisCork ? `CORK ${deg}` : `${deg}° SPIN`;
        this.pendingPoints += totalSpinPts;
        this.pushComboLabel(spinLabel);
        this.audio.playSfx('spin', 0.68, 0.92 + Math.min(0.65, this.spinMilestones * 0.11));
        const spinTier: TrickPopupTier = isOffAxisCork ? 'flip' : deg >= 540 ? 'epic' : 'spin';
        const spinBadge = isOffAxisCork
          ? 'OFF-AXIS PRO!'
          : deg >= 1080
            ? 'LEGENDARY!'
            : deg >= 900
              ? 'INSANE 900!'
              : deg >= 720
                ? 'PRO 720!'
                : deg >= 540
                  ? 'BIG SPIN'
                  : deg >= 360
                    ? 'STYLISH'
                    : undefined;
        this.emitTrickPopup(spinLabel, totalSpinPts, spinTier, spinBadge);
        if (deg >= 540) {
          this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, isOffAxisCork ? 0xc084fc : 0xffca3a);
        }

        // Grab + Big Spin / Cork signature combo!
        if (this.activeGrab !== 'none' && deg >= 360) {
          const gDef = GRAB_DEFS[this.activeGrab];
          const comboKey = `grabspin:${this.activeGrab}:${deg}`;
          if (!this.grabComboKeys.has(comboKey)) {
            this.grabComboKeys.add(comboKey);
            const comboPts = isOffAxisCork ? 480 : deg >= 720 ? 380 : 260;
            const comboName = isOffAxisCork ? `${gDef.shortLabel} + CORK ${deg}!` : `${gDef.shortLabel} ${deg}°!`;
            this.pendingPoints += comboPts;
            this.pushComboLabel(comboName.replace(/!$/, ''));
            this.emitTrickPopup(comboName, comboPts, 'combo', 'PRO COMBO');
            this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, 0xffca3a);
          }
        }

        if (this.exitedFromRail && !this.railToAirAwarded) {
          this.railToAirAwarded = true;
          this.streak = Math.min(10, this.streak + 1);
          this.pendingPoints += 240;
          this.pushComboLabel('RAIL-TO-AIR');
          this.emitTrickPopup('RAIL-TO-AIR!', 240, 'epic', `JIB ×${this.streak}`);
        }
      }

      // Snappy aerial inverted flips & off-axis Rodeo / Misty / Cork spins
      if (Math.abs(inp.flipY) > 0.14) {
        const targetFlip = inp.flipY * 6.35;
        this.flipVel = THREE.MathUtils.lerp(this.flipVel, targetFlip, Math.min(1, trickDt * 18.5));
        const dPitch = this.flipVel * trickDt;
        this.trickPitch += dPitch;
        this.totalFlipRad += Math.abs(dPitch);

        const isDiagonal = Math.abs(inp.steerX) > 0.24 || Math.abs(this.spinVel) > 2.4;
        if (isDiagonal) {
          const offSign = Math.abs(inp.steerX) > 0.1 ? Math.sign(inp.steerX) : -Math.sign(this.spinVel || 1);
          this.offAxisRoll = THREE.MathUtils.lerp(this.offAxisRoll, offSign * 0.78, Math.min(1, trickDt * 9.5));
          this.activeFlipStyle = inp.flipY > 0 ? (this.spinMilestones >= 3 ? 'cork' : 'rodeo') : 'misty';
        } else {
          this.offAxisRoll = THREE.MathUtils.lerp(this.offAxisRoll, 0, Math.min(1, trickDt * 8.0));
          this.activeFlipStyle = inp.flipY > 0 ? 'backflip' : 'frontflip';
        }

        const newFlipSteps = Math.floor((this.totalFlipRad + 0.45) / (Math.PI * 2));
        if (newFlipSteps > this.flipMilestones) {
          this.flipMilestones = newFlipSteps;
          const isBackAxis = inp.flipY > 0;
          if (isBackAxis) {
            this.jumpBackflips++;
          }

          let label: string;
          let badge: string;
          let flipPts: number;
          if (isDiagonal) {
            if (isBackAxis && this.spinMilestones >= 3) {
              const corkDeg = Math.max(720, this.spinMilestones * 180);
              label = `CORK ${corkDeg}`;
              badge = 'SIGNATURE PRO';
              flipPts = 960 + Math.max(0, this.flipMilestones - 1) * 420;
            } else if (isBackAxis) {
              label = this.flipMilestones >= 2 ? 'DOUBLE RODEO!' : 'RODEO FLIP';
              badge = 'OFF-AXIS';
              flipPts = this.flipMilestones >= 2 ? 1150 : 780;
            } else {
              label = this.flipMilestones >= 2 ? 'DOUBLE MISTY!' : 'MISTY FLIP';
              badge = 'OFF-AXIS';
              flipPts = this.flipMilestones >= 2 ? 1150 : 780;
            }
          } else {
            if (isBackAxis) {
              label = this.flipMilestones >= 2 ? 'DOUBLE BACKFLIP' : 'BACKFLIP';
            } else {
              label = this.flipMilestones >= 2 ? 'DOUBLE FRONTFLIP' : 'FRONTFLIP';
            }
            badge = this.flipMilestones >= 2 ? 'DOUBLE INVERT' : 'INVERTED';
            flipPts = this.flipMilestones >= 2 ? 960 : 560;
          }

          this.lastFlipLabelThisJump = label.replace(/!$/, '');
          this.pendingPoints += flipPts;
          this.pushComboLabel(label.replace(/!$/, ''));
          this.audio.playSfx('spin', 0.78, 1.28 + Math.min(0.3, (this.flipMilestones - 1) * 0.14));
          this.emitTrickPopup(label, flipPts, 'flip', badge);
          this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, 0xc084fc);

          // Grab + Flip signature combo!
          if (this.activeGrab !== 'none') {
            const gDef = GRAB_DEFS[this.activeGrab];
            const comboKey = `grabflip:${this.activeGrab}:${label}`;
            if (!this.grabComboKeys.has(comboKey)) {
              this.grabComboKeys.add(comboKey);
              const comboPts = 420;
              const comboName = `${gDef.shortLabel} ${label.replace(/!$/, '')}!`;
              this.pendingPoints += comboPts;
              this.pushComboLabel(comboName.replace(/!$/, ''));
              this.emitTrickPopup(comboName, comboPts, 'combo', 'PRO COMBO');
              this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, 0xffca3a);
            }
          }
        }
      } else {
        this.flipVel = THREE.MathUtils.lerp(this.flipVel, 0, Math.min(1, trickDt * 18.5));
        this.offAxisRoll = THREE.MathUtils.lerp(this.offAxisRoll, 0, Math.min(1, trickDt * 9.0));
        if (Math.abs(this.flipVel) < 0.25) {
          this.activeFlipStyle = 'none';
        }
        const normPitch = normalizeAngle(this.trickPitch);
        this.trickPitch -= normPitch * Math.min(1, trickDt * 5.8);
      }

      // Signature Grab & Grab Combo control (Indy, Melon, Method, Stalefish, Nosegrab, Tailgrab, Japan Air)
      const nearLanding = this.vy < -2.0 && heightAbove < 1.15;
      if (inp.grabHeld) {
        this.grabBufferTimer = 0.16;
      } else if (this.grabBufferTimer > 0) {
        this.grabBufferTimer = Math.max(0, this.grabBufferTimer - dt);
      }

      const canGrab = !nearLanding && heightAbove > 0.28;
      const wantsGrab = inp.grabHeld || this.grabBufferTimer > 0;

      if (wantsGrab && canGrab) {
        this.grabReleaseGrace = 0.08;
        const explicitVariant = inp.grabType !== 'none' ? inp.grabType : null;
        const switchingGrab =
          this.grabWasHeld &&
          explicitVariant !== null &&
          explicitVariant !== this.activeGrab &&
          this.grabHoldTime >= 0.14;

        if (!this.grabWasHeld || switchingGrab) {
          this.grabWasHeld = true;
          this.grabBufferTimer = 0;

          let chosenGrab: Exclude<GrabType, 'none'>;
          if (explicitVariant) {
            chosenGrab = explicitVariant;
          } else {
            chosenGrab = GRAB_SEQUENCE[this.grabIndex % GRAB_SEQUENCE.length];
            this.grabIndex++;
          }

          const prevGrab = this.previousGrabThisJump;
          this.activeGrab = chosenGrab;
          this.previousGrabThisJump = chosenGrab;
          this.jumpUniqueGrabs.add(chosenGrab);
          if (chosenGrab === 'method') {
            this.recordDailyProgress('method_grab', 1);
          }
          this.grabChainCount++;
          this.grabHoldTime = 0;

          const def = GRAB_DEFS[chosenGrab];
          const chainBonus = this.grabChainCount > 1 ? 95 * (this.grabChainCount - 1) : 0;
          const grabPts = def.points + chainBonus;
          this.pendingPoints += grabPts;
          this.pushComboLabel(def.label);
          this.audio.playSfx('grab', 0.72, def.sfxPitch + Math.min(0.24, (this.grabChainCount - 1) * 0.06));
          this.emitTrickPopup(
            def.label,
            grabPts,
            def.tier,
            chainBonus > 0 ? `CHAIN +${chainBonus}` : def.badge,
            chosenGrab
          );

          // Named Grab-to-Grab Combo (e.g. INDY TO METHOD!, NOSE TO TAIL!, MELON TO JAPAN AIR!)
          if (prevGrab && prevGrab !== chosenGrab) {
            const pairKey = `grab2grab:${prevGrab}:${chosenGrab}`;
            if (!this.grabComboKeys.has(pairKey)) {
              this.grabComboKeys.add(pairKey);
              const prevDef = GRAB_DEFS[prevGrab];
              const isProPair =
                chosenGrab === 'japan_air' ||
                chosenGrab === 'method' ||
                prevGrab === 'japan_air' ||
                prevGrab === 'method';
              const comboBonus = isProPair ? 360 : 280;
              const comboTitle = `${prevDef.shortLabel} TO ${def.shortLabel}!`;
              this.pendingPoints += comboBonus;
              this.pushComboLabel(comboTitle.replace(/!$/, ''));
              this.emitTrickPopup(comboTitle, comboBonus, 'combo', 'GRAB COMBO');
              this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, 0xffca3a);
            }
          } else if (this.lastFlipLabelThisJump) {
            // Flip-to-Grab signature combo!
            const fgKey = `flipgrab:${this.lastFlipLabelThisJump}:${chosenGrab}`;
            if (!this.grabComboKeys.has(fgKey)) {
              this.grabComboKeys.add(fgKey);
              const comboPts = 360;
              const comboTitle = `${def.shortLabel} ${this.lastFlipLabelThisJump}!`;
              this.pendingPoints += comboPts;
              this.pushComboLabel(comboTitle.replace(/!$/, ''));
              this.emitTrickPopup(comboTitle, comboPts, 'combo', 'PRO COMBO');
              this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, 0xffca3a);
            }
          }

          if (this.exitedFromRail && !this.railToAirAwarded) {
            this.railToAirAwarded = true;
            this.streak = Math.min(10, this.streak + 1);
            this.pendingPoints += 240;
            this.pushComboLabel('RAIL-TO-AIR');
            this.emitTrickPopup('RAIL-TO-AIR!', 240, 'epic', `JIB ×${this.streak}`);
          }
        }

        if (this.activeGrab !== 'none') {
          const activeDef = GRAB_DEFS[this.activeGrab];
          this.grabHoldTime += trickDt;
          this.pendingPoints += Math.round(activeDef.holdRate * trickDt);
          if (Math.random() < 0.48) {
            this.particles.emitTrickSpark(this.pos.x, this.pos.y, this.pos.z, activeDef.sparkColor);
          }
        }
      } else {
        if (nearLanding) {
          this.grabReleaseGrace = 0;
          this.grabWasHeld = false;
          this.activeGrab = 'none';
        } else if (this.grabReleaseGrace > 0 && this.activeGrab !== 'none') {
          this.grabReleaseGrace -= dt;
        } else {
          this.grabWasHeld = false;
          this.activeGrab = 'none';
        }
      }

      if (this.pos.y <= groundY && this.vy < 0) {
        const impactVy = Math.abs(this.vy);
        this.pos.y = groundY;
        this.resolveLanding(impactVy);
      }
    }

    // Check Neon Slalom Trick Gates on Endless, Ghost Race & Daily Challenge slopes
    if (this.mode === 'endless' || this.mode === 'ghost' || this.mode === 'daily') {
      const slalomGate = this.terrain.checkSlalomGatePass(prevZ, this.pos.z, this.pos.x);
      if (slalomGate) {
        this.slalomGatesCleared++;
        this.recordDailyProgress('slalom_gate', 1);
        const isTricking =
          this.activeGrab !== 'none' ||
          Math.abs(this.spinVel) > 1.15 ||
          this.spinMilestones >= 1 ||
          Math.abs(this.trickYaw) > 0.42 ||
          Math.abs(this.flipVel) > 1.0 ||
          this.flipMilestones >= 1;

        slalomGate.trickCleared = isTricking;
        this.terrain.flashSlalomGate(slalomGate.id, isTricking);

        if (isTricking) {
          this.slalomTrickGates++;
          this.slalomBoostTimer = SLALOM_BOOST_DURATION;
          this.stumbleTimer = 0;
          this.streak = Math.min(8, this.streak + 1);
          this.speed = Math.min(this.levelConfig.maxSpeed + 9.0, this.speed + 5.8);
          const pts = 400;
          this.score += pts;
          this.recordDailyProgress('run_score', this.score, true);
          if (this.airborne || this.grinding) {
            this.pendingPoints += 220;
            this.pushComboLabel('NEON SLALOM');
          }
          this.audio.playSlalomGateSfx(true, this.streak);
          this.audio.playCrowdCheer(0.88, 1.55);
          this.particles.emitNeonGateBurst(this.pos.x, this.pos.y + 0.6, this.pos.z, slalomGate.colorHex);
          this.particles.emitBurst(this.pos.x, this.pos.y + 0.5, this.pos.z, 18, 0xffca3a, 6.2);
          this.triggerImpactShake(0.14, 0.2, 0.03);
          this.emitTrickPopup('NEON SLALOM!', pts, 'epic', `BOOST ×${this.streak}`);
          this.events.emit('callout', {
            title: 'SLALOM TRICK BOOST!',
            subtitle: `+${pts} • ×${this.streak}`,
            tone: 'perfect',
          });
          try {
            navigator.vibrate?.([14, 18, 22]);
          } catch {
            // Ignore
          }
        } else {
          this.slalomBoostTimer = Math.max(this.slalomBoostTimer, 0.85);
          this.speed = Math.min(this.levelConfig.maxSpeed + 4.5, this.speed + 2.4);
          const pts = 150;
          this.score += pts;
          this.audio.playSlalomGateSfx(false, this.streak);
          this.audio.playCrowdCheer(0.42, 0.95);
          this.particles.emitNeonGateBurst(this.pos.x, this.pos.y + 0.5, this.pos.z, slalomGate.colorHex);
          this.emitTrickPopup('SLALOM LINE', pts, 'air', 'CLEAN');
        }
      }
    }

    // Update timed stunt challenges at upcoming glowing neon gates
    if (this.mode !== 'halfpipe') {
      this.updateStuntChallenges(dt, simDt);
    }

    // Update Ghost Race recording & live translucent 3D ghost rider replay
    if (this.mode === 'ghost') {
      const ghostRoll = this.airborne ? this.trickRoll : this.boardNormalRoll + this.carveAngle * 0.82;
      const ghostPitch = this.airborne ? this.trickPitch : this.boardNormalPitch;
      const ghostYaw = this.airborne ? this.trickYaw : 0;
      const ghostUpdate = this.ghost.update(
        simDt,
        this.pos,
        ghostYaw,
        ghostPitch,
        ghostRoll,
        this.activeGrab,
        this.elapsed
      );
      this.ghostTrailAccum += simDt * 14;
      if (this.ghostTrailAccum >= 1) {
        this.ghostTrailAccum = 0;
        this.particles.emitTrickSpark(
          ghostUpdate.ghostPos.x,
          ghostUpdate.ghostPos.y + 0.3,
          ghostUpdate.ghostPos.z,
          0x67e8f9
        );
      }
      if (ghostUpdate.justBeatRecord) {
        this.audio.playGhostRecordSfx();
        this.events.emit('callout', {
          title: 'NEW GHOST RECORD!',
          subtitle: 'KEEP SHREDDING!',
          tone: 'perfect',
        });
      }
    }

    // Check collectible flare sticks during Night Runs
    if (this.isNightRun) {
      const pickedFlare = this.terrain.checkFlarePickup(this.pos.x, this.pos.y, this.pos.z);
      if (pickedFlare) {
        this.flareTimer = Math.min(18.0, Math.max(this.flareTimer, 0) + 10.0);
        this.score += 250;
        this.audio.playFlareIgnite();
        this.particles.emitNeonGateBurst(this.pos.x, this.pos.y + 0.6, this.pos.z, 0xff7a29);
        this.emitTrickPopup('FLARE STICK!', 250, 'epic', 'NIGHT LIGHT');
        try {
          navigator.vibrate?.(16);
        } catch {
          // Ignore
        }
      }
    }

    // Update Rescue Helicopter flybys & Avalanche (disabled in Halfpipe Jam contest mode)
    if (this.mode !== 'halfpipe') {
      const heliResult = this.heli.update(simDt, this.pos, this.speed, this.terrain, true);
      this.audio.setHeliProximity(heliResult.heliProximity, false);
      if (heliResult.collectedNitro) {
        this.nitroTimer = NITRO_DURATION;
        this.stumbleTimer = 0;
        this.score += 350;
        this.speed = Math.min(this.levelConfig.maxSpeed + 12.0, this.speed + 9.5);
        this.audio.playNitroBoost();
        const burstPos = heliResult.nitroPos || this.pos;
        this.particles.emitBurst(burstPos.x, burstPos.y + 0.5, burstPos.z, 26, 0x22d3ee, 6.4);
        this.particles.emitBurst(burstPos.x, burstPos.y + 0.5, burstPos.z, 18, 0xff7a29, 5.8);
        this.triggerImpactShake(0.18, 0.24, 0.04);
        this.emitTrickPopup('NITRO BOOST!', 350, 'epic', 'NITRO');
        this.events.emit('callout', {
          title: 'NITRO BOOST!',
          subtitle: '+350',
          tone: 'perfect',
        });
        try {
          navigator.vibrate?.([15, 20, 25]);
        } catch {
          // Ignore
        }
      }

      if (this.updateAvalanche(simDt)) return;
    }

    if (this.stompCelebrationTimer > 0) {
      this.stompCelebrationTimer = Math.max(0, this.stompCelebrationTimer - dt);
    }

    const streakSpeedRatio = Math.max(0, (this.speed - 22) / 22);
    const windStreakIntensity = Math.max(
      this.nitroTimer > 0 || this.slalomBoostTimer > 0 ? 1.0 : 0,
      this.airborne
        ? Math.min(1, 0.4 + this.peakAirHeight * 0.12)
        : Math.min(0.85, streakSpeedRatio * 0.78 + (this.onIce ? 0.2 : 0))
    );

    this.terrain.update(this.pos.z);
    this.updateRiderVisuals(dt);
    const recGroundY = this.terrain.getHeight(this.pos.x, this.pos.z);
    const recAirH = this.airborne ? Math.max(0, this.pos.y - recGroundY) : 0;
    this.highlights.recordStep(
      simDt,
      this.pos,
      this.riderRoot.rotation,
      this.riderSpinGroup.rotation,
      this.activeGrab,
      this.airborne,
      this.grinding,
      recAirH
    );
    this.updateNightEffects(simDt, false);
    const swirlBoost = Math.min(
      1.2,
      blizzardGust * 0.55 + this.avalancheDanger * 0.65 + (this.mode === 'avalanche' ? 0.25 : 0)
    );
    this.particles.update(
      simDt,
      this.pos,
      windStreakIntensity,
      this.nitroTimer > 0 || this.slalomBoostTimer > 0,
      swirlBoost
    );
    this.updateCamera(dt);
    this.updateEnvironmentFollow();
    this.tickHud(dt);
    this.syncWindowState();
  }

  private launchAir(
    upwardVel: number,
    boosted: boolean,
    keepCombo = false,
    bigFeature = false,
    initialSteer = 0
  ): void {
    this.airborne = true;
    this.airTime = 0;
    this.peakAirHeight = 0;
    this.vy = upwardVel;
    this.slowMoActive = false;
    this.slowMoElapsed = 0;
    this.slowMoTriggeredThisJump = false;
    this.launchedFromBigFeature = bigFeature;
    this.hadBigAirThisJump = bigFeature;
    this.stompHoldTimer = 0;
    this.stompCelebrationTimer = 0;
    this.camCutAngleSign = -this.camCutAngleSign;
    this.camCutOrbitPhase = 0;
    if (!keepCombo) {
      this.resetAirTricks();
    } else {
      this.spinVel = 0;
      this.flipVel = 0;
      this.trickPitch = 0;
      this.trickRoll = 0;
      this.totalSpinRad = 0;
      this.totalFlipRad = 0;
      this.spinMilestones = 0;
      this.flipMilestones = 0;
      this.activeGrab = 'none';
      this.grabWasHeld = false;
      this.grabHoldTime = 0;
      this.grabBufferTimer = 0;
      this.grabReleaseGrace = 0;
      this.jumpBackflips = 0;
      this.bigAirVoicePlayedThisJump = false;
    }

    // Crisp arcade takeoff snap impulse when pre-carving or steering off a kicker/lip
    const takeoffSteer = Math.abs(initialSteer) > 0.12 ? initialSteer : Math.abs(this.carveAngle) > 0.2 ? -Math.sign(this.carveAngle) * 0.65 : 0;
    if (Math.abs(takeoffSteer) > 0.12) {
      const snapMult = bigFeature ? 0.62 : 0.45;
      this.spinVel = -Math.sign(takeoffSteer) * MAX_SPIN_SPEED * snapMult * Math.min(1, Math.abs(takeoffSteer) + 0.35);
    }

    this.audio.playSfx('jump', boosted ? 0.82 : 0.62, boosted ? 1.1 : 0.96);
    if (boosted && bigFeature) {
      this.bigAirVoicePlayedThisJump = true;
      this.audio.playRiderVoice('big_air');
    }
    this.particles.emitTakeoffBurst(this.pos.x, this.pos.y, this.pos.z, boosted ? 1.35 : 0.95);
    this.particles.emitBurst(this.pos.x, this.pos.y, this.pos.z, boosted ? 16 : 9, 0xffffff, 4.6);
    if (boosted && !keepCombo && this.lastHalfpipeWallSide === 0) {
      this.pendingPoints += 150;
      this.pushComboLabel('BOOST POP');
      this.emitTrickPopup('BIG AIR', 150, 'air', 'BOOST POP');
      try {
        navigator.vibrate?.(16);
      } catch {
        // Ignore
      }
    }
  }

  private pushComboLabel(label: string): void {
    if (this.comboLabels[this.comboLabels.length - 1] !== label) {
      this.comboLabels.push(label);
    }
  }

  private resolveLanding(impactVy = 10): void {
    this.airborne = false;
    this.slowMoActive = false;
    this.vy = 0;
    const hpLand = this.terrain.getHalfpipeInfo(this.pos.x, this.pos.z);

    // Knee-bend landing compression + dynamic heavy-landing camera shake scaled by air time & impact speed
    const airFactor = THREE.MathUtils.clamp((this.airTime - 0.35) / 1.45, 0, 1);
    const speedFactor = THREE.MathUtils.clamp((impactVy - 8.5) / 16.0, 0, 1);
    const heightFactor = THREE.MathUtils.clamp((this.peakAirHeight - 1.2) / 7.5, 0, 1);
    const landingHeaviness = THREE.MathUtils.clamp(speedFactor * 0.5 + airFactor * 0.3 + heightFactor * 0.2, 0, 1);

    this.landingCompress = Math.min(1.0, 0.34 + landingHeaviness * 0.66);
    const shakeAmp = 0.065 + landingHeaviness * 0.34;
    const shakeDur = 0.15 + landingHeaviness * 0.29;
    const dropPunch = 0.04 + landingHeaviness * 0.22;
    this.triggerImpactShake(shakeAmp, shakeDur, dropPunch);

    let wallTransfer = false;
    if (hpLand && this.lastHalfpipeWallSide !== 0 && hpLand.wallSide === -this.lastHalfpipeWallSide) {
      wallTransfer = true;
      this.pendingPoints += 300;
      this.pushComboLabel('WALL TRANSFER');
      this.emitTrickPopup('WALL TRANSFER', 300, 'epic', 'TRANSFER');
    }

    if (hpLand && hpLand.wallSide !== 0) {
      this.vx = -hpLand.wallSide * Math.min(13.5, Math.max(Math.abs(this.vx), 6.2 + impactVy * 0.42));
    }
    this.lastHalfpipeWallSide = 0;

    const yawErrDeg = Math.abs(THREE.MathUtils.radToDeg(landingYawError(this.trickYaw)));
    const pitchErrDeg = Math.abs(THREE.MathUtils.radToDeg(normalizeAngle(this.trickPitch)));
    const impactStrength = Math.max(0.55, Math.min(2.2, impactVy / 11.2 + this.peakAirHeight * 0.1));

    const didTricks = this.pendingPoints > 0 || this.airTime > 0.65;
    const bigAirStomp =
      this.hadBigAirThisJump ||
      this.peakAirHeight >= 3.4 ||
      this.comboLabels.length >= 1 ||
      (didTricks && this.airTime >= 0.72);
    this.stats.maxAirMeters = Math.max(this.stats.maxAirMeters, Math.round(this.peakAirHeight * 10) / 10);

    // Level-scaled progressive landing windows (slightly more forgiving inside halfpipes)
    const perfectYawTol = this.levelConfig.perfectYawTol + (hpLand ? 6 : 0);
    const cleanYawTol = this.levelConfig.cleanYawTol + (hpLand ? 10 : 0);
    const perfectPitchTol = this.levelConfig.perfectPitchTol + (hpLand ? 6 : 0);
    const cleanPitchTol = this.levelConfig.cleanPitchTol + (hpLand ? 8 : 0);

    const isHalfpipeJam = this.mode === 'halfpipe';
    const grabVariety = this.jumpUniqueGrabs.size;
    const spinDeg = this.spinMilestones * 180;
    const airMeters = Math.round(this.peakAirHeight * 10) / 10;
    const airFeet = Math.round(this.peakAirHeight * 3.28084);
    this.halfpipeCurrentAir = 0;

    // Helper to award Halfpipe Jam Judge Score popup & crowd roar
    const emitHalfpipeJudge = (isPerfect: boolean, earnedPts: number) => {
      if (!isHalfpipeJam) return;
      this.halfpipeHits++;
      this.halfpipeBestAir = Math.max(this.halfpipeBestAir, airMeters);

      // Compute 5.5 .. 10.0 judge score from air height, spin, grab variety, wall-to-wall transfer & landing precision
      const rawJudge =
        5.8 +
        Math.min(1.85, airMeters * 0.16) +
        Math.min(1.05, grabVariety * 0.48) +
        Math.min(0.95, (spinDeg / 360) * 0.48) +
        (this.flipMilestones > 0 ? 0.55 : 0) +
        (wallTransfer ? 0.55 : 0) +
        (isPerfect ? 0.55 : 0.15);
      const judgeScore = Math.min(10.0, Math.round(rawJudge * 10) / 10);
      this.halfpipeLastJudge = judgeScore;
      this.halfpipeJudgeSum += judgeScore;

      let label: string;
      let reaction: string;
      if (judgeScore >= 9.9) {
        label = '10.0 PERFECT!';
        reaction = wallTransfer ? 'UNREAL WALL-TO-WALL!' : 'OLYMPIC GOLD AMPLITUDE!';
      } else if (judgeScore >= 9.4) {
        label = `${judgeScore.toFixed(1)} INSANE!`;
        reaction = airMeters >= 8 ? 'SKY-HIGH VERT!' : 'CROWD GOES WILD!';
      } else if (judgeScore >= 8.7) {
        label = `${judgeScore.toFixed(1)} HUGE!`;
        reaction = grabVariety >= 2 ? 'SICK GRAB VARIETY!' : 'TEXTBOOK HALFPIPE!';
      } else if (judgeScore >= 7.8) {
        label = `${judgeScore.toFixed(1)} CLEAN!`;
        reaction = 'SMOOTH TRANSITION!';
      } else {
        label = `${judgeScore.toFixed(1)} SOLID`;
        reaction = 'PUMP HIGHER FOR 9.5+!';
      }

      const ev: JudgeScoreEvent = {
        score: judgeScore,
        label,
        reaction,
        airHeightMeters: airMeters,
        airHeightFeet: airFeet,
        wallTransfer,
        grabVariety,
        spinDeg,
        totalPoints: earnedPts,
      };
      this.events.emit('judgeScore', ev);
      this.audio.playJudgeScoreFanfare(judgeScore);
      const cheerIntensity = Math.min(1.2, 0.52 + (judgeScore - 6.0) * 0.17);
      this.audio.playCrowdCheer(cheerIntensity, judgeScore >= 9.4 ? 1.95 : 1.45);
    };

    const recordCleanLandingDaily = (isPerfect: boolean) => {
      if (this.jumpBackflips > 0) {
        this.recordDailyProgress('backflip', this.jumpBackflips);
      }
      if (spinDeg >= 540) {
        this.recordDailyProgress('big_spin', 1);
      }
      if (isPerfect) {
        this.recordDailyProgress('perfect_landing', 1);
      }
      this.recordDailyProgress('run_score', this.score, true);
    };

    // Progressive rotation tier & combo diversity multipliers + air-time reward
    const spinTierMult =
      spinDeg >= 1080
        ? 2.1
        : spinDeg >= 900
          ? 1.75
          : spinDeg >= 720
            ? 1.45
            : spinDeg >= 540
              ? 1.2
              : 1.0;
    const trickCount = this.comboLabels.length;
    const comboDiversityMult =
      1 +
      Math.min(
        1.15,
        Math.max(0, trickCount - 1) * 0.16 +
          (grabVariety >= 2 ? 0.22 : 0) +
          (this.flipMilestones > 0 ? 0.2 : 0) +
          (this.flipMilestones > 0 && spinDeg >= 360 ? 0.18 : 0)
      );
    const airTimeBonusPts = Math.round(
      Math.pow(Math.max(0, this.airTime), 1.45) * 95 + this.peakAirHeight * 48
    );
    const isHugeCombo = trickCount >= 2 || spinDeg >= 540 || this.flipMilestones >= 1;
    const stompBonusMult = trickCount >= 4 || spinDeg >= 900 ? 2.0 : isHugeCombo ? 1.75 : 1.5;

    if (yawErrDeg <= perfectYawTol && pitchErrDeg <= perfectPitchTol) {
      this.audio.playBoardSlap('stomp', 0.65 + landingHeaviness * 0.85);
      if (bigAirStomp) {
        this.camCutMode = 'stomp_hold';
        this.stompHoldDuration = 0.74;
        this.stompHoldTimer = this.stompHoldDuration;
      }
      if (didTricks || (isHalfpipeJam && airMeters >= 2.2)) {
        const jamAirPts = isHalfpipeJam
          ? Math.round(airMeters * 105) + grabVariety * 240 + (wallTransfer ? 450 : 0)
          : airTimeBonusPts;
        const base = Math.max(180, this.pendingPoints + jamAirPts);
        const earned = Math.round(base * spinTierMult * comboDiversityMult * stompBonusMult * this.streak);
        this.score += earned;
        this.progress.shredPoints += earned;
        this.runShredPointsEarned += earned;
        this.stats.bestCombo = Math.max(this.stats.bestCombo, earned);
        this.stats.tricksStomped++;
        this.stats.perfectLandings++;
        this.streak = Math.min(10, this.streak + 1);
        const chaseBoost = this.mode === 'avalanche' ? 1.2 : 0;
        this.speed = Math.min(this.levelConfig.maxSpeed + 3.4 + chaseBoost, this.speed + 3.4 + chaseBoost);
        this.stompCelebrationTimer = 0.72;
        const trickLabel =
          this.comboLabels.slice(-3).join(' + ') ||
          (wallTransfer ? 'WALL TRANSFER' : isHalfpipeJam ? 'HALFPIPE VERT AIR' : 'PERFECT BIG AIR');
        if (earned >= 280 || airMeters >= 2.5 || isHalfpipeJam) {
          this.highlights.markHighlightMoment(trickLabel, earned, airMeters, this.airTime);
        }
        this.audio.playSfx('land_perfect', 0.8);
        if (bigAirStomp || earned >= 400) {
          this.audio.playRiderVoice('stomp');
        }
        recordCleanLandingDaily(true);
        this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, impactStrength * 1.15, 0xffd24d);
        if (isHalfpipeJam) {
          emitHalfpipeJudge(true, earned);
        } else {
          const stompTitle = wallTransfer
            ? 'WALL TRANSFER!'
            : isHugeCombo
              ? `STOMP BONUS ×${stompBonusMult.toFixed(2).replace(/\.00$/, '.0')}!`
              : 'PERFECT!';
          this.events.emit('callout', {
            title: stompTitle,
            subtitle: `+${ytPlayables.formatNumber(earned)}`,
            tone: 'perfect',
          });
        }
        try {
          navigator.vibrate?.([15, 25, 20]);
        } catch {
          // Ignore
        }
      } else {
        this.speed = Math.min(this.levelConfig.maxSpeed + 1.5, this.speed + 1.2);
        this.audio.playSfx('land_clean', 0.5);
        this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, impactStrength * 0.75);
      }
      this.resetAirTricks();
    } else if (yawErrDeg <= cleanYawTol && pitchErrDeg <= cleanPitchTol) {
      this.audio.playBoardSlap('stomp', 0.55 + landingHeaviness * 0.75);
      if (bigAirStomp) {
        this.camCutMode = 'stomp_hold';
        this.stompHoldDuration = 0.5;
        this.stompHoldTimer = this.stompHoldDuration;
      }
      if (didTricks || (isHalfpipeJam && airMeters >= 2.2)) {
        const jamAirPts = isHalfpipeJam
          ? Math.round(airMeters * 85) + grabVariety * 190 + (wallTransfer ? 350 : 0)
          : Math.round(airTimeBonusPts * 0.75);
        const base = Math.max(140, this.pendingPoints + jamAirPts);
        const earned = Math.round(base * spinTierMult * comboDiversityMult * this.streak);
        this.score += earned;
        this.progress.shredPoints += earned;
        this.runShredPointsEarned += earned;
        this.stats.bestCombo = Math.max(this.stats.bestCombo, earned);
        this.stats.tricksStomped++;
        this.streak = Math.min(10, this.streak + 1);
        const chaseCleanBoost = this.mode === 'avalanche' ? 0.8 : 0;
        this.speed = Math.min(this.levelConfig.maxSpeed + 2.0 + chaseCleanBoost, this.speed + 1.8 + chaseCleanBoost);
        this.stompCelebrationTimer = 0.48;
        const trickLabel =
          this.comboLabels.slice(-3).join(' + ') ||
          (wallTransfer ? 'WALL TRANSFER' : isHalfpipeJam ? 'HALFPIPE VERT AIR' : 'CLEAN STOMP');
        if (earned >= 280 || airMeters >= 2.5 || isHalfpipeJam) {
          this.highlights.markHighlightMoment(trickLabel, earned, airMeters, this.airTime);
        }
        this.audio.playSfx('land_clean', 0.78);
        if (bigAirStomp && earned >= 500) {
          this.audio.playRiderVoice('stomp');
        }
        recordCleanLandingDaily(false);
        this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, impactStrength, 0x9ef7ff);
        if (isHalfpipeJam) {
          emitHalfpipeJudge(false, earned);
        } else {
          const word = wallTransfer ? 'WALL TRANSFER!' : this.streak >= 3 ? 'STOMPED!' : 'CLEAN!';
          this.events.emit('callout', {
            title: word,
            subtitle: `+${ytPlayables.formatNumber(earned)}`,
            tone: 'clean',
          });
        }
        try {
          navigator.vibrate?.(15);
        } catch {
          // Ignore
        }
      } else {
        this.audio.playSfx('land_clean', 0.45);
        this.particles.emitLandingImpact(this.pos.x, this.pos.y, this.pos.z, impactStrength * 0.7);
      }
      this.resetAirTricks();
    } else {
      this.triggerWipeout('WIPEOUT!');
    }
    this.hadBigAirThisJump = false;
  }

  private updateRiderVisuals(dt: number): void {
    this.riderRoot.position.copy(this.pos);
    const damp = (rate: number) => 1 - Math.exp(-rate * dt);

    if (this.grinding) {
      // Apply board pitch for Tailpress (nose lifted up) and 90-deg yaw for Boardslide
      this.riderRoot.rotation.set(this.grindSlopePitch, 0, this.grindBalance);
      this.riderSpinGroup.rotation.set(this.grindBoardPitch, this.grindBoardYaw, 0);
      this.grabBlend = THREE.MathUtils.lerp(this.grabBlend, 0, damp(20));
    } else if (!this.airborne && this.wipeoutTimer <= 0) {
      const n = this.terrain.getNormal(this.pos.x, this.pos.z, this.tmpNormal);
      const targetRoll = THREE.MathUtils.clamp(Math.atan2(-n.x, Math.max(0.25, n.y)), -1.08, 1.08);
      const targetPitch = THREE.MathUtils.clamp(-Math.atan2(Math.max(0, -n.z), Math.max(0.25, n.y)), -0.55, 0.25);
      const normalSmooth = damp(14);
      this.boardNormalRoll = THREE.MathUtils.lerp(this.boardNormalRoll, targetRoll, normalSmooth);
      this.boardNormalPitch = THREE.MathUtils.lerp(this.boardNormalPitch, targetPitch, normalSmooth);

      // Subtle board-flex nose dip on heavy landing compression + dynamic carve edging
      const flexPitch = this.landingCompress * 0.12;
      this.riderRoot.rotation.set(
        this.boardNormalPitch - flexPitch,
        0,
        this.boardNormalRoll + this.carveAngle * 0.82
      );
      this.riderSpinGroup.rotation.set(0, 0, 0);
      this.grabBlend = THREE.MathUtils.lerp(this.grabBlend, 0, damp(22));
    } else if (this.wipeoutTimer > 0) {
      this.riderRoot.rotation.set(-0.2, 0, 0);
      this.riderSpinGroup.rotation.set(this.trickRoll, this.trickYaw, this.trickRoll * 0.75);
      this.grabBlend = 0;
    } else {
      const grabbing = this.activeGrab !== 'none';
      const blendRate = grabbing ? 22 : 24;
      this.grabBlend = THREE.MathUtils.lerp(this.grabBlend, grabbing ? 1 : 0, damp(blendRate));
      // Distinct board tweak/roll per grab variation + dynamic off-axis Cork/Rodeo/Misty barrel-roll tilt
      const targetBoardTweak =
        this.activeGrab === 'japan_air'
          ? 0.84
          : this.activeGrab === 'method'
            ? -0.72
            : this.activeGrab === 'stalefish'
              ? 0.58
              : this.activeGrab === 'melon'
                ? -0.52
                : this.activeGrab === 'indy'
                  ? 0.44
                  : this.activeGrab === 'nosegrab'
                    ? 0.3
                    : this.activeGrab === 'tailgrab'
                      ? -0.34
                      : 0;
      const grabTweak = this.grabBlend * targetBoardTweak + this.offAxisRoll;
      this.trickRoll = THREE.MathUtils.lerp(this.trickRoll, grabTweak, damp(18));
      this.riderRoot.rotation.set(0, 0, 0);
      this.riderSpinGroup.rotation.set(this.trickPitch, this.trickYaw, this.trickRoll);
    }

    // Articulated rider animations: crouch, carve lean & lateral hip weight-shift, speed tuck, spin/flip tuck, distinct pro grabs, stomp poise
    if (this.torsoPivot && this.frontArmPivot && this.backArmPivot && this.riderBody) {
      const grabbing = this.airborne && this.activeGrab !== 'none';
      const flipping = this.airborne && this.activeFlipStyle !== 'none';
      const ramp = !this.airborne ? this.terrain.getRampAt(this.pos.x, this.pos.z) : null;
      const preJumpCrouch = Boolean(ramp && this.pos.z <= ramp.zLip + 8.5) || this.popBoostTimer > 0;
      const spinTuck = this.airborne ? Math.min(1, (Math.abs(this.spinVel) + Math.abs(this.flipVel)) / 5.5) : 0;
      const speedTuck =
        !this.airborne && !this.grinding
          ? THREE.MathUtils.clamp((this.speed - 24) / 18, 0, 1) * (this.nitroTimer > 0 ? 1.25 : 0.85)
          : 0;
      const celebrating = !this.airborne && !this.grinding && this.wipeoutTimer <= 0 && this.stompCelebrationTimer > 0;
      const snowBob =
        !this.airborne && !this.grinding && this.wipeoutTimer <= 0
          ? Math.sin(this.elapsed * (11.5 + speedTuck * 5.5)) * 0.018 * (0.4 + speedTuck * 0.6)
          : 0;
      const animRate = grabbing ? 22 : 16;
      const alpha = damp(animRate);

      // Vertical hip drop coupled to leg squash so torso always stays firmly seated on hips
      const grabBodyY =
        this.activeGrab === 'japan_air'
          ? -0.25
          : this.activeGrab === 'stalefish'
            ? -0.22
            : this.activeGrab === 'method'
              ? -0.15
              : this.activeGrab === 'melon'
                ? -0.21
                : this.activeGrab === 'indy'
                  ? -0.2
                  : -0.18;
      const grindBodyY =
        this.grindVariation === 'tailpress'
          ? -0.14
          : this.grindVariation === 'boardslide'
            ? -0.11
            : -0.07;
      const targetBodyY = grabbing
        ? grabBodyY
        : flipping
          ? -0.18
          : this.landingCompress > 0.05
            ? 0.03 - this.landingCompress * 0.22
            : preJumpCrouch
              ? -0.14
              : this.grinding
                ? grindBodyY
                : 0.035 - Math.abs(this.carveAngle) * 0.1 - speedTuck * 0.07 - spinTuck * 0.08 + snowBob;
      this.riderBody.position.y = THREE.MathUtils.lerp(this.riderBody.position.y, targetBodyY, alpha);

      // Expressive lateral hip shift & forward/back weight shift for Method, Japan Air, Nosegrab & Tailgrab
      const targetBodyX =
        !this.airborne && !this.grinding && this.wipeoutTimer <= 0
          ? -this.carveAngle * 0.16
          : grabbing && this.activeGrab === 'method'
            ? 0.14
            : grabbing && this.activeGrab === 'japan_air'
              ? -0.13
              : grabbing && this.activeGrab === 'stalefish'
                ? 0.09
                : 0;
      const targetBodyZ =
        grabbing && this.activeGrab === 'nosegrab'
          ? -0.13
          : grabbing && this.activeGrab === 'tailgrab'
            ? 0.13
            : 0;
      this.riderBody.position.x = THREE.MathUtils.lerp(this.riderBody.position.x, targetBodyX, damp(14));
      this.riderBody.position.z = THREE.MathUtils.lerp(this.riderBody.position.z, targetBodyZ, damp(14));

      // Knee-flex compression on RiderLegs matched to hip drop
      if (this.riderLegs) {
        const grabLegSquash =
          this.activeGrab === 'japan_air'
            ? 0.72
            : this.activeGrab === 'stalefish'
              ? 0.76
              : this.activeGrab === 'method'
                ? 0.83
                : this.activeGrab === 'melon'
                  ? 0.78
                  : this.activeGrab === 'indy'
                    ? 0.79
                    : 0.81;
        const grindLegSquash =
          this.grindVariation === 'tailpress'
            ? 0.84
            : this.grindVariation === 'boardslide'
              ? 0.88
              : 0.92;
        const legSquash = grabbing
          ? grabLegSquash
          : flipping
            ? 0.75
            : this.landingCompress > 0.05
              ? 1 - this.landingCompress * 0.27
              : preJumpCrouch
                ? 0.82
                : this.grinding
                  ? grindLegSquash
                  : 1 - Math.abs(this.carveAngle) * 0.12 - speedTuck * 0.08;
        this.riderLegs.scale.y = THREE.MathUtils.lerp(this.riderLegs.scale.y, legSquash, alpha);
      }

      // Torso forward/backward pitch (distinct per pro grab & flip axis)
      const grabTorsoPitch =
        this.activeGrab === 'japan_air'
          ? 0.46
          : this.activeGrab === 'stalefish'
            ? 0.78
            : this.activeGrab === 'method'
              ? 0.34
              : this.activeGrab === 'melon'
                ? 0.82
                : this.activeGrab === 'nosegrab'
                  ? 0.88
                  : this.activeGrab === 'tailgrab'
                    ? 0.56
                    : this.activeGrab === 'indy'
                      ? 0.74
                      : 0.68;
      const flipTorsoPitch =
        this.activeFlipStyle === 'frontflip' || this.activeFlipStyle === 'misty'
          ? 0.88
          : this.activeFlipStyle === 'backflip' || this.activeFlipStyle === 'rodeo'
            ? -0.14
            : 0.45;
      const grindTorsoPitch =
        this.grindVariation === 'tailpress'
          ? -0.34 // Leaning back over the tail!
          : this.grindVariation === 'boardslide'
            ? 0.36
            : 0.22;
      const targetTorsoPitch = grabbing
        ? grabTorsoPitch
        : flipping
          ? flipTorsoPitch
          : this.landingCompress > 0.05
            ? 0.16 + this.landingCompress * 0.48
            : preJumpCrouch
              ? 0.44
              : this.grinding
                ? grindTorsoPitch
                : this.airborne
                  ? 0.22 + spinTuck * 0.38
                  : celebrating
                    ? 0.08
                    : 0.15 + Math.abs(this.carveAngle) * 0.26 + speedTuck * 0.24;
      this.torsoPivot.rotation.z = THREE.MathUtils.lerp(this.torsoPivot.rotation.z, -targetTorsoPitch, alpha);

      // Dynamic torso twist for signature grabs, off-axis flips, Boardslide counter-rotation, & expressive carving
      let targetTorsoTwist = 0;
      if (grabbing) {
        if (this.activeGrab === 'japan_air') targetTorsoTwist = 0.7;
        else if (this.activeGrab === 'stalefish') targetTorsoTwist = -0.56;
        else if (this.activeGrab === 'method') targetTorsoTwist = 0.62;
        else if (this.activeGrab === 'melon') targetTorsoTwist = 0.38;
        else if (this.activeGrab === 'indy') targetTorsoTwist = -0.3;
        else if (this.activeGrab === 'nosegrab') targetTorsoTwist = 0.54;
        else if (this.activeGrab === 'tailgrab') targetTorsoTwist = -0.54;
      } else if (flipping && (this.activeFlipStyle === 'cork' || this.activeFlipStyle === 'rodeo' || this.activeFlipStyle === 'misty')) {
        targetTorsoTwist = Math.sign(this.offAxisRoll || 1) * 0.52;
      } else if (this.grinding) {
        if (this.grindVariation === 'boardslide') {
          targetTorsoTwist = -Math.sign(this.grindBoardYaw || 1) * 0.68;
        } else if (this.grindVariation === 'tailpress') {
          targetTorsoTwist = -0.22;
        }
      } else if (!this.airborne) {
        targetTorsoTwist = this.carveAngle * 0.58;
      }
      this.torsoPivot.rotation.y = THREE.MathUtils.lerp(this.torsoPivot.rotation.y, targetTorsoTwist, damp(15));

      // Distinct arm pose animations (both pitch X and flare Z)
      let frontArmRotX = 0;
      let backArmRotX = 0;
      let frontArmRotZ = 0;
      let backArmRotZ = 0;
      if (this.heliRescuing) {
        // Arms raised holding onto the helicopter rescue harness!
        frontArmRotX = -1.65;
        backArmRotX = -1.65;
        frontArmRotZ = -0.28;
        backArmRotZ = 0.28;
      } else if (this.wipeoutTimer > 0) {
        frontArmRotX = Math.sin(this.elapsed * 22) * 1.25;
        backArmRotX = -Math.cos(this.elapsed * 22) * 1.25;
        frontArmRotZ = -0.45;
        backArmRotZ = 0.45;
      } else if (grabbing) {
        if (this.activeGrab === 'japan_air') {
          // Front hand reaches down-behind front knee; back arm rockets skyward for iconic Japan Air silhouette!
          frontArmRotX = -1.56;
          frontArmRotZ = 0.24;
          backArmRotX = -1.48;
          backArmRotZ = 0.92;
        } else if (this.activeGrab === 'stalefish') {
          // Back hand reaches behind back leg to heel edge; front arm flares wide for style
          frontArmRotX = -0.96;
          frontArmRotZ = -0.78;
          backArmRotX = 1.48;
          backArmRotZ = -0.34;
        } else if (this.activeGrab === 'method') {
          frontArmRotX = -1.2;
          frontArmRotZ = -0.26;
          backArmRotX = -1.42;
          backArmRotZ = 0.88;
        } else if (this.activeGrab === 'melon') {
          frontArmRotX = -1.32;
          frontArmRotZ = -0.34;
          backArmRotX = 0.98;
          backArmRotZ = 0.52;
        } else if (this.activeGrab === 'indy') {
          frontArmRotX = -0.82;
          frontArmRotZ = -0.42;
          backArmRotX = 1.26;
          backArmRotZ = 0.26;
        } else if (this.activeGrab === 'nosegrab') {
          frontArmRotX = -1.58;
          frontArmRotZ = -0.14;
          backArmRotX = 0.86;
          backArmRotZ = 0.64;
        } else {
          // Tailgrab
          frontArmRotX = -1.06;
          frontArmRotZ = -0.68;
          backArmRotX = 1.58;
          backArmRotZ = 0.14;
        }
      } else if (this.grinding) {
        if (this.grindVariation === 'tailpress') {
          // Front arm raised high for stylish tailpress balance, back arm low over tail
          frontArmRotX = -1.35 + this.grindBalance * 0.4;
          backArmRotX = 0.48 + this.grindBalance * 0.4;
          frontArmRotZ = -0.52;
          backArmRotZ = 0.28;
        } else if (this.grindVariation === 'boardslide') {
          // Wide perpendicular counter-balance arms
          frontArmRotX = -0.95 + this.grindBalance * 0.85;
          backArmRotX = 0.95 + this.grindBalance * 0.85;
          frontArmRotZ = -0.58;
          backArmRotZ = 0.58;
        } else {
          // 50-50 athletic balanced stance
          frontArmRotX = -0.62 + this.grindBalance * 0.65;
          backArmRotX = 0.62 + this.grindBalance * 0.65;
          frontArmRotZ = -0.3;
          backArmRotZ = 0.3;
        }
      } else if (flipping) {
        if (this.activeFlipStyle === 'cork' || this.activeFlipStyle === 'rodeo' || this.activeFlipStyle === 'misty') {
          // Corkscrew lead-arm wrap for dramatic off-axis silhouettes
          frontArmRotX = -1.18;
          backArmRotX = 0.84;
          frontArmRotZ = -0.62;
          backArmRotZ = 0.18;
        } else if (this.activeFlipStyle === 'backflip') {
          // Wide layout backflip spread
          frontArmRotX = -0.88;
          backArmRotX = -0.78;
          frontArmRotZ = -0.54;
          backArmRotZ = 0.54;
        } else {
          // Tight cannonball frontflip tuck
          frontArmRotX = -0.24;
          backArmRotX = 0.24;
          frontArmRotZ = -0.08;
          backArmRotZ = 0.08;
        }
      } else if (this.airborne) {
        // Pull arms in tighter during fast spins, flare out gracefully when floating
        frontArmRotX = -0.46 + spinTuck * 0.38;
        backArmRotX = 0.46 - spinTuck * 0.38;
        frontArmRotZ = -0.22 * (1 - spinTuck);
        backArmRotZ = 0.22 * (1 - spinTuck);
      } else if (celebrating) {
        // Brief stylish stomp celebration arm lift!
        frontArmRotX = -0.95;
        backArmRotX = -0.82;
        frontArmRotZ = -0.42;
        backArmRotZ = 0.42;
      } else {
        // Dynamic carve balance arms & aerodynamic speed tuck
        frontArmRotX = -0.18 + this.carveAngle * 0.68 + speedTuck * 0.18;
        backArmRotX = 0.18 + this.carveAngle * 0.68 - speedTuck * 0.18;
        frontArmRotZ = -0.14 - Math.abs(this.carveAngle) * 0.32;
        backArmRotZ = 0.14 + Math.abs(this.carveAngle) * 0.32;
      }
      this.frontArmPivot.rotation.x = THREE.MathUtils.lerp(this.frontArmPivot.rotation.x, frontArmRotX, alpha);
      this.backArmPivot.rotation.x = THREE.MathUtils.lerp(this.backArmPivot.rotation.x, backArmRotX, alpha);
      this.frontArmPivot.rotation.z = THREE.MathUtils.lerp(this.frontArmPivot.rotation.z, frontArmRotZ, alpha);
      this.backArmPivot.rotation.z = THREE.MathUtils.lerp(this.backArmPivot.rotation.z, backArmRotZ, alpha);

      // Articulated elbow flexion for natural human snowboarding poses
      if (this.frontElbowPivot && this.backElbowPivot) {
        let frontElbowBend = 0.24;
        let backElbowBend = 0.24;
        if (this.heliRescuing) {
          frontElbowBend = 0.35;
          backElbowBend = 0.35;
        } else if (this.wipeoutTimer > 0) {
          frontElbowBend = 0.55 + Math.sin(this.elapsed * 20) * 0.35;
          backElbowBend = 0.55 + Math.cos(this.elapsed * 20) * 0.35;
        } else if (grabbing) {
          if (this.activeGrab === 'japan_air') {
            frontElbowBend = 0.94;
            backElbowBend = 0.14;
          } else if (this.activeGrab === 'stalefish') {
            frontElbowBend = 0.2;
            backElbowBend = 0.9;
          } else if (this.activeGrab === 'method') {
            frontElbowBend = 0.68;
            backElbowBend = 0.16;
          } else if (this.activeGrab === 'melon') {
            frontElbowBend = 0.76;
            backElbowBend = 0.24;
          } else if (this.activeGrab === 'indy') {
            frontElbowBend = 0.28;
            backElbowBend = 0.82;
          } else if (this.activeGrab === 'nosegrab') {
            frontElbowBend = 0.38;
            backElbowBend = 0.24;
          } else {
            frontElbowBend = 0.24;
            backElbowBend = 0.38;
          }
        } else if (this.grinding) {
          frontElbowBend = this.grindVariation === 'boardslide' ? 0.32 : 0.42;
          backElbowBend = this.grindVariation === 'tailpress' ? 0.52 : 0.36;
        } else if (flipping) {
          frontElbowBend = this.activeFlipStyle === 'frontflip' ? 1.05 : 0.52;
          backElbowBend = this.activeFlipStyle === 'frontflip' ? 1.05 : 0.52;
        } else if (this.airborne) {
          frontElbowBend = 0.38 + spinTuck * 0.48;
          backElbowBend = 0.38 + spinTuck * 0.48;
        } else if (celebrating) {
          frontElbowBend = 0.42;
          backElbowBend = 0.42;
        } else {
          frontElbowBend = 0.22 + Math.abs(this.carveAngle) * 0.38 + speedTuck * 0.25;
          backElbowBend = 0.22 + Math.abs(this.carveAngle) * 0.38 + speedTuck * 0.25;
        }
        this.frontElbowPivot.rotation.z = THREE.MathUtils.lerp(
          this.frontElbowPivot.rotation.z,
          -frontElbowBend,
          alpha
        );
        this.backElbowPivot.rotation.z = THREE.MathUtils.lerp(
          this.backElbowPivot.rotation.z,
          -backElbowBend,
          alpha
        );
      }

      // Subtle head look into carves or stylishly spotting the landing during signature grabs
      if (this.riderHelmet) {
        const headTurn = grabbing
          ? this.activeGrab === 'japan_air'
            ? -0.52
            : this.activeGrab === 'method'
              ? -0.44
              : this.activeGrab === 'stalefish'
                ? 0.42
                : this.activeGrab === 'melon'
                  ? -0.26
                  : 0.16
          : this.grinding && this.grindVariation === 'boardslide'
            ? -Math.sign(this.grindBoardYaw || 1) * 0.48
            : !this.airborne
              ? -this.carveAngle * 0.52
              : 0;
        this.riderHelmet.rotation.y = THREE.MathUtils.lerp(this.riderHelmet.rotation.y, headTurn, damp(11));
      }
    }

    // Grounded contact-shadow blob-AO decal directly beneath the snowboarder
    const shadowGroundY = this.terrain.getHeight(this.pos.x, this.pos.z);
    const heightAboveSnow = Math.max(0, this.pos.y - shadowGroundY);
    const nShadow = this.terrain.getNormal(this.pos.x, this.pos.z, this.tmpNormal);
    this.contactShadowMesh.position.set(this.pos.x, shadowGroundY + 0.04, this.pos.z);
    this.contactShadowMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nShadow);
    const shadowScale = 1 + Math.min(1.4, heightAboveSnow * 0.14);
    this.contactShadowMesh.scale.set(shadowScale, 1, shadowScale);
    const fade = Math.max(0.06, 1 - heightAboveSnow / 11.5);
    this.contactShadowMat.uniforms.uOpacity.value = (this.isNightRun ? 0.32 : 0.46) * fade;
  }

  private updateCamera(dt: number): void {
    const isPortrait = window.innerHeight > window.innerWidth;
    const groundDistZ = isPortrait ? 3.55 : 3.9;
    const groundDistY = isPortrait ? 2.15 : 2.1;
    const airDistZ = isPortrait ? 5.35 : 5.6;
    const airDistY = isPortrait ? 2.55 : 2.45;

    // Dynamic Cinematic Camera Cut state machine:
    // - 'air_trick': zooms in & orbits dynamically to frame massive kicker air, spins & grab poses
    // - 'stomp_hold': punches into a tight low-angle close-up tracking shot on clean stomps, then eases back to chase
    let targetCutBlend = 0;
    if (this.screen === 'playing' && !this.heliRescuing && this.wipeoutTimer <= 0) {
      if (this.airborne) {
        const groundY = this.terrain.getHeight(this.pos.x, this.pos.z);
        const heightAbove = Math.max(0, this.pos.y - groundY);
        const complexCombo =
          this.comboLabels.length >= 2 ||
          this.spinMilestones >= 1 ||
          this.flipMilestones >= 1 ||
          this.grabChainCount >= 2;
        const doingBigTrick =
          this.slowMoIntensity > 0.1 ||
          (this.launchedFromBigFeature && heightAbove >= 2.75) ||
          (complexCombo && heightAbove >= 2.25) ||
          (heightAbove >= 3.2 && (this.activeGrab !== 'none' || Math.abs(this.spinVel) > 1.4));
        const finalDescent = this.vy < -4.6 && heightAbove < 2.8;

        if (doingBigTrick) {
          this.camCutMode = 'air_trick';
          this.camCutOrbitPhase += dt * (1.45 + Math.min(1.6, Math.abs(this.spinVel) * 0.24));
          targetCutBlend = finalDescent ? 0.38 : 1.0;
        } else if (this.camCutMode === 'air_trick' && heightAbove > 1.3) {
          targetCutBlend = finalDescent ? 0.28 : 0.68;
        } else {
          this.camCutMode = 'chase';
          targetCutBlend = 0;
        }
      } else if (this.stompHoldTimer > 0) {
        this.camCutMode = 'stomp_hold';
        this.stompHoldTimer = Math.max(0, this.stompHoldTimer - dt);
        const remainNorm = this.stompHoldDuration > 0 ? this.stompHoldTimer / this.stompHoldDuration : 0;
        // Punch in tightly for the first ~52% of stompHoldDuration, then ease smoothly back to chase camera
        targetCutBlend = remainNorm > 0.48 ? 1.0 : (remainNorm / 0.48) * 1.0;
        if (this.stompHoldTimer <= 0) {
          this.camCutMode = 'chase';
        }
      } else {
        this.camCutMode = 'chase';
        targetCutBlend = 0;
      }
    } else {
      this.camCutMode = 'chase';
      this.stompHoldTimer = 0;
      targetCutBlend = 0;
    }

    const blendSpeed = targetCutBlend > this.camCutBlend ? 8.6 : 4.6;
    this.camCutBlend =
      dt >= 1 ? targetCutBlend : THREE.MathUtils.lerp(this.camCutBlend, targetCutBlend, Math.min(1, dt * blendSpeed));
    if (this.camCutBlend < 0.005) this.camCutBlend = 0;
    const cutEase = this.camCutBlend * this.camCutBlend * (3 - 2 * this.camCutBlend);

    // 1. Standard chase camera framing
    const slowZoomZ = -0.65 * this.slowMoIntensity;
    const slowSideX = 0.55 * this.slowMoIntensity;
    const pipeBackZ = this.inHalfpipe && !this.airborne ? 0.65 : 0;
    const pipeLiftY = this.inHalfpipe && !this.airborne ? 0.35 : 0;
    const rescuePullZ = this.heliRescuing ? 3.2 : 0;
    const rescuePullY = this.heliRescuing ? 1.8 : 0;

    const chaseZ =
      this.pos.z +
      (this.airborne ? airDistZ + slowZoomZ : this.grinding ? groundDistZ + 0.45 : groundDistZ + pipeBackZ) +
      rescuePullZ;
    const chaseY =
      this.pos.y +
      (this.airborne ? airDistY - 0.15 * this.slowMoIntensity : this.grinding ? groundDistY + 0.12 : groundDistY + pipeLiftY) +
      rescuePullY;
    const chaseX = this.pos.x + (this.grinding ? 0 : this.carveAngle * 0.45) + slowSideX;

    // 2. Dynamic cinematic camera framing (Air Trick zoom/orbit vs. Stomp Hold tight impact punch-in)
    let cineX = chaseX;
    let cineY = chaseY;
    let cineZ = chaseZ;
    let cineLookX = this.pos.x;
    let cineLookY = this.pos.y + 0.6;
    let cineLookZ = this.pos.z - 6.0;
    let cineFovDelta = 0;

    if (cutEase > 0.001) {
      if (this.camCutMode === 'stomp_hold' || !this.airborne) {
        // Punch-in low-angle close-up tracking shot on clean stomp while keeping the slope ahead readable
        cineX = this.pos.x + this.camCutAngleSign * (isPortrait ? 0.68 : 0.92) + this.carveAngle * 0.28;
        cineY = this.pos.y + (isPortrait ? 1.14 : 1.06);
        cineZ = this.pos.z + (isPortrait ? 2.25 : 2.45);
        cineLookX = this.pos.x;
        cineLookY = this.pos.y + 0.32;
        cineLookZ = this.pos.z - 6.2;
        cineFovDelta = -7.8;
      } else {
        // Dramatic close-up low-angle orbital hero tracking cut framing spins & grabs against the sky
        const spinBias = THREE.MathUtils.clamp(this.spinVel * 0.045, -0.22, 0.22);
        const orbitAngle = this.camCutAngleSign * (0.64 + Math.sin(this.camCutOrbitPhase) * 0.34) + spinBias;
        const grabZoom = this.activeGrab !== 'none' ? 0.38 : 0;
        const heroDist = (isPortrait ? 3.85 : 3.55) - grabZoom - this.slowMoIntensity * 0.25;
        cineX = this.pos.x + Math.sin(orbitAngle) * heroDist;
        cineZ = this.pos.z + Math.cos(orbitAngle) * heroDist;
        cineY = this.pos.y + (isPortrait ? 0.56 : 0.44) - this.slowMoIntensity * 0.14;
        cineLookX = this.pos.x;
        cineLookY = this.pos.y + 0.84;
        cineLookZ = this.pos.z - 0.18;
        cineFovDelta = -11.0 - (this.activeGrab !== 'none' ? 2.0 : 0);
      }
    }

    const targetX = THREE.MathUtils.lerp(chaseX, cineX, cutEase);
    const targetY = THREE.MathUtils.lerp(chaseY, cineY, cutEase);
    const targetZ = THREE.MathUtils.lerp(chaseZ, cineZ, cutEase);

    const smooth = dt >= 1 ? 1 : Math.min(1, dt * (cutEase > 0.2 ? 9.5 : this.airborne ? 6.5 : 10.5));
    this.camPos.x = THREE.MathUtils.lerp(this.camPos.x, targetX, smooth);
    this.camPos.y = THREE.MathUtils.lerp(this.camPos.y, targetY, smooth);
    this.camPos.z = THREE.MathUtils.lerp(this.camPos.z, targetZ, smooth);

    // 1. Crisp, smoothly decaying heavy-landing / impact camera shake
    let sx = 0;
    let sy = 0;
    let shakeRoll = 0;
    let impactMag = 0;
    if (this.impactShakeDuration > 0 && this.impactShakeElapsed < this.impactShakeDuration) {
      const progress = this.impactShakeElapsed / this.impactShakeDuration;
      const env = Math.pow(1 - progress, 2.15);
      impactMag = this.impactShakeAmp * env;
      const t = this.elapsed;
      sx += (Math.sin(t * 58.0) * 0.6 + Math.cos(t * 91.5) * 0.4) * impactMag;
      sy += (Math.cos(t * 51.2) * 0.65 + Math.sin(t * 83.7) * 0.35) * impactMag;
      shakeRoll += Math.sin(t * 44.0) * impactMag * 0.085;
    }
    // Downward compression punch on heavy landing stomp
    sy -= this.impactDropOffset * 0.65;

    // 2. Continuous seismic rumble when the chasing avalanche gets dangerously close
    let avalancheMag = 0;
    if (this.screen === 'playing' && this.avalancheDanger > 0.22) {
      const avNorm = THREE.MathUtils.clamp((this.avalancheDanger - 0.22) / 0.78, 0, 1);
      const avCurve = Math.pow(avNorm, 1.5);
      avalancheMag = avCurve * 0.19;
      const t = this.elapsed;
      sx += (Math.sin(t * 29.3) * 0.62 + Math.sin(t * 47.7) * 0.38) * avalancheMag;
      sy += (Math.cos(t * 24.1) * 0.65 + Math.sin(t * 41.3) * 0.35) * avalancheMag * 0.85;
      shakeRoll += Math.sin(t * 19.7) * avCurve * 0.018;
    }

    this.currentCameraShake = Math.min(1, impactMag + avalancheMag);

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);

    const chaseLookX = this.pos.x + sx * 0.25;
    const chaseLookY =
      this.pos.y +
      (this.heliRescuing ? 1.8 : this.airborne ? 0.35 + 0.25 * this.slowMoIntensity : -1.15) -
      this.impactDropOffset * 0.35;
    const chaseLookZ = this.pos.z - (this.airborne ? 8.5 : 12.5);

    const lookX = THREE.MathUtils.lerp(chaseLookX, cineLookX + sx * 0.2, cutEase);
    const lookY = THREE.MathUtils.lerp(chaseLookY, cineLookY - this.impactDropOffset * 0.25, cutEase);
    const lookZ = THREE.MathUtils.lerp(chaseLookZ, cineLookZ, cutEase);

    const lookSmooth = dt >= 1 ? 1 : Math.min(1, dt * (cutEase > 0.15 ? 24.0 : 11.5));
    this.camLook.lerp(new THREE.Vector3(lookX, lookY, lookZ), lookSmooth);
    this.camera.lookAt(this.camLook);

    // Subtle cinematic dutch-tilt roll during massive air cuts
    const cineDutch = this.camCutMode === 'air_trick' ? -this.camCutAngleSign * 0.045 * cutEase : 0;
    if (Math.abs(shakeRoll + cineDutch) > 0.0001) {
      this.camera.rotation.z += shakeRoll + cineDutch;
    }

    // Dynamic FOV driven by velocity, Nitro Boost, Big Air height, rail grind, slow-mo & cinematic cuts
    const baseFov = isPortrait ? 72 : 62;
    const speedFovBoost = Math.max(0, (this.speed - 24) * 0.38);
    const nitroFovBoost = this.nitroTimer > 0 ? 7.5 : 0;
    const airFovBoost = this.airborne
      ? Math.min(11, this.peakAirHeight * 1.45) - this.slowMoIntensity * 4.5
      : this.grinding
        ? 4.5
        : this.inHalfpipe
          ? 4.0
          : 0;
    const targetFov = baseFov + speedFovBoost + nitroFovBoost + airFovBoost + cineFovDelta * cutEase;
    const nextFov = THREE.MathUtils.lerp(
      this.camera.fov,
      Math.max(46, Math.min(88, targetFov)),
      dt >= 1 ? 1 : dt * 7.2
    );
    if (Math.abs(nextFov - this.camera.fov) > 0.05) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateEnvironmentFollow(): void {
    this.skyDome.position.copy(this.pos);
    this.starField.position.copy(this.pos);
    this.distantPeaks.position.set(this.pos.x, this.pos.y - 18, this.pos.z);

    const sunDir = this.skyUniforms.uSunDir.value;
    const isSunset = this.weather === 'golden_hour';
    this.sunLight.position.set(
      this.pos.x + sunDir.x * (isSunset ? 58 : 46),
      this.pos.y + (isSunset ? Math.max(12, sunDir.y * 42) : Math.max(24, sunDir.y * 56)),
      this.pos.z + sunDir.z * (isSunset ? 58 : 46) + 18
    );
    this.sunLight.target.position.copy(this.pos);
    this.sunLight.target.updateMatrixWorld();

    // Opposite-side rim light follows rider for crisp edge highlights
    this.rimLight.position.set(
      this.pos.x - sunDir.x * 26,
      this.pos.y + 14,
      this.pos.z - sunDir.z * 26 - 14
    );
    this.rimLight.target.position.copy(this.pos);
    this.rimLight.target.updateMatrixWorld();
  }

  private buildHalfpipeJamHud(): HalfpipeJamHud {
    const bestAir = Math.round(this.halfpipeBestAir * 10) / 10;
    const avgJudge =
      this.halfpipeHits > 0 ? Math.round((this.halfpipeJudgeSum / this.halfpipeHits) * 10) / 10 : 0;
    return {
      active: this.mode === 'halfpipe',
      timeLeft: Math.round(this.halfpipeTimeLeft * 10) / 10,
      duration: HALFPIPE_JAM_DURATION,
      hitsCompleted: this.halfpipeHits,
      bestAirMeters: bestAir,
      bestAirFeet: Math.round(bestAir * 3.28084),
      currentAirMeters: Math.round(this.halfpipeCurrentAir * 10) / 10,
      lastJudgeScore: this.halfpipeLastJudge,
      avgJudgeScore: avgJudge,
      contestBestScore: Math.max(this.progress.halfpipeBestScore, this.mode === 'halfpipe' ? this.score : 0),
      contestBestAir: Math.max(this.progress.halfpipeBestAir, bestAir),
    };
  }

  private tickHud(dt: number): void {
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private computeFrostIntensity(speedRatio: number): number {
    const weatherBase =
      this.weather === 'blizzard'
        ? 0.68
        : this.weather === 'heavy_snow'
          ? 0.42
          : this.weather === 'night_run'
            ? 0.24
            : this.weather === 'golden_hour'
              ? 0.06
              : 0.1;
    const speedChill = Math.min(0.36, speedRatio * 0.34 + (this.nitroTimer > 0 ? 0.16 : 0) + (this.onIce ? 0.14 : 0));
    const avalancheChill =
      this.mode === 'halfpipe'
        ? 0
        : this.avalancheDanger * 0.42 + (this.mode === 'avalanche' ? 0.16 : 0);
    return Math.max(0, Math.min(1, weatherBase + speedChill + avalancheChill));
  }

  private emitHud(): void {
    const ramp = this.terrain.getRampAt(this.pos.x, this.pos.z);
    const alignNorm = landingYawError(this.trickYaw) / (Math.PI / 2);
    const speedRatio = Math.max(0, (this.speed - 22) / 24);
    const nitroLines = this.nitroTimer > 0 || this.slalomBoostTimer > 0 ? 0.95 : 0;
    const speedIntensity = Math.max(
      nitroLines,
      this.airborne
        ? Math.min(1, 0.35 + this.peakAirHeight * 0.11 + (this.activeGrab !== 'none' ? 0.25 : 0))
        : this.grinding
          ? 0.56
          : Math.min(0.85, speedRatio * 0.72 + (this.onIce ? 0.22 : 0))
    );
    const frostIntensity = Math.round(this.computeFrostIntensity(speedRatio) * 1000) / 1000;

    const distDone = Math.max(0, -this.pos.z);
    const isEndlessSlope =
      this.mode === 'endless' || this.mode === 'avalanche' || this.mode === 'ghost' || this.mode === 'daily';
    const isHalfpipeJam = this.mode === 'halfpipe';
    const progressNorm = isHalfpipeJam
      ? Math.max(0, Math.min(1, this.halfpipeTimeLeft / HALFPIPE_JAM_DURATION))
      : isEndlessSlope
        ? (distDone % 500) / 500
        : Math.max(0, Math.min(1, distDone / this.levelConfig.lengthMeters));
    const distanceRemaining =
      isEndlessSlope || isHalfpipeJam
        ? 0
        : Math.max(0, Math.ceil(this.levelConfig.lengthMeters - distDone));
    const ghostHud = this.ghost.getHudState();
    const halfpipeJamHud = this.buildHalfpipeJamHud();
    const replayHud = this.highlights.getHudState();
    const dailySnap = this.daily.getSnapshot();

    const snap: HudSnapshot = {
      screen: this.screen,
      mode: this.mode,
      level: this.currentLevel,
      totalLevels: TOTAL_LEVELS,
      levelName: isHalfpipeJam
        ? 'Halfpipe Jam'
        : this.mode === 'avalanche'
          ? 'Avalanche Chase'
          : this.mode === 'daily'
            ? 'Daily Challenge'
            : isEndlessSlope
              ? this.levelConfig.zone.name
              : this.levelConfig.name,
      zoneName: this.levelConfig.zone.name,
      zoneAccent: this.levelConfig.zone.accentHex,
      weather: this.weather,
      radioStation: this.audio.getRadioStation(),
      radioPlaying: this.audio.isRadioPlaying(),
      isNight: this.isNightRun,
      targetScore: this.levelConfig.targetScore,
      star2Score: this.levelConfig.star2Score,
      star3Score: this.levelConfig.star3Score,
      progressNorm,
      distanceMeters: Math.floor(distDone),
      bestDistance: Math.max(this.progress.bestDistance, this.mode === 'endless' ? Math.floor(distDone) : 0),
      avalancheBestDistance: Math.max(
        this.progress.avalancheBestDistance,
        this.mode === 'avalanche' ? Math.floor(distDone) : 0
      ),
      endlessHighScore: Math.max(this.progress.endlessHighScore, this.mode === 'endless' ? this.score : 0),
      distanceRemaining,
      levelPassed: this.levelPassed,
      starsEarned: this.starsEarned,
      totalStars: getTotalStars(this.progress),
      unlockedLevel: this.progress.unlockedLevel,
      score: this.score,
      highScore: Math.max(this.progress.highScore, this.score),
      shredPoints: this.progress.shredPoints,
      runShredPointsEarned: this.runShredPointsEarned,
      garageOpen: this.garageOpen,
      photoModeActive: this.photoMode.active,
      photoFilter: this.photoMode.filter,
      photoZoom: Math.round(this.photoMode.distance * 10) / 10,
      replayActive: replayHud.active,
      hasHighlights: replayHud.totalClips > 0,
      replayClipIndex: replayHud.clipIndex,
      replayTotalClips: replayHud.totalClips,
      replayTrickName: replayHud.trickName,
      replayPoints: replayHud.points,
      replayAirMeters: replayHud.airMeters,
      replayProgress: replayHud.progressNorm,
      podiumActive: this.podium.active,
      podiumConfig: this.podium.config ? { ...this.podium.config } : null,
      dailyChallenge: dailySnap,
      speedKmh: Math.round(this.speed * 3.1),
      streak: this.streak,
      comboCount: this.comboLabels.length,
      airborne: this.airborne,
      grinding: this.grinding,
      grindLabel: this.grindLabel,
      grindVariation: this.grindVariation,
      onIce: this.onIce,
      nearRamp: Boolean(ramp),
      activeGrab: this.activeGrab,
      pendingPoints: this.pendingPoints,
      comboLabels: [...this.comboLabels],
      alignNorm,
      speedIntensity,
      frostIntensity,
      slowMoIntensity: this.slowMoIntensity,
      cameraCutMode: this.camCutMode,
      cameraCutBlend: Math.round(this.camCutBlend * 1000) / 1000,
      activeChallenge: this.buildActiveChallengeHud(),
      challengesCompleted: this.challengesCompleted,
      slalomGatesCleared: this.slalomGatesCleared,
      slalomTrickGates: this.slalomTrickGates,
      slalomBoostActive: this.slalomBoostTimer > 0,
      ghost: ghostHud,
      halfpipeJam: halfpipeJamHud,
      inHalfpipe: this.inHalfpipe,
      avalancheDistance: Math.round(this.avalancheDistance * 10) / 10,
      avalancheWarningDist: this.levelConfig.avalancheWarningDist,
      avalancheDanger: Math.round(this.avalancheDanger * 1000) / 1000,
      caughtByAvalanche: this.caughtByAvalanche,
      nitroActive: this.nitroTimer > 0,
      nitroTimeLeft: Math.round(this.nitroTimer * 10) / 10,
      flareActive: this.isNightRun && this.flareTimer > 0,
      flareTimeLeft: Math.round(this.flareTimer * 10) / 10,
      heliActive: this.heli.isActive(),
      heliIntroActive: this.heliIntroActive,
      heliRescuing: this.heliRescuing,
      heliRescueReady: this.mode !== 'avalanche' && this.heliRescueCooldown <= 0 && !this.heliRescuing,
      isNewBest: this.isNewBest,
      isNewBestDistance: this.isNewBestDistance,
      isMuted: this.audio.isMuted(),
      canRewardSecondWind: this.caughtByAvalanche && !this.adReviveUsedThisRun,
      canRewardDoubleShred: this.runShredPointsEarned >= 20 && !this.adDoubleShredUsedThisRun,
      adInProgress: this.adInProgress,
      inPlayablesEnv: ytPlayables.isInPlayablesEnv(),
      stats: { ...this.stats },
      progress: {
        ...this.progress,
        stars: { ...this.progress.stars },
        bestScores: { ...this.progress.bestScores },
        garage: {
          ...this.progress.garage,
          unlockedBoards: [...this.progress.garage.unlockedBoards],
          unlockedLeds: [...this.progress.garage.unlockedLeds],
          unlockedOutfits: [...this.progress.garage.unlockedOutfits],
        },
      },
    };
    this.events.emit('hud', snap);
  }

  private handleResize(): void {
    if (this.disposed || this.contextLost) return;
    const parent = this.canvas.parentElement;
    const w = parent ? parent.clientWidth : window.innerWidth;
    const h = parent ? parent.clientHeight : window.innerHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
  }

  private syncWindowState(): void {
    if (!window.game) return;
    const distDone = Math.max(0, -this.pos.z);
    const isEndlessSlope =
      this.mode === 'endless' || this.mode === 'avalanche' || this.mode === 'ghost' || this.mode === 'daily';
    const isHalfpipeJam = this.mode === 'halfpipe';
    const progressNorm = isHalfpipeJam
      ? Math.max(0, Math.min(1, this.halfpipeTimeLeft / HALFPIPE_JAM_DURATION))
      : isEndlessSlope
        ? (distDone % 500) / 500
        : Math.max(0, Math.min(1, distDone / this.levelConfig.lengthMeters));
    const speedRatio = Math.max(0, (this.speed - 22) / 24);
    const frostIntensity = Math.round(this.computeFrostIntensity(speedRatio) * 1000) / 1000;
    const ghostHud = this.ghost.getHudState();
    const replayHud = this.highlights.getHudState();
    const dailySnap = this.daily.getSnapshot();
    window.game.state = {
      screen: this.screen,
      mode: this.mode,
      level: this.currentLevel,
      totalLevels: TOTAL_LEVELS,
      unlockedLevel: this.progress.unlockedLevel,
      weather: this.weather,
      radioStation: this.audio.getRadioStation(),
      radioPlaying: this.audio.isRadioPlaying(),
      isNight: this.isNightRun,
      synthwaveActive: this.audio.isSynthwaveActive(),
      targetScore: this.levelConfig.targetScore,
      progressNorm: Math.round(progressNorm * 1000) / 1000,
      distanceMeters: Math.floor(distDone),
      bestDistance: Math.max(this.progress.bestDistance, this.mode === 'endless' ? Math.floor(distDone) : 0),
      avalancheBestDistance: Math.max(
        this.progress.avalancheBestDistance,
        this.mode === 'avalanche' ? Math.floor(distDone) : 0
      ),
      endlessHighScore: Math.max(this.progress.endlessHighScore, this.mode === 'endless' ? this.score : 0),
      levelPassed: this.levelPassed,
      starsEarned: this.starsEarned,
      score: this.score,
      highScore: this.progress.highScore,
      shredPoints: this.progress.shredPoints,
      garageOpen: this.garageOpen,
      equippedBoard: this.progress.garage.equippedBoard,
      equippedLed: this.progress.garage.equippedLed,
      equippedOutfit: this.progress.garage.equippedOutfit,
      photoModeActive: this.photoMode.active,
      photoFilter: this.photoMode.filter,
      replayActive: replayHud.active,
      hasHighlights: replayHud.totalClips > 0,
      podiumActive: this.podium.active,
      podiumPlacement: this.podium.config?.placement ?? null,
      dailyCompletedCount: dailySnap.completedCount,
      dailyTotalCount: dailySnap.totalCount,
      lives: Math.max(1, 3 - this.stats.wipeouts),
      streak: this.streak,
      comboCount: this.comboLabels.length,
      airborne: this.airborne,
      activeGrab: this.activeGrab,
      grinding: this.grinding,
      grindVariation: this.grindVariation,
      inHalfpipe: this.inHalfpipe,
      slowMo: Math.round(this.slowMoIntensity * 100) / 100,
      frostIntensity,
      cameraShake: Math.round(this.currentCameraShake * 1000) / 1000,
      cameraCutMode: this.camCutMode,
      cameraCutBlend: Math.round(this.camCutBlend * 1000) / 1000,
      activeChallenge: this.buildActiveChallengeHud(),
      challengesCompleted: this.challengesCompleted,
      slalomGatesCleared: this.slalomGatesCleared,
      slalomTrickGates: this.slalomTrickGates,
      slalomBoostActive: this.slalomBoostTimer > 0,
      ghostActive: ghostHud.active,
      ghostHasSaved: ghostHud.hasSavedGhost,
      ghostGapMeters: ghostHud.gapMeters,
      ghostBestDistance: ghostHud.ghostBestDistance,
      halfpipeTimeLeft: Math.round(this.halfpipeTimeLeft * 10) / 10,
      halfpipeHits: this.halfpipeHits,
      halfpipeBestAir: Math.round(this.halfpipeBestAir * 10) / 10,
      lastJudgeScore: this.halfpipeLastJudge,
      avalancheDistance: Math.round(this.avalancheDistance * 10) / 10,
      avalancheWarningDist: this.levelConfig.avalancheWarningDist,
      avalancheDanger: Math.round(this.avalancheDanger * 1000) / 1000,
      caughtByAvalanche: this.caughtByAvalanche,
      windIntensity: Math.round(this.audio.getWindIntensity() * 100) / 100,
      carvePitch: Math.round(this.audio.getCarvePitch() * 100) / 100,
      snowDensity: Math.round(this.audio.getSnowDensity() * 100) / 100,
      nitroActive: this.nitroTimer > 0,
      nitroTimeLeft: Math.round(this.nitroTimer * 10) / 10,
      flareActive: this.isNightRun && this.flareTimer > 0,
      flareTimeLeft: Math.round(this.flareTimer * 10) / 10,
      heliActive: this.heli.isActive(),
      heliIntroActive: this.heliIntroActive,
      heliRescuing: this.heliRescuing,
      heliRescueReady: this.mode !== 'avalanche' && this.heliRescueCooldown <= 0 && !this.heliRescuing,
      player: {
        x: Math.round(this.pos.x * 100) / 100,
        y: Math.round(this.pos.y * 100) / 100,
        z: Math.round(this.pos.z * 100) / 100,
        speed: Math.round(this.speed * 10) / 10,
        yaw: Math.round(THREE.MathUtils.radToDeg(this.trickYaw)),
        pitch: Math.round(THREE.MathUtils.radToDeg(this.trickPitch)),
      },
    };
  }

  private registerWindowHandle(): void {
    const dailyInit = this.daily.getSnapshot();
    window.game = {
      state: {
        screen: this.screen,
        mode: this.mode,
        level: this.currentLevel,
        totalLevels: TOTAL_LEVELS,
        unlockedLevel: this.progress.unlockedLevel,
        weather: this.weather,
        radioStation: this.audio.getRadioStation(),
        radioPlaying: this.audio.isRadioPlaying(),
        isNight: this.isNightRun,
        synthwaveActive: false,
        targetScore: this.levelConfig.targetScore,
        progressNorm: 0,
        distanceMeters: 0,
        bestDistance: this.progress.bestDistance,
        avalancheBestDistance: this.progress.avalancheBestDistance,
        endlessHighScore: this.progress.endlessHighScore,
        levelPassed: false,
        starsEarned: 0,
        score: this.score,
        highScore: this.progress.highScore,
        shredPoints: this.progress.shredPoints,
        garageOpen: false,
        equippedBoard: this.progress.garage.equippedBoard,
        equippedLed: this.progress.garage.equippedLed,
        equippedOutfit: this.progress.garage.equippedOutfit,
        photoModeActive: false,
        photoFilter: 'natural',
        replayActive: false,
        hasHighlights: false,
        podiumActive: false,
        podiumPlacement: null,
        dailyCompletedCount: dailyInit.completedCount,
        dailyTotalCount: dailyInit.totalCount,
        lives: 3,
        streak: this.streak,
        comboCount: 0,
        airborne: this.airborne,
        activeGrab: 'none',
        grinding: this.grinding,
        grindVariation: 'none',
        inHalfpipe: this.inHalfpipe,
        slowMo: 0,
        frostIntensity: 0.1,
        cameraShake: 0,
        cameraCutMode: 'chase',
        cameraCutBlend: 0,
        activeChallenge: null,
        challengesCompleted: 0,
        slalomGatesCleared: 0,
        slalomTrickGates: 0,
        slalomBoostActive: false,
        ghostActive: false,
        ghostHasSaved: false,
        ghostGapMeters: 0,
        ghostBestDistance: 0,
        halfpipeTimeLeft: HALFPIPE_JAM_DURATION,
        halfpipeHits: 0,
        halfpipeBestAir: 0,
        lastJudgeScore: 0,
        avalancheDistance: this.levelConfig.avalancheStartGap,
        avalancheWarningDist: this.levelConfig.avalancheWarningDist,
        avalancheDanger: 0,
        caughtByAvalanche: false,
        windIntensity: 0,
        carvePitch: 1.0,
        snowDensity: 0.25,
        nitroActive: false,
        nitroTimeLeft: 0,
        flareActive: false,
        flareTimeLeft: 0,
        heliActive: false,
        heliIntroActive: false,
        heliRescuing: false,
        heliRescueReady: true,
        player: { x: 0, y: 0, z: 0, speed: this.levelConfig.baseSpeed, yaw: 0, pitch: 0 },
      },
      sim: (seconds: number) => this.sim(seconds),
      startRun: (level?: number, mode?: GameMode) => this.startRun(level, mode),
      setMode: (mode: GameMode) => this.setMode(mode),
      selectLevel: (level: number) => this.selectLevel(level),
      setWeather: (weather: WeatherVariantId) => this.setWeather(weather),
      setRadioStation: (station: RadioStationId) => this.setRadioStation(station),
      cycleRadioStation: () => this.cycleRadioStation(),
      skipHeliIntro: () => this.skipHeliIntro(),
      nextLevel: () => this.nextLevel(),
      endRun: () => this.endRun(false),
      returnToMenu: () => this.returnToMenu(),
      openGarage: () => this.openGarage(),
      closeGarage: () => this.closeGarage(),
      togglePhotoMode: () => this.togglePhotoMode(),
      setPhotoFilter: (filter: PhotoFilterId) => this.setPhotoFilter(filter),
      capturePhoto: () => this.capturePhoto(),
      startHighlightReel: () => this.startHighlightReel(),
      skipHighlightReel: () => this.skipHighlightReel(),
      addShredPoints: (pts: number) => this.addShredPoints(pts),
      triggerJump: () => this.input.queueJump(),
      setSpinInput: (val: number) => this.input.setExternalSpin(val === 0 ? null : val),
      setFlipInput: (val: number) => this.input.setExternalFlip(val === 0 ? null : val),
      setGrabInput: (active: boolean, grabType?: GrabType) =>
        this.input.setExternalGrab(active ? true : null, active && grabType ? grabType : null),
      triggerHeliDrop: () => {
        if (this.screen === 'playing') {
          this.heli.triggerDropFlyby(this.pos, this.terrain);
        }
      },
      triggerAvalancheRescue: () => this.triggerAvalancheRescue(),
      pause: () => {
        this.paused = true;
        this.audio.setGrindIntensity(0);
        this.audio.setCarveIntensity(0);
        this.audio.setWindState(0, 0, 0, false);
        this.audio.setAvalancheProximity(0);
        this.audio.setHeliProximity(0);
      },
      resume: () => {
        this.paused = false;
      },
    };
  }

  public dispose(releaseContext = false): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.style.filter = 'none';
    this.podium.exit(this.scene);
    this.customizer.dispose();
    this.audio.setNightRunMusic(false);
    this.audio.setGrindIntensity(0);
    this.audio.setCarveIntensity(0);
    this.audio.setSlowMoFactor(0);
    this.audio.setWindState(0, 0, 0, false);
    this.audio.setAvalancheProximity(0);
    this.audio.setHeliProximity(0);
    cancelAnimationFrame(this.rafId);
    this.timer.dispose?.();
    window.removeEventListener('resize', this.boundResize);
    this.canvas.removeEventListener('webglcontextlost', this.boundContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.boundContextRestored);
    this.unsubscribeAutoSave();
    for (const unsub of this.ytUnsubs) {
      unsub();
    }
    this.ytUnsubs = [];
    this.input.dispose();
    this.events.removeAllListeners();

    const disposedMats = new Set<THREE.Material>();
    const disposedTextures = new Set<THREE.Texture>();
    this.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const m of mats) {
        if (disposedMats.has(m)) continue;
        disposedMats.add(m);
        const std = m as THREE.MeshStandardMaterial;
        for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.emissiveMap]) {
          if (tex && !disposedTextures.has(tex)) {
            disposedTextures.add(tex);
            tex.dispose();
          }
        }
        m.dispose();
      }
    });
    if (this.envMapTex && !disposedTextures.has(this.envMapTex)) {
      this.envMapTex.dispose();
      this.envMapTex = null;
    }
    if (this.detailNormalTex && !disposedTextures.has(this.detailNormalTex)) {
      this.detailNormalTex.dispose();
      this.detailNormalTex = null;
    }

    this.bloomPass.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (releaseContext) {
      try {
        this.renderer.forceContextLoss();
      } catch {
        // Ignore
      }
    }
  }
}
