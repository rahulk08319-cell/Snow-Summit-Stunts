import { WeatherVariantId } from './types';

export interface WeatherVariantConfig {
  id: WeatherVariantId;
  name: string;
  shortName: string;
  icon: string;
  accentHex: string;
  // Snow particle overrides
  snowActiveRatio: number; // 0..1 fraction of max flakes rendered
  snowOpacity: number;
  snowFlakeScale: number;
  snowFallSpeed: number;
  snowWindX: number;
  snowWindZ: number;
  snowTurbulence: number;
  snowColorHex: number;
  // Wind audio baseline
  ambientWindBoost: number;
  // Atmosphere overrides (optional hex/multiplier blending over zone palette)
  fogDensityMult: number;
  fogColorOverride?: number;
  fogBlend?: number;
  zenithOverride?: number;
  midOverride?: number;
  horizonOverride?: number;
  skyBlend?: number;
  sunColorOverride?: number;
  sunIntensityMult: number;
  sunElevationOverride?: number;
  sunAzimuthOverride?: number;
  hemiSkyOverride?: number;
  hemiGroundOverride?: number;
  hemiBlend?: number;
  hemiIntensityMult: number;
  auroraMult: number;
  isNight?: boolean;
}

export const WEATHER_VARIANTS: WeatherVariantConfig[] = [
  {
    id: 'clear',
    name: 'Daytime (Clear Alpine)',
    shortName: 'Daytime',
    icon: '☀',
    accentHex: '#38bdf8',
    snowActiveRatio: 0.34,
    snowOpacity: 0.48,
    snowFlakeScale: 1.0,
    snowFallSpeed: 1.0,
    snowWindX: 0.45,
    snowWindZ: 0.2,
    snowTurbulence: 1.0,
    snowColorHex: 0xf4fcff,
    ambientWindBoost: 0.0,
    fogDensityMult: 0.92,
    sunIntensityMult: 1.05,
    hemiIntensityMult: 1.02,
    auroraMult: 1.0,
  },
  {
    id: 'heavy_snow',
    name: 'Heavy Snowfall',
    shortName: 'Heavy Snow',
    icon: '❄',
    accentHex: '#7dd3fc',
    snowActiveRatio: 0.82,
    snowOpacity: 0.88,
    snowFlakeScale: 1.38,
    snowFallSpeed: 1.55,
    snowWindX: 2.6,
    snowWindZ: 0.9,
    snowTurbulence: 1.55,
    snowColorHex: 0xf0f8ff,
    ambientWindBoost: 0.22,
    fogDensityMult: 1.95,
    fogColorOverride: 0xc8dce8,
    fogBlend: 0.65,
    zenithOverride: 0x5d7a96,
    midOverride: 0x8ea9c2,
    horizonOverride: 0xd6e6f2,
    skyBlend: 0.72,
    sunColorOverride: 0xe6f2ff,
    sunIntensityMult: 0.64,
    hemiSkyOverride: 0xdbeeff,
    hemiGroundOverride: 0x6a849e,
    hemiBlend: 0.65,
    hemiIntensityMult: 1.08,
    auroraMult: 0.2,
  },
  {
    id: 'blizzard',
    name: 'Blizzard Whiteout',
    shortName: 'Blizzard',
    icon: '🌨',
    accentHex: '#a5f3fc',
    snowActiveRatio: 1.0,
    snowOpacity: 0.98,
    snowFlakeScale: 1.68,
    snowFallSpeed: 2.5,
    snowWindX: 14.8,
    snowWindZ: 6.2,
    snowTurbulence: 3.25,
    snowColorHex: 0xf2f9ff,
    ambientWindBoost: 0.72,
    fogDensityMult: 4.15,
    fogColorOverride: 0xd2e3f0,
    fogBlend: 0.94,
    zenithOverride: 0x4d6780,
    midOverride: 0x8ba6bf,
    horizonOverride: 0xdbe9f4,
    skyBlend: 0.94,
    sunColorOverride: 0xd8eaf8,
    sunIntensityMult: 0.36,
    hemiSkyOverride: 0xd9ecfa,
    hemiGroundOverride: 0x6c87a1,
    hemiBlend: 0.88,
    hemiIntensityMult: 1.24,
    auroraMult: 0.0,
  },
  {
    id: 'golden_hour',
    name: 'Sunset Alpine',
    shortName: 'Sunset',
    icon: '🌅',
    accentHex: '#fb923c',
    snowActiveRatio: 0.44,
    snowOpacity: 0.58,
    snowFlakeScale: 1.12,
    snowFallSpeed: 0.86,
    snowWindX: 1.05,
    snowWindZ: 0.35,
    snowTurbulence: 0.95,
    snowColorHex: 0xffe4bc,
    ambientWindBoost: 0.08,
    fogDensityMult: 1.18,
    fogColorOverride: 0xf0a672,
    fogBlend: 0.9,
    zenithOverride: 0x162259,
    midOverride: 0xe65c3e,
    horizonOverride: 0xffba54,
    skyBlend: 0.95,
    sunColorOverride: 0xffa442,
    sunIntensityMult: 1.26,
    sunElevationOverride: 0.13,
    sunAzimuthOverride: 0.42,
    hemiSkyOverride: 0xffcfa0,
    hemiGroundOverride: 0x524570,
    hemiBlend: 0.9,
    hemiIntensityMult: 0.96,
    auroraMult: 0.0,
  },
  {
    id: 'night_run',
    name: 'Starry Night Run',
    shortName: 'Starry Night',
    icon: '🌙',
    accentHex: '#a78bfa',
    isNight: true,
    snowActiveRatio: 0.38,
    snowOpacity: 0.56,
    snowFlakeScale: 1.05,
    snowFallSpeed: 0.92,
    snowWindX: 0.65,
    snowWindZ: 0.25,
    snowTurbulence: 1.05,
    snowColorHex: 0xcce4ff,
    ambientWindBoost: 0.1,
    fogDensityMult: 1.24,
    fogColorOverride: 0x0f1f3f,
    fogBlend: 0.93,
    zenithOverride: 0x020612,
    midOverride: 0x0a1738,
    horizonOverride: 0x1c3264,
    skyBlend: 0.96,
    sunColorOverride: 0xb8dcff,
    sunIntensityMult: 0.58,
    sunElevationOverride: 0.5,
    sunAzimuthOverride: -0.34,
    hemiSkyOverride: 0x6ea6f0,
    hemiGroundOverride: 0x18294a,
    hemiBlend: 0.94,
    hemiIntensityMult: 0.64,
    auroraMult: 0.55,
  },
];

export function getWeatherConfig(id: WeatherVariantId): WeatherVariantConfig {
  return WEATHER_VARIANTS.find((w) => w.id === id) || WEATHER_VARIANTS[0];
}

export interface ZonePalette {
  id: string;
  name: string;
  zenithColor: number;
  midColor: number;
  horizonColor: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunElevation: number; // radians
  sunAzimuth: number;   // radians
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  auroraStrength: number; // 0..1
  snowfallIntensity: number; // 0.3..1.4
  accentHex: string;
}

export interface LevelConfig {
  level: number;
  name: string;
  zoneIndex: number;
  zone: ZonePalette;
  lengthMeters: number;
  baseSpeed: number;
  maxSpeed: number;
  slopeGrade: number;
  targetScore: number;
  star2Score: number;
  star3Score: number;
  perfectYawTol: number;
  cleanYawTol: number;
  perfectPitchTol: number;
  cleanPitchTol: number;
  obstacleDensity: number; // 0..1 (log jams, snow mounds, rocks, pine clusters)
  iceDensity: number;      // 0..1 (glistening ice patches)
  avalancheSpeedRatio: number;     // fraction of baseSpeed for chasing avalanche
  avalancheStartGap: number;       // initial head start in meters
  avalancheWarningDist: number;    // distance in meters where proximity warning activates
  avalancheRubberbandGap: number;  // max gap before gentle catch-up kicks in
  avalancheProgressSurge: number;  // extra speed surge toward the finish gate
  rampSpacing: number;
  rampHeightBoost: number;
  railChance: number;
  halfpipeEvery: number;   // every Nth feature slot
  seed: number;
}

export const TOTAL_LEVELS = 55;

export interface DifficultyMeta {
  tier: number;
  label: string;
  badgeColor: string;
}

export const ZONE_DIFFICULTIES: DifficultyMeta[] = [
  { tier: 1, label: 'NOVICE', badgeColor: '#38bdf8' },
  { tier: 2, label: 'PRO', badgeColor: '#22d3ee' },
  { tier: 3, label: 'EXPERT', badgeColor: '#fb923c' },
  { tier: 4, label: 'EXTREME', badgeColor: '#818cf8' },
  { tier: 5, label: 'APEX LEGEND', badgeColor: '#2ee59d' },
];

export function getZoneDifficulty(zoneIndex: number): DifficultyMeta {
  const idx = Math.max(0, Math.min(ZONE_DIFFICULTIES.length - 1, Math.floor(zoneIndex)));
  return ZONE_DIFFICULTIES[idx];
}

export const ZONES: ZonePalette[] = [
  {
    id: 'sunrise_meadows',
    name: 'Sunrise Meadows',
    zenithColor: 0x0f56c8,
    midColor: 0x4db8ff,
    horizonColor: 0xffdfc0,
    fogColor: 0xc2e6ff,
    fogDensity: 0.0023,
    sunColor: 0xfff5df,
    sunIntensity: 3.1,
    sunElevation: 0.44,
    sunAzimuth: 0.58,
    hemiSky: 0xdff4ff,
    hemiGround: 0x4b79ab,
    hemiIntensity: 1.38,
    auroraStrength: 0.0,
    snowfallIntensity: 0.45,
    accentHex: '#38bdf8',
  },
  {
    id: 'glacier_ridge',
    name: 'Glacier Ridge',
    zenithColor: 0x093ea8,
    midColor: 0x2ba4f0,
    horizonColor: 0xdaf4ff,
    fogColor: 0xaad9f8,
    fogDensity: 0.0026,
    sunColor: 0xfffaf0,
    sunIntensity: 3.3,
    sunElevation: 0.52,
    sunAzimuth: 0.42,
    hemiSky: 0xcceeff,
    hemiGround: 0x4b7ea8,
    hemiIntensity: 1.6,
    auroraStrength: 0.0,
    snowfallIntensity: 0.72,
    accentHex: '#22d3ee',
  },
  {
    id: 'alpine_sunset',
    name: 'Alpine Sunset',
    zenithColor: 0x1b377a,
    midColor: 0xd96e52,
    horizonColor: 0xffb86b,
    fogColor: 0xf2bda0,
    fogDensity: 0.0038,
    sunColor: 0xffc785,
    sunIntensity: 3.25,
    sunElevation: 0.24,
    sunAzimuth: 0.28,
    hemiSky: 0xffd7b8,
    hemiGround: 0x595e82,
    hemiIntensity: 1.48,
    auroraStrength: 0.0,
    snowfallIntensity: 0.65,
    accentHex: '#fb923c',
  },
  {
    id: 'cobalt_twilight',
    name: 'Cobalt Twilight',
    zenithColor: 0x0b1742,
    midColor: 0x1e4b8f,
    horizonColor: 0x7bc2e8,
    fogColor: 0x5a88bd,
    fogDensity: 0.0042,
    sunColor: 0xcbe8ff,
    sunIntensity: 2.65,
    sunElevation: 0.34,
    sunAzimuth: -0.45,
    hemiSky: 0x99ccff,
    hemiGround: 0x2e4570,
    hemiIntensity: 1.55,
    auroraStrength: 0.35,
    snowfallIntensity: 0.95,
    accentHex: '#818cf8',
  },
  {
    id: 'summit_aurora',
    name: 'Summit Aurora',
    zenithColor: 0x06102b,
    midColor: 0x113668,
    horizonColor: 0x5ae2d4,
    fogColor: 0x4580a8,
    fogDensity: 0.0041,
    sunColor: 0xd6fff9,
    sunIntensity: 2.75,
    sunElevation: 0.38,
    sunAzimuth: -0.25,
    hemiSky: 0x9ef7ea,
    hemiGround: 0x2a4569,
    hemiIntensity: 1.62,
    auroraStrength: 0.92,
    snowfallIntensity: 1.2,
    accentHex: '#2ee59d',
  },
];

const LEVEL_NAMES: string[] = [
  // Zone 1: Sunrise Meadows (1-11)
  'First Powder', 'Morning Crest', 'Pine Alley', 'Sunbeam Kicker', 'Valley Glide',
  'Timber Line', 'Frosty Bowl', 'Bluebird Drop', 'Meadow Rail', 'Crisp Carver', 'Meadow Finale',
  // Zone 2: Glacier Ridge (12-22)
  'Glacier Gate', 'Ice Shelf', 'Crystal Chute', 'Frostbite Gap', 'Blue Crevasse',
  'Shatter Ridge', 'Glacier Pipe', 'Frozen Spine', 'Hailstorm Run', 'Avalanche Rim', 'Glacier Crown',
  // Zone 3: Alpine Sunset (23-33)
  'Golden Descent', 'Amber Lip', 'Crimson Bowl', 'Dusk Halfpipe', 'Alpenglow',
  'Copper Rail', 'Sunset Canyon', 'Blaze Kicker', 'Horizon Drop', 'Ember Peak', 'Sunset Summit',
  // Zone 4: Cobalt Twilight (34-44)
  'Starlight Entry', 'Indigo Chute', 'Midnight Rail', 'Moonlit Pipe', 'Cobalt Spine',
  'Frost Nova', 'Deep Freeze', 'Shadow Slalom', 'Sapphire Air', 'Polar Rush', 'Twilight Crown',
  // Zone 5: Summit Aurora (45-55)
  'Aurora Gate', 'Emerald Drift', 'Northern Arc', 'Borealis Pipe', 'Glacial Apex',
  'Skyline Drop', 'Prism Ridge', 'Zero Gravity', 'Summit Fury', 'Everfrost Gauntlet', 'Apex Legend 55',
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function getLevelConfig(levelNum: number): LevelConfig {
  const level = Math.max(1, Math.min(TOTAL_LEVELS, Math.floor(levelNum)));
  const t = (level - 1) / (TOTAL_LEVELS - 1); // 0..1 progression
  const zoneIndex = Math.min(ZONES.length - 1, Math.floor((level - 1) / 11));
  const zone = ZONES[zoneIndex];

  // Progressive run length: 420m on Level 1 -> 1340m on Level 55 (~17s to ~35s)
  const lengthMeters = Math.round(lerp(420, 1340, Math.pow(t, 0.92)) / 10) * 10;

  // Faster slope speed & steeper terrain each level
  const baseSpeed = Math.round(lerp(23.5, 36.5, t) * 10) / 10;
  const maxSpeed = Math.round(lerp(31.5, 46.5, t) * 10) / 10;
  const slopeGrade = lerp(0.245, 0.345, t);

  // Target score scales smoothly with level length, feature density, and skill expectations
  const rawTarget = 750 + (level - 1) * 320 + Math.pow(level - 1, 1.48) * 34;
  const targetScore = Math.round(rawTarget / 50) * 50;
  const star2Score = Math.round((targetScore * 1.55) / 50) * 50;
  const star3Score = Math.round((targetScore * 2.25) / 50) * 50;

  // Tighter landing windows at higher levels (still fair and readable)
  const perfectYawTol = Math.round(lerp(28, 15, t));
  const cleanYawTol = Math.round(lerp(54, 31, t));
  const perfectPitchTol = Math.round(lerp(38, 22, t));
  const cleanPitchTol = Math.round(lerp(62, 36, t));

  // Backcountry obstacles (log jams, snow mounds, rocks, pines) start gentle on Level 1 and scale smoothly
  const obstacleDensity = Math.min(1, lerp(0.16, 1.0, Math.pow(t, 0.88)));
  const iceDensity = level <= 2 ? 0 : Math.min(1, lerp(0.1, 0.95, (level - 3) / (TOTAL_LEVELS - 3)));

  // Balanced avalanche tension across all 55 levels:
  // Early levels give a forgiving 42m head start & slower chase (~81% speed);
  // Late levels tighten to a thrilling 22m gap & relentless ~97.5% chase speed.
  const avalancheSpeedRatio = Math.round(lerp(0.81, 0.975, Math.pow(t, 1.35)) * 1000) / 1000;
  const avalancheStartGap = Math.round(lerp(42, 22, Math.pow(t, 0.85)));
  const avalancheWarningDist = Math.round(lerp(36, 26, Math.pow(t, 0.85)));
  const avalancheRubberbandGap = Math.round(lerp(48, 25, Math.pow(t, 0.9)));
  const avalancheProgressSurge = Math.round(lerp(1.1, 3.2, Math.pow(t, 1.2)) * 100) / 100;

  // Ramp spacing tightens slightly & ramps get bigger for epic combos
  const rampSpacing = lerp(86, 68, t);
  const rampHeightBoost = lerp(0, 1.15, t);
  const railChance = lerp(0.75, 0.98, t);
  const halfpipeEvery = level < 5 ? 4 : level < 25 ? 3 : 2;

  return {
    level,
    name: LEVEL_NAMES[level - 1] || `Summit Stage ${level}`,
    zoneIndex,
    zone,
    lengthMeters,
    baseSpeed,
    maxSpeed,
    slopeGrade,
    targetScore,
    star2Score,
    star3Score,
    perfectYawTol,
    cleanYawTol,
    perfectPitchTol,
    cleanPitchTol,
    obstacleDensity,
    iceDensity,
    avalancheSpeedRatio,
    avalancheStartGap,
    avalancheWarningDist,
    avalancheRubberbandGap,
    avalancheProgressSurge,
    rampSpacing,
    rampHeightBoost,
    railChance,
    halfpipeEvery,
    seed: level * 7919 + 1337,
  };
}

export function calculateStars(score: number, cfg: LevelConfig): number {
  if (score >= cfg.star3Score) return 3;
  if (score >= cfg.star2Score) return 2;
  if (score >= cfg.targetScore) return 1;
  return 0;
}

/**
 * Generates an escalating backcountry difficulty curve for Endless Runner mode
 * based on distance traveled in meters (0m -> 3,500m+ smooth ramp).
 */
export function getEndlessConfig(distanceMeters: number, seed = 9001): LevelConfig {
  const d = Math.max(0, distanceMeters);
  const t = Math.min(1, d / 3200);
  const extraT = Math.min(0.45, Math.max(0, (d - 3200) / 5000));
  const zoneIndex = Math.floor(d / 950) % ZONES.length;
  const zone = ZONES[zoneIndex];

  const baseSpeed = Math.round((lerp(24.5, 37.5, Math.pow(t, 0.85)) + extraT * 4.0) * 10) / 10;
  const maxSpeed = Math.round((lerp(33.5, 48.0, Math.pow(t, 0.85)) + extraT * 5.0) * 10) / 10;
  const slopeGrade = 0.275; // Constant smooth slope grade so streaming chunks never kink vertically

  const obstacleDensity = Math.min(0.98, lerp(0.18, 0.94, Math.pow(t, 0.82)) + extraT * 0.08);
  const iceDensity = d < 220 ? 0 : Math.min(0.92, lerp(0.12, 0.88, Math.min(1, (d - 220) / 2600)));

  const avalancheSpeedRatio = Math.round(lerp(0.83, 0.972, Math.pow(t, 1.15)) * 1000) / 1000;
  const avalancheStartGap = 40;
  const avalancheWarningDist = Math.round(lerp(36, 26, t));
  const avalancheRubberbandGap = Math.round(lerp(46, 24, Math.pow(t, 0.9)));
  const avalancheProgressSurge = Math.round(lerp(0.6, 2.8, t) * 100) / 100;

  const rampSpacing = lerp(80, 60, t);
  const rampHeightBoost = lerp(0.15, 1.25, t);
  const railChance = lerp(0.92, 1.0, t);
  const halfpipeEvery = d < 400 ? 3 : 2;

  return {
    level: 0,
    name: 'Endless Summit',
    zoneIndex,
    zone,
    lengthMeters: Number.POSITIVE_INFINITY,
    baseSpeed,
    maxSpeed,
    slopeGrade,
    targetScore: 0,
    star2Score: 0,
    star3Score: 0,
    perfectYawTol: Math.round(lerp(26, 16, t)),
    cleanYawTol: Math.round(lerp(52, 33, t)),
    perfectPitchTol: Math.round(lerp(36, 23, t)),
    cleanPitchTol: Math.round(lerp(60, 38, t)),
    obstacleDensity,
    iceDensity,
    avalancheSpeedRatio,
    avalancheStartGap,
    avalancheWarningDist,
    avalancheRubberbandGap,
    avalancheProgressSurge,
    rampSpacing,
    rampHeightBoost,
    railChance,
    halfpipeEvery,
    seed,
  };
}

/**
 * Generates the dedicated Halfpipe Jam superpipe contest configuration.
 */
export function getHalfpipeJamConfig(seed = 7777): LevelConfig {
  return {
    level: 0,
    name: 'Halfpipe Jam',
    zoneIndex: 1,
    zone: ZONES[1], // Crisp Glacier Ridge alpine stadium palette
    lengthMeters: Number.POSITIVE_INFINITY,
    baseSpeed: 28.5,
    maxSpeed: 39.5,
    slopeGrade: 0.24,
    targetScore: 0,
    star2Score: 0,
    star3Score: 0,
    perfectYawTol: 26,
    cleanYawTol: 52,
    perfectPitchTol: 36,
    cleanPitchTol: 60,
    obstacleDensity: 0,
    iceDensity: 0,
    avalancheSpeedRatio: 0,
    avalancheStartGap: 999,
    avalancheWarningDist: 30,
    avalancheRubberbandGap: 999,
    avalancheProgressSurge: 0,
    rampSpacing: 999,
    rampHeightBoost: 1.2,
    railChance: 0,
    halfpipeEvery: 1,
    seed,
  };
}

/**
 * Generates an intense, steep downhill Avalanche Chase configuration
 * with treacherous cliffs, big drops, high speeds, and a relentless snow wall.
 */
export function getAvalancheChaseConfig(distanceMeters: number, seed = 8848): LevelConfig {
  const d = Math.max(0, distanceMeters);
  const t = Math.min(1, d / 2600);
  const extraT = Math.min(0.45, Math.max(0, (d - 2600) / 4000));
  const chaseZones = [1, 3, 4]; // Glacier Ridge -> Cobalt Twilight -> Summit Aurora
  const zoneIndex = chaseZones[Math.floor(d / 850) % chaseZones.length];
  const zone = ZONES[zoneIndex];

  const baseSpeed = Math.round((lerp(29.5, 43.0, Math.pow(t, 0.8)) + extraT * 4.5) * 10) / 10;
  const maxSpeed = Math.round((lerp(40.0, 54.5, Math.pow(t, 0.8)) + extraT * 5.5) * 10) / 10;
  const slopeGrade = 0.355; // Steep alpine cliffside descent

  const obstacleDensity = Math.min(0.96, lerp(0.38, 0.94, Math.pow(t, 0.78)) + extraT * 0.05);
  const iceDensity = Math.min(0.95, lerp(0.3, 0.92, t));

  // Tuned roaring snow wall: relentless pressure with fair elastic rubber-banding
  const avalancheSpeedRatio = Math.round(lerp(0.925, 0.985, Math.pow(t, 0.95)) * 1000) / 1000;
  const avalancheStartGap = 24;
  const avalancheWarningDist = 32;
  const avalancheRubberbandGap = Math.round(lerp(24, 15, Math.pow(t, 0.85)));
  const avalancheProgressSurge = Math.round(lerp(1.4, 3.4, t) * 100) / 100;

  const rampSpacing = lerp(66, 50, t);
  const rampHeightBoost = lerp(0.55, 1.5, t);
  const railChance = 0.96;
  const halfpipeEvery = 99; // Keep focus on treacherous cliff drops, kickers, and urban rails

  return {
    level: 0,
    name: 'Avalanche Chase',
    zoneIndex,
    zone,
    lengthMeters: Number.POSITIVE_INFINITY,
    baseSpeed,
    maxSpeed,
    slopeGrade,
    targetScore: 0,
    star2Score: 0,
    star3Score: 0,
    perfectYawTol: Math.round(lerp(24, 15, t)),
    cleanYawTol: Math.round(lerp(48, 30, t)),
    perfectPitchTol: Math.round(lerp(34, 22, t)),
    cleanPitchTol: Math.round(lerp(56, 35, t)),
    obstacleDensity,
    iceDensity,
    avalancheSpeedRatio,
    avalancheStartGap,
    avalancheWarningDist,
    avalancheRubberbandGap,
    avalancheProgressSurge,
    rampSpacing,
    rampHeightBoost,
    railChance,
    halfpipeEvery,
    seed,
  };
}
