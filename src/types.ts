import type { DailyChallengeSnapshot } from './daily';
import type { PodiumConfig, PodiumPlacement } from './podium';

export type GameScreen = 'title' | 'playing' | 'gameover';

export type GameMode = 'endless' | 'levels' | 'avalanche' | 'ghost' | 'halfpipe' | 'daily';

export interface JudgeScoreEvent {
  score: number;          // 0.0..10.0
  label: string;          // e.g. "10.0 PERFECT!", "9.6 MASSIVE!"
  reaction: string;       // brief judge reaction text
  airHeightMeters: number;
  airHeightFeet: number;
  wallTransfer: boolean;
  grabVariety: number;
  spinDeg: number;
  totalPoints: number;
}

export interface HalfpipeJamHud {
  active: boolean;
  timeLeft: number;
  duration: number;
  hitsCompleted: number;
  bestAirMeters: number;
  bestAirFeet: number;
  currentAirMeters: number;
  lastJudgeScore: number;
  avgJudgeScore: number;
  contestBestScore: number;
  contestBestAir: number;
}

export type GhostSampleTuple = [
  number, // t (seconds)
  number, // x
  number, // y
  number, // z
  number, // yaw (rad)
  number, // pitch (rad)
  number, // roll (rad)
  number, // grabCode (0=none, 1..5=grab)
];

export interface SavedGhostRun {
  version: number;
  seed: number;
  distance: number;
  score: number;
  duration: number;
  samples: GhostSampleTuple[];
}

export interface GhostRaceHud {
  active: boolean;
  hasSavedGhost: boolean;
  isPaceSetter: boolean;
  gapMeters: number;       // positive = player ahead of ghost, negative = behind
  ghostDistance: number;   // ghost current distance at current run time
  ghostBestDistance: number;
  ghostBestScore: number;
  beatingGhost: boolean;
  beatGhostRecord: boolean;
}

export type GrabType = 'none' | 'indy' | 'melon' | 'method' | 'stalefish' | 'nosegrab' | 'tailgrab' | 'japan_air';

export type GrindVariation = 'none' | '50-50' | 'boardslide' | 'tailpress';

export type LandingGrade = 'perfect' | 'clean' | 'wipeout';

export type WeatherVariantId = 'clear' | 'heavy_snow' | 'blizzard' | 'golden_hour' | 'night_run';

export type RadioStationId = 'synthwave' | 'acoustic' | 'off';

export type CameraCutMode = 'chase' | 'air_trick' | 'stomp_hold';

export type TrickPopupTier = 'grab' | 'spin' | 'epic' | 'rail' | 'air' | 'flip' | 'combo';

export type StuntChallengeKind = 'grab' | 'spin';

export type StuntChallengeStatus = 'pending' | 'active' | 'ready' | 'completed' | 'failed';

export interface ActiveChallengeHud {
  id: number;
  prompt: string;
  shortLabel: string;
  kind: StuntChallengeKind;
  status: 'active' | 'ready' | 'completed' | 'failed';
  timeLeft: number;
  timeLimit: number;
  distanceMeters: number;
  bonusPoints: number;
  accentHex: string;
}

export interface RunStats {
  bestCombo: number;
  tricksStomped: number;
  perfectLandings: number;
  wipeouts: number;
  maxAirMeters: number;
}

export type BoardId = 'alpine_classic' | 'neon_cyber' | 'powder_carbon' | 'golden_apex';

export type LedStickerId = 'none' | 'cyan_pulse' | 'solar_flare' | 'hyper_magenta' | 'aurora_prism';

export type OutfitId = 'alpine_orange' | 'cyber_teal' | 'crimson_pro' | 'aurora_violet' | 'gold_summit';

export type GarageCategory = 'boards' | 'leds' | 'outfits';

export type PhotoFilterId = 'natural' | 'golden_hour' | 'cyber_neon' | 'bw_contrast' | 'frost';

export interface GarageState {
  equippedBoard: BoardId;
  equippedLed: LedStickerId;
  equippedOutfit: OutfitId;
  unlockedBoards: BoardId[];
  unlockedLeds: LedStickerId[];
  unlockedOutfits: OutfitId[];
}

export interface PlayerProgress {
  mode: GameMode;                     // selected game mode ('endless' | 'levels' | 'ghost' | 'halfpipe')
  unlockedLevel: number;
  currentLevel: number;
  stars: Record<number, number>;      // level -> 1..3
  bestScores: Record<number, number>; // level -> best score
  highScore: number;                  // lifetime best single-run score
  endlessHighScore: number;           // best endless mode score
  bestDistance: number;               // best endless mode distance in meters
  avalancheBestDistance: number;      // best avalanche chase distance in meters
  avalancheBestScore: number;         // best avalanche chase score
  ghostBestDistance: number;          // best ghost race distance in meters
  ghostBestScore: number;             // best ghost race score
  halfpipeBestScore: number;          // best Halfpipe Jam contest score
  halfpipeBestAir: number;            // best Halfpipe Jam peak air height in meters
  weather: WeatherVariantId;          // selected weather variant
  radioStation: RadioStationId;       // selected Alpine Radio channel
  shredPoints: number;                // spendable currency earned from clean landings
  garage: GarageState;                // unlocked & equipped boards, LEDs, and outfits
}

export interface HudSnapshot {
  screen: GameScreen;
  mode: GameMode;
  level: number;
  totalLevels: number;
  levelName: string;
  zoneName: string;
  zoneAccent: string;
  weather: WeatherVariantId;
  radioStation: RadioStationId;
  radioPlaying: boolean;
  isNight: boolean;
  targetScore: number;
  star2Score: number;
  star3Score: number;
  progressNorm: number; // 0..1 distance progress to finish gate (or milestone progress in endless)
  distanceMeters: number;
  bestDistance: number;
  avalancheBestDistance: number;
  endlessHighScore: number;
  distanceRemaining: number;
  levelPassed: boolean;
  starsEarned: number;
  totalStars: number;
  unlockedLevel: number;
  score: number;
  highScore: number;
  shredPoints: number;
  runShredPointsEarned: number;
  garageOpen: boolean;
  photoModeActive: boolean;
  photoFilter: PhotoFilterId;
  photoZoom: number;
  replayActive: boolean;
  hasHighlights: boolean;
  replayClipIndex: number;
  replayTotalClips: number;
  replayTrickName: string;
  replayPoints: number;
  replayAirMeters: number;
  replayProgress: number;
  podiumActive: boolean;
  podiumConfig: PodiumConfig | null;
  dailyChallenge: DailyChallengeSnapshot;
  speedKmh: number;
  streak: number;
  comboCount: number;
  airborne: boolean;
  grinding: boolean;
  grindLabel: string;
  grindVariation: GrindVariation;
  onIce: boolean;
  nearRamp: boolean;
  activeGrab: GrabType;
  pendingPoints: number;
  comboLabels: string[];
  alignNorm: number; // -1..1 where 0 is perfectly aligned downhill/switch
  speedIntensity: number; // 0..1 for motion blur lines
  frostIntensity: number; // 0..1 for reactive frost lens vignette overlay
  slowMoIntensity: number; // 0..1 for dramatic slow-mo vignette
  cameraCutMode: CameraCutMode;
  cameraCutBlend: number;
  activeChallenge: ActiveChallengeHud | null;
  challengesCompleted: number;
  slalomGatesCleared: number;
  slalomTrickGates: number;
  slalomBoostActive: boolean;
  ghost: GhostRaceHud;
  halfpipeJam: HalfpipeJamHud;
  inHalfpipe: boolean;
  avalancheDistance: number;    // meters behind player
  avalancheWarningDist: number; // meters at which warning begins
  avalancheDanger: number;      // 0..1 proximity danger factor
  caughtByAvalanche: boolean;
  nitroActive: boolean;
  nitroTimeLeft: number;
  flareActive: boolean;
  flareTimeLeft: number;
  heliActive: boolean;
  heliIntroActive: boolean;
  heliRescuing: boolean;
  heliRescueReady: boolean;
  isNewBest: boolean;
  isNewBestDistance: boolean;
  isMuted: boolean;
  canRewardSecondWind: boolean;
  canRewardDoubleShred: boolean;
  adInProgress: boolean;
  inPlayablesEnv: boolean;
  stats: RunStats;
  progress: PlayerProgress;
}

export interface CalloutEvent {
  title: string;
  subtitle?: string;
  tone: 'neutral' | 'perfect' | 'clean' | 'wipeout';
}

export interface TrickPopupEvent {
  name: string;
  points?: number;
  badge?: string;
  tier: TrickPopupTier;
  variant?: string;
  comboCount: number;
  multiplier: number;
}

export interface GameEvents {
  hud: (snap: HudSnapshot) => void;
  callout: (ev: CalloutEvent) => void;
  trickPopup: (ev: TrickPopupEvent) => void;
  judgeScore: (ev: JudgeScoreEvent) => void;
  screen: (screen: GameScreen) => void;
}

export interface GameHandle {
  state: {
    screen: GameScreen;
    mode: GameMode;
    level: number;
    totalLevels: number;
    unlockedLevel: number;
    weather: WeatherVariantId;
    radioStation: RadioStationId;
    radioPlaying: boolean;
    isNight: boolean;
    synthwaveActive: boolean;
    targetScore: number;
    progressNorm: number;
    distanceMeters: number;
    bestDistance: number;
    avalancheBestDistance: number;
    endlessHighScore: number;
    levelPassed: boolean;
    starsEarned: number;
    score: number;
    highScore: number;
    shredPoints: number;
    garageOpen: boolean;
    equippedBoard: BoardId;
    equippedLed: LedStickerId;
    equippedOutfit: OutfitId;
    photoModeActive: boolean;
    photoFilter: PhotoFilterId;
    replayActive: boolean;
    hasHighlights: boolean;
    podiumActive: boolean;
    podiumPlacement: PodiumPlacement | null;
    dailyCompletedCount: number;
    dailyTotalCount: number;
    lives: number;
    streak: number;
    comboCount: number;
    airborne: boolean;
    activeGrab: GrabType;
    grinding: boolean;
    grindVariation: GrindVariation;
    inHalfpipe: boolean;
    slowMo: number;
    frostIntensity: number;
    cameraShake: number;
    cameraCutMode: CameraCutMode;
    cameraCutBlend: number;
    activeChallenge: ActiveChallengeHud | null;
    challengesCompleted: number;
    slalomGatesCleared: number;
    slalomTrickGates: number;
    slalomBoostActive: boolean;
    ghostActive: boolean;
    ghostHasSaved: boolean;
    ghostGapMeters: number;
    ghostBestDistance: number;
    halfpipeTimeLeft: number;
    halfpipeHits: number;
    halfpipeBestAir: number;
    lastJudgeScore: number;
    avalancheDistance: number;
    avalancheWarningDist: number;
    avalancheDanger: number;
    caughtByAvalanche: boolean;
    windIntensity: number;
    carvePitch: number;
    snowDensity: number;
    nitroActive: boolean;
    nitroTimeLeft: number;
    flareActive: boolean;
    flareTimeLeft: number;
    heliActive: boolean;
    heliIntroActive: boolean;
    heliRescuing: boolean;
    heliRescueReady: boolean;
    player: {
      x: number;
      y: number;
      z: number;
      speed: number;
      yaw: number;
      pitch: number;
    };
  };
  sim(seconds: number): void;
  startRun(level?: number, mode?: GameMode): void;
  setMode(mode: GameMode): void;
  selectLevel(level: number): void;
  setWeather(weather: WeatherVariantId): void;
  setRadioStation(station: RadioStationId): void;
  cycleRadioStation(): RadioStationId;
  skipHeliIntro(): void;
  nextLevel(): void;
  endRun(): void;
  returnToMenu(): void;
  openGarage(): void;
  closeGarage(): void;
  togglePhotoMode(): void;
  setPhotoFilter(filter: PhotoFilterId): void;
  capturePhoto(): string | null;
  startHighlightReel(): boolean;
  skipHighlightReel(): void;
  addShredPoints(pts: number): void;
  triggerJump(): void;
  setSpinInput(val: number): void;
  setFlipInput(val: number): void;
  setGrabInput(active: boolean, grabType?: GrabType): void;
  triggerHeliDrop(): void;
  triggerAvalancheRescue(): void;
  pause(): void;
  resume(): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T>(key: string, fallback?: T): Promise<T | null>;
        set(key: string, value: unknown): Promise<void>;
        onAutoSave?: (
          getter: () => Record<string, unknown>,
          opts?: { intervalMs?: number }
        ) => () => void;
      };
    };
  }
}
