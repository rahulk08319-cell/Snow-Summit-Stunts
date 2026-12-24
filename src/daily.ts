import { loadDailyState, saveDailyState, type StoredDailyState } from './platform';
import { ytPlayables } from './ytPlayables';

export type DailyObjectiveKind =
  | 'backflip'
  | 'rainbow_rail'
  | 'method_grab'
  | 'run_score'
  | 'slalom_gate'
  | 'perfect_landing'
  | 'big_spin'
  | 'rail_grind';

export interface DailyObjectiveState {
  id: string;
  kind: DailyObjectiveKind;
  title: string;
  shortTitle: string;
  target: number;
  progress: number;
  rewardShredPoints: number;
  completed: boolean;
  completedThisRun: boolean;
}

export interface DailyChallengeSnapshot {
  dateKey: string;
  displayDate: string;
  objectives: DailyObjectiveState[];
  completedCount: number;
  totalCount: number;
  allClearBonusAwarded: boolean;
  allClearBonusAmount: number;
  bonusEarnedThisRun: number;
}

interface DailyObjectiveTemplate {
  id: string;
  kind: DailyObjectiveKind;
  title: string;
  shortTitle: string;
  target: number;
  rewardShredPoints: number;
}

const DAILY_STORAGE_KEY = 'sss_daily_challenge_v1';
const ALL_CLEAR_BONUS = 500;

const OBJECTIVE_POOL: DailyObjectiveTemplate[] = [
  {
    id: 'backflip_3',
    kind: 'backflip',
    title: 'Land 3 Backflips',
    shortTitle: '3 Backflips',
    target: 3,
    rewardShredPoints: 600,
  },
  {
    id: 'rainbow_rail_1',
    kind: 'rainbow_rail',
    title: 'Grind a Rainbow Rail',
    shortTitle: 'Rainbow Rail',
    target: 1,
    rewardShredPoints: 550,
  },
  {
    id: 'method_grab_2',
    kind: 'method_grab',
    title: 'Pull 2 Method Grabs in one run',
    shortTitle: '2 Method Grabs',
    target: 2,
    rewardShredPoints: 500,
  },
  {
    id: 'run_score_15k',
    kind: 'run_score',
    title: 'Score 15,000+ in a single run',
    shortTitle: '15,000+ Score',
    target: 15000,
    rewardShredPoints: 750,
  },
  {
    id: 'slalom_gate_3',
    kind: 'slalom_gate',
    title: 'Pass 3 Neon Slalom Gates',
    shortTitle: '3 Slalom Gates',
    target: 3,
    rewardShredPoints: 500,
  },
  {
    id: 'perfect_land_3',
    kind: 'perfect_landing',
    title: 'Stomp 3 Perfect Landings',
    shortTitle: '3 Perfects',
    target: 3,
    rewardShredPoints: 550,
  },
  {
    id: 'big_spin_540',
    kind: 'big_spin',
    title: 'Land a 540°+ Spin',
    shortTitle: '540°+ Spin',
    target: 1,
    rewardShredPoints: 600,
  },
  {
    id: 'rail_grind_3',
    kind: 'rail_grind',
    title: 'Hit 3 Rail Grinds in one run',
    shortTitle: '3 Rail Grinds',
    target: 3,
    rewardShredPoints: 500,
  },
];

function getLocalDateKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DailyCompletionReward {
  objective: DailyObjectiveState;
  allClearTriggered: boolean;
  allClearBonus: number;
}

export class DailyChallengeSystem {
  private dateKey: string;
  private displayDate: string;
  private objectives: DailyObjectiveState[] = [];
  private allClearBonusAwarded = false;
  private bonusEarnedThisRun = 0;
  private memoryState: StoredDailyState | null = null;

  constructor() {
    const now = new Date();
    this.dateKey = getLocalDateKey(now);
    this.displayDate = ytPlayables.formatShortDate(now);
    this.initForToday();
  }

  public refreshLocale(): void {
    const now = new Date();
    const today = getLocalDateKey(now);
    if (today !== this.dateKey) {
      this.dateKey = today;
      this.initForToday();
    }
    this.displayDate = ytPlayables.formatShortDate(now);
  }

  private initForToday(): void {
    const seed = hashString(`snow_summit_daily_${this.dateKey}`);
    const rand = mulberry32(seed);
    const pool = [...OBJECTIVE_POOL];
    // Deterministic Fisher-Yates shuffle
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    const chosen = pool.slice(0, 3);
    const stored = this.loadStored();
    const completedSet = new Set<string>(stored && stored.dateKey === this.dateKey ? stored.completedIds : []);
    this.allClearBonusAwarded = Boolean(stored && stored.dateKey === this.dateKey && stored.allClearBonusAwarded);

    this.objectives = chosen.map((tpl) => {
      const done = completedSet.has(tpl.id);
      return {
        ...tpl,
        progress: done ? tpl.target : 0,
        completed: done,
        completedThisRun: false,
      };
    });
  }

  private loadStored(): StoredDailyState | null {
    if (ytPlayables.isInPlayablesEnv()) {
      return this.memoryState;
    }
    try {
      const raw = window.localStorage.getItem(DAILY_STORAGE_KEY);
      if (!raw) return this.memoryState;
      const parsed = JSON.parse(raw) as StoredDailyState;
      if (!parsed || typeof parsed.dateKey !== 'string' || !Array.isArray(parsed.completedIds)) {
        return this.memoryState;
      }
      this.memoryState = parsed;
      return parsed;
    } catch {
      return this.memoryState;
    }
  }

  private saveStored(): void {
    const payload: StoredDailyState = {
      dateKey: this.dateKey,
      completedIds: this.objectives.filter((o) => o.completed).map((o) => o.id),
      allClearBonusAwarded: this.allClearBonusAwarded,
    };
    this.memoryState = payload;

    if (!ytPlayables.isInPlayablesEnv()) {
      try {
        window.localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore storage quota / sandbox restrictions
      }
    }
    void saveDailyState(payload);
  }

  public async hydrateFromPlatform(): Promise<void> {
    try {
      const raw = await loadDailyState();
      if (raw && raw.dateKey === this.dateKey && Array.isArray(raw.completedIds)) {
        this.memoryState = raw;
        const set = new Set(raw.completedIds);
        for (const obj of this.objectives) {
          if (set.has(obj.id)) {
            obj.completed = true;
            obj.progress = obj.target;
          }
        }
        if (raw.allClearBonusAwarded) {
          this.allClearBonusAwarded = true;
        }
        if (!ytPlayables.isInPlayablesEnv()) {
          try {
            window.localStorage.setItem(DAILY_STORAGE_KEY, JSON.stringify(raw));
          } catch {
            // Ignore
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  public getDailySlopeSeed(): number {
    return (hashString(`daily_slope_${this.dateKey}`) % 89000) + 10000;
  }

  public startRun(): void {
    const now = new Date();
    const today = getLocalDateKey(now);
    if (today !== this.dateKey) {
      this.dateKey = today;
      this.initForToday();
    }
    this.displayDate = ytPlayables.formatShortDate(now);
    this.bonusEarnedThisRun = 0;
    for (const obj of this.objectives) {
      obj.completedThisRun = false;
      if (!obj.completed) {
        obj.progress = 0;
      }
    }
  }

  public recordProgress(kind: DailyObjectiveKind, amount: number, isAbsolute = false): DailyCompletionReward[] {
    if (amount <= 0) return [];
    const rewards: DailyCompletionReward[] = [];
    let changed = false;

    for (const obj of this.objectives) {
      if (obj.kind !== kind || obj.completed) continue;
      const next = isAbsolute ? Math.max(obj.progress, Math.floor(amount)) : obj.progress + Math.floor(amount);
      if (next !== obj.progress) {
        obj.progress = Math.min(obj.target, next);
        changed = true;
      }
      if (obj.progress >= obj.target) {
        obj.completed = true;
        obj.completedThisRun = true;
        this.bonusEarnedThisRun += obj.rewardShredPoints;

        const allDone = this.objectives.every((o) => o.completed);
        let allClearTriggered = false;
        let allClearBonus = 0;
        if (allDone && !this.allClearBonusAwarded) {
          this.allClearBonusAwarded = true;
          allClearTriggered = true;
          allClearBonus = ALL_CLEAR_BONUS;
          this.bonusEarnedThisRun += ALL_CLEAR_BONUS;
        }
        rewards.push({
          objective: { ...obj },
          allClearTriggered,
          allClearBonus,
        });
      }
    }

    if (changed || rewards.length > 0) {
      this.saveStored();
    }
    return rewards;
  }

  public getSnapshot(): DailyChallengeSnapshot {
    const completedCount = this.objectives.filter((o) => o.completed).length;
    return {
      dateKey: this.dateKey,
      displayDate: this.displayDate,
      objectives: this.objectives.map((o) => ({ ...o })),
      completedCount,
      totalCount: this.objectives.length,
      allClearBonusAwarded: this.allClearBonusAwarded,
      allClearBonusAmount: ALL_CLEAR_BONUS,
      bonusEarnedThisRun: this.bonusEarnedThisRun,
    };
  }
}
