import { DEFAULT_GARAGE_STATE, VALID_BOARD_IDS, VALID_LED_IDS, VALID_OUTFIT_IDS } from './garage';
import { TOTAL_LEVELS, WEATHER_VARIANTS } from './levels';
import {
  BoardId,
  GameMode,
  GarageState,
  GhostSampleTuple,
  LedStickerId,
  OutfitId,
  PlayerProgress,
  RadioStationId,
  SavedGhostRun,
  WeatherVariantId,
} from './types';
import { getUtf8ByteLength, ytPlayables } from './ytPlayables';

export interface StoredDailyState {
  dateKey: string;
  completedIds: string[];
  allClearBonusAwarded: boolean;
}

interface UnifiedCloudPayload {
  v: 1;
  progress: PlayerProgress;
  ghostRun?: SavedGhostRun | null;
  daily?: StoredDailyState | null;
}

const MAX_CLOUD_SAVE_BYTES = 2.5 * 1024 * 1024; // Safety margin below 3 MiB ytgame.game.saveData limit

const memoryStore = new Map<string, unknown>();

const VALID_WEATHERS = new Set<string>(WEATHER_VARIANTS.map((w) => w.id));

function cloneDefaultGarage(): GarageState {
  return {
    equippedBoard: DEFAULT_GARAGE_STATE.equippedBoard,
    equippedLed: DEFAULT_GARAGE_STATE.equippedLed,
    equippedOutfit: DEFAULT_GARAGE_STATE.equippedOutfit,
    unlockedBoards: [...DEFAULT_GARAGE_STATE.unlockedBoards],
    unlockedLeds: [...DEFAULT_GARAGE_STATE.unlockedLeds],
    unlockedOutfits: [...DEFAULT_GARAGE_STATE.unlockedOutfits],
  };
}

export const DEFAULT_PROGRESS: PlayerProgress = {
  mode: 'levels',
  unlockedLevel: 1,
  currentLevel: 1,
  stars: {},
  bestScores: {},
  highScore: 0,
  endlessHighScore: 0,
  bestDistance: 0,
  avalancheBestDistance: 0,
  avalancheBestScore: 0,
  ghostBestDistance: 0,
  ghostBestScore: 0,
  halfpipeBestScore: 0,
  halfpipeBestAir: 0,
  weather: 'clear',
  radioStation: 'synthwave',
  shredPoints: 0,
  garage: cloneDefaultGarage(),
};

function safeLocalGet<T>(key: string, fallback: T): T {
  if (ytPlayables.isInPlayablesEnv()) {
    return memoryStore.has(key) ? (memoryStore.get(key) as T) : fallback;
  }
  try {
    const raw = window.localStorage.getItem(`sss_${key}`);
    if (raw === null) {
      return memoryStore.has(key) ? (memoryStore.get(key) as T) : fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return memoryStore.has(key) ? (memoryStore.get(key) as T) : fallback;
  }
}

function safeLocalSet(key: string, value: unknown): void {
  memoryStore.set(key, value);
  if (ytPlayables.isInPlayablesEnv()) return;
  try {
    window.localStorage.setItem(`sss_${key}`, JSON.stringify(value));
  } catch {
    // Sandboxed iframe — memoryStore fallback already updated
  }
}

function sanitizeGarage(raw: unknown): GarageState {
  const base = cloneDefaultGarage();
  if (!raw || typeof raw !== 'object') return base;
  const g = raw as Record<string, unknown>;

  const unlockedBoards = new Set<BoardId>(['alpine_classic']);
  if (Array.isArray(g.unlockedBoards)) {
    for (const id of g.unlockedBoards) {
      if (typeof id === 'string' && VALID_BOARD_IDS.has(id)) {
        unlockedBoards.add(id as BoardId);
      }
    }
  }

  const unlockedLeds = new Set<LedStickerId>(['none']);
  if (Array.isArray(g.unlockedLeds)) {
    for (const id of g.unlockedLeds) {
      if (typeof id === 'string' && VALID_LED_IDS.has(id)) {
        unlockedLeds.add(id as LedStickerId);
      }
    }
  }

  const unlockedOutfits = new Set<OutfitId>(['alpine_orange']);
  if (Array.isArray(g.unlockedOutfits)) {
    for (const id of g.unlockedOutfits) {
      if (typeof id === 'string' && VALID_OUTFIT_IDS.has(id)) {
        unlockedOutfits.add(id as OutfitId);
      }
    }
  }

  const eqBoard =
    typeof g.equippedBoard === 'string' && unlockedBoards.has(g.equippedBoard as BoardId)
      ? (g.equippedBoard as BoardId)
      : 'alpine_classic';
  const eqLed =
    typeof g.equippedLed === 'string' && unlockedLeds.has(g.equippedLed as LedStickerId)
      ? (g.equippedLed as LedStickerId)
      : 'none';
  const eqOutfit =
    typeof g.equippedOutfit === 'string' && unlockedOutfits.has(g.equippedOutfit as OutfitId)
      ? (g.equippedOutfit as OutfitId)
      : 'alpine_orange';

  return {
    equippedBoard: eqBoard,
    equippedLed: eqLed,
    equippedOutfit: eqOutfit,
    unlockedBoards: Array.from(unlockedBoards),
    unlockedLeds: Array.from(unlockedLeds),
    unlockedOutfits: Array.from(unlockedOutfits),
  };
}

function sanitizeProgress(raw: unknown, legacyHighScore = 0, legacyBestDist = 0): PlayerProgress {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const modeRaw = obj.mode;
  const mode: GameMode =
    modeRaw === 'endless'
      ? 'endless'
      : modeRaw === 'avalanche'
        ? 'avalanche'
        : modeRaw === 'ghost'
          ? 'ghost'
          : modeRaw === 'halfpipe'
            ? 'halfpipe'
            : modeRaw === 'daily'
              ? 'daily'
              : 'levels';

  const unlockedRaw = Number(obj.unlockedLevel);
  const unlockedLevel = Number.isFinite(unlockedRaw)
    ? Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(unlockedRaw)))
    : 1;

  const currentRaw = Number(obj.currentLevel);
  const currentLevel = Number.isFinite(currentRaw)
    ? Math.max(1, Math.min(unlockedLevel, Math.floor(currentRaw)))
    : unlockedLevel;

  const stars: Record<number, number> = {};
  if (obj.stars && typeof obj.stars === 'object') {
    for (const [k, v] of Object.entries(obj.stars as Record<string, unknown>)) {
      const lvl = Number(k);
      const st = Number(v);
      if (Number.isFinite(lvl) && lvl >= 1 && lvl <= TOTAL_LEVELS && Number.isFinite(st) && st >= 1) {
        stars[Math.floor(lvl)] = Math.min(3, Math.floor(st));
      }
    }
  }

  const bestScores: Record<number, number> = {};
  if (obj.bestScores && typeof obj.bestScores === 'object') {
    for (const [k, v] of Object.entries(obj.bestScores as Record<string, unknown>)) {
      const lvl = Number(k);
      const sc = Number(v);
      if (Number.isFinite(lvl) && lvl >= 1 && lvl <= TOTAL_LEVELS && Number.isFinite(sc) && sc > 0) {
        bestScores[Math.floor(lvl)] = Math.floor(sc);
      }
    }
  }

  const savedHigh = Number(obj.highScore);
  const highScore = Math.max(
    Number.isFinite(savedHigh) && savedHigh > 0 ? Math.floor(savedHigh) : 0,
    Number.isFinite(legacyHighScore) && legacyHighScore > 0 ? Math.floor(legacyHighScore) : 0
  );

  const savedEndlessHigh = Number(obj.endlessHighScore);
  const endlessHighScore = Math.max(
    Number.isFinite(savedEndlessHigh) && savedEndlessHigh > 0 ? Math.floor(savedEndlessHigh) : 0,
    0
  );

  const savedBestDist = Number(obj.bestDistance);
  const bestDistance = Math.max(
    Number.isFinite(savedBestDist) && savedBestDist > 0 ? Math.floor(savedBestDist) : 0,
    Number.isFinite(legacyBestDist) && legacyBestDist > 0 ? Math.floor(legacyBestDist) : 0
  );

  const savedAvDist = Number(obj.avalancheBestDistance);
  const avalancheBestDistance =
    Number.isFinite(savedAvDist) && savedAvDist > 0 ? Math.floor(savedAvDist) : 0;

  const savedAvScore = Number(obj.avalancheBestScore);
  const avalancheBestScore =
    Number.isFinite(savedAvScore) && savedAvScore > 0 ? Math.floor(savedAvScore) : 0;

  const savedGhostDist = Number(obj.ghostBestDistance);
  const ghostBestDistance =
    Number.isFinite(savedGhostDist) && savedGhostDist > 0 ? Math.floor(savedGhostDist) : 0;

  const savedGhostScore = Number(obj.ghostBestScore);
  const ghostBestScore =
    Number.isFinite(savedGhostScore) && savedGhostScore > 0 ? Math.floor(savedGhostScore) : 0;

  const savedHalfpipeScore = Number(obj.halfpipeBestScore);
  const halfpipeBestScore =
    Number.isFinite(savedHalfpipeScore) && savedHalfpipeScore > 0 ? Math.floor(savedHalfpipeScore) : 0;

  const savedHalfpipeAir = Number(obj.halfpipeBestAir);
  const halfpipeBestAir =
    Number.isFinite(savedHalfpipeAir) && savedHalfpipeAir > 0 ? Math.round(savedHalfpipeAir * 10) / 10 : 0;

  const weatherRaw = typeof obj.weather === 'string' ? obj.weather : 'clear';
  const weather: WeatherVariantId = VALID_WEATHERS.has(weatherRaw) ? (weatherRaw as WeatherVariantId) : 'clear';

  const radioRaw = obj.radioStation;
  const radioStation: RadioStationId =
    radioRaw === 'acoustic' ? 'acoustic' : radioRaw === 'off' ? 'off' : 'synthwave';

  const savedShred = Number(obj.shredPoints);
  const shredPoints = Number.isFinite(savedShred) && savedShred > 0 ? Math.floor(savedShred) : 0;

  return {
    mode,
    unlockedLevel,
    currentLevel,
    stars,
    bestScores,
    highScore,
    endlessHighScore,
    bestDistance,
    avalancheBestDistance,
    avalancheBestScore,
    ghostBestDistance,
    ghostBestScore,
    halfpipeBestScore,
    halfpipeBestAir,
    weather,
    radioStation,
    shredPoints,
    garage: sanitizeGarage(obj.garage),
  };
}

function sanitizeGhostRun(raw: unknown): SavedGhostRun | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const distance = Number(obj.distance);
  const score = Number(obj.score);
  const duration = Number(obj.duration);
  const seed = Number(obj.seed);
  if (
    !Number.isFinite(distance) ||
    distance <= 0 ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    !Array.isArray(obj.samples) ||
    obj.samples.length < 2
  ) {
    return null;
  }

  const samples: GhostSampleTuple[] = [];
  const maxSamples = 900;
  for (let i = 0; i < Math.min(obj.samples.length, maxSamples); i++) {
    const s = obj.samples[i];
    if (!Array.isArray(s) || s.length < 7) continue;
    const t = Number(s[0]);
    const x = Number(s[1]);
    const y = Number(s[2]);
    const z = Number(s[3]);
    const yaw = Number(s[4]);
    const pitch = Number(s[5]);
    const roll = Number(s[6]);
    const grabCode = Number(s[7] ?? 0);
    if (
      Number.isFinite(t) &&
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      Number.isFinite(z) &&
      Number.isFinite(yaw) &&
      Number.isFinite(pitch) &&
      Number.isFinite(roll)
    ) {
      samples.push([t, x, y, z, yaw, pitch, roll, Number.isFinite(grabCode) ? grabCode : 0]);
    }
  }
  if (samples.length < 2) return null;

  return {
    version: 1,
    seed: Number.isFinite(seed) ? Math.floor(seed) : 42069,
    distance: Math.floor(distance),
    score: Number.isFinite(score) && score > 0 ? Math.floor(score) : 0,
    duration: Math.round(duration * 100) / 100,
    samples,
  };
}

function sanitizeDailyState(raw: unknown): StoredDailyState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.dateKey !== 'string' || !Array.isArray(obj.completedIds)) return null;
  return {
    dateKey: obj.dateKey,
    completedIds: obj.completedIds.filter((id): id is string => typeof id === 'string'),
    allClearBonusAwarded: Boolean(obj.allClearBonusAwarded),
  };
}

let cachedProgress: PlayerProgress | null = null;
let cachedGhostRun: SavedGhostRun | null = null;
let cachedDailyState: StoredDailyState | null = null;
let cloudHydrationDone = false;
let cloudHydrationPromise: Promise<void> | null = null;
let cloudSaveInFlight = false;
let cloudSavePendingPayload: string | null = null;

function applyCloudObject(raw: unknown): void {
  if (!raw || typeof raw !== 'object') return;
  const obj = raw as Record<string, unknown>;
  if ('progress' in obj && obj.progress && typeof obj.progress === 'object') {
    cachedProgress = sanitizeProgress(obj.progress);
    memoryStore.set('progression_v1', cachedProgress);
    if ('ghostRun' in obj) {
      const cleanGhost = sanitizeGhostRun(obj.ghostRun);
      if (cleanGhost) {
        cachedGhostRun = cleanGhost;
        memoryStore.set('ghost_run_v1', cleanGhost);
      }
    }
    if ('daily' in obj) {
      const cleanDaily = sanitizeDailyState(obj.daily);
      if (cleanDaily) {
        cachedDailyState = cleanDaily;
        memoryStore.set('daily_challenge_v1', cleanDaily);
      }
    }
    return;
  }
  cachedProgress = sanitizeProgress(raw);
  memoryStore.set('progression_v1', cachedProgress);
}

async function ensureCloudHydrated(): Promise<void> {
  if (cloudHydrationDone) return;
  if (cloudHydrationPromise) return cloudHydrationPromise;

  cloudHydrationPromise = (async () => {
    try {
      const sdkRaw = await ytPlayables.loadData();
      if (sdkRaw) {
        try {
          applyCloudObject(JSON.parse(sdkRaw) as unknown);
        } catch {
          ytPlayables.logWarning();
        }
      }
    } finally {
      cloudHydrationDone = true;
    }
  })();

  return cloudHydrationPromise;
}

function buildCloudSaveString(): string {
  const progress = cachedProgress ?? sanitizeProgress(null);
  const payload: UnifiedCloudPayload = {
    v: 1,
    progress,
    ghostRun: cachedGhostRun,
    daily: cachedDailyState,
  };
  let serialized = JSON.stringify(payload);
  if (getUtf8ByteLength(serialized) > MAX_CLOUD_SAVE_BYTES) {
    // Trim ghost samples first, then omit ghostRun if still near 3 MiB limit
    if (cachedGhostRun && cachedGhostRun.samples.length > 4) {
      const downsampled: SavedGhostRun = {
        ...cachedGhostRun,
        samples: cachedGhostRun.samples.filter((_, idx) => idx % 2 === 0),
      };
      serialized = JSON.stringify({ ...payload, ghostRun: downsampled });
    }
    if (getUtf8ByteLength(serialized) > MAX_CLOUD_SAVE_BYTES) {
      serialized = JSON.stringify({ v: 1, progress, daily: cachedDailyState });
    }
  }
  return serialized;
}

async function flushCloudSaveString(serialized: string): Promise<void> {
  if (cloudSaveInFlight) {
    cloudSavePendingPayload = serialized;
    return;
  }
  cloudSaveInFlight = true;
  try {
    let next: string | null = serialized;
    while (next !== null) {
      cloudSavePendingPayload = null;
      await ytPlayables.saveData(next);
      next = cloudSavePendingPayload;
    }
  } catch {
    ytPlayables.logWarning();
  } finally {
    cloudSaveInFlight = false;
  }
}

export async function flushCloudSaveNow(): Promise<void> {
  if (!cloudHydrationDone && ytPlayables.isInPlayablesEnv()) {
    return;
  }
  if (ytPlayables.isSdkPresent()) {
    await flushCloudSaveString(buildCloudSaveString());
  }
}

export async function loadGhostRun(): Promise<SavedGhostRun | null> {
  await ensureCloudHydrated();
  if (ytPlayables.isInPlayablesEnv()) {
    return cachedGhostRun;
  }
  if (cachedGhostRun) {
    return cachedGhostRun;
  }
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      const raw = await Promise.race([
        storage.get<unknown>('ghost_run_v1', null),
        new Promise<unknown>((resolve) => setTimeout(() => resolve(null), 650)),
      ]);
      const clean = sanitizeGhostRun(raw);
      if (clean) {
        cachedGhostRun = clean;
        return clean;
      }
    } catch {
      // Fall through to localStorage
    }
  }
  const localRaw = safeLocalGet<unknown>('ghost_run_v1', null);
  const clean = sanitizeGhostRun(localRaw);
  if (clean) cachedGhostRun = clean;
  return clean;
}

export async function saveGhostRun(run: SavedGhostRun): Promise<void> {
  const clean = sanitizeGhostRun(run);
  if (!clean) return;
  cachedGhostRun = clean;

  if (ytPlayables.isInPlayablesEnv()) {
    if (cloudHydrationDone) {
      await flushCloudSaveString(buildCloudSaveString());
    }
    return;
  }

  safeLocalSet('ghost_run_v1', clean);
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      await storage.set('ghost_run_v1', clean);
    } catch {
      // localStorage already updated above
    }
  }
  if (ytPlayables.isSdkPresent() && cloudHydrationDone) {
    await flushCloudSaveString(buildCloudSaveString());
  }
}

export async function loadDailyState(): Promise<StoredDailyState | null> {
  await ensureCloudHydrated();
  if (ytPlayables.isInPlayablesEnv()) {
    return cachedDailyState;
  }
  if (cachedDailyState) {
    return cachedDailyState;
  }
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      const raw = await Promise.race([
        storage.get<unknown>('daily_challenge_v1', null),
        new Promise<unknown>((resolve) => setTimeout(() => resolve(null), 650)),
      ]);
      const clean = sanitizeDailyState(raw);
      if (clean) {
        cachedDailyState = clean;
        return clean;
      }
    } catch {
      // Ignore
    }
  }
  return cachedDailyState;
}

export async function saveDailyState(state: StoredDailyState): Promise<void> {
  const clean = sanitizeDailyState(state);
  if (!clean) return;
  cachedDailyState = clean;

  if (ytPlayables.isInPlayablesEnv()) {
    if (cloudHydrationDone) {
      await flushCloudSaveString(buildCloudSaveString());
    }
    return;
  }

  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      await storage.set('daily_challenge_v1', clean);
    } catch {
      // Ignore
    }
  }
  if (ytPlayables.isSdkPresent() && cloudHydrationDone) {
    await flushCloudSaveString(buildCloudSaveString());
  }
}

export async function loadProgress(): Promise<PlayerProgress> {
  await ensureCloudHydrated();
  if (ytPlayables.isInPlayablesEnv()) {
    if (!cachedProgress) {
      cachedProgress = sanitizeProgress(null);
    }
    return cachedProgress;
  }

  if (cachedProgress) {
    return cachedProgress;
  }

  const storage = window.pillowfort?.storage;
  const localBestDist = safeLocalGet<number>('best_distance', 0);
  if (storage) {
    try {
      const [legacyHigh, rawProg] = await Promise.race([
        Promise.all([
          storage.get<number>('high_score', 0),
          storage.get<unknown>('progression_v1', null),
        ]),
        new Promise<[number, unknown]>((resolve) => setTimeout(() => resolve([0, null]), 650)),
      ]);
      cachedProgress = sanitizeProgress(rawProg, legacyHigh ?? 0, localBestDist);
      return cachedProgress;
    } catch {
      cachedProgress = sanitizeProgress(null);
      return cachedProgress;
    }
  }
  const legacyHigh = safeLocalGet<number>('high_score', 0);
  const rawProg = safeLocalGet<unknown>('progression_v1', null);
  cachedProgress = sanitizeProgress(rawProg, legacyHigh, localBestDist);
  return cachedProgress;
}

export async function saveProgress(progress: PlayerProgress): Promise<void> {
  const clean = sanitizeProgress(progress, progress.highScore, progress.bestDistance);
  cachedProgress = clean;

  if (ytPlayables.isInPlayablesEnv()) {
    if (cloudHydrationDone) {
      await flushCloudSaveString(buildCloudSaveString());
    }
    return;
  }

  safeLocalSet('high_score', clean.highScore);
  safeLocalSet('best_distance', clean.bestDistance);
  safeLocalSet('progression_v1', clean);

  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      await Promise.all([
        storage.set('high_score', clean.highScore),
        storage.set('progression_v1', clean),
      ]);
    } catch {
      // localStorage already updated above
    }
  }

  if (ytPlayables.isSdkPresent() && cloudHydrationDone) {
    await flushCloudSaveString(buildCloudSaveString());
  }
}

export function registerAutoSave(getProgress: () => PlayerProgress): () => void {
  if (ytPlayables.isInPlayablesEnv()) {
    return () => {};
  }
  const storage = window.pillowfort?.storage;
  if (storage?.onAutoSave) {
    return storage.onAutoSave(
      () => {
        const cur = getProgress();
        const clean = sanitizeProgress(cur, cur.highScore, cur.bestDistance);
        return {
          high_score: clean.highScore,
          progression_v1: clean,
        };
      },
      { intervalMs: 12000 }
    );
  }
  return () => {};
}

export function getTotalStars(progress: PlayerProgress): number {
  let sum = 0;
  for (const val of Object.values(progress.stars)) {
    sum += val;
  }
  return sum;
}
