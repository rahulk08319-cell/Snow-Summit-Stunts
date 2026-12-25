import EventEmitter from 'eventemitter3';
import { BOARD_CATALOG, DEFAULT_GARAGE_STATE, LED_CATALOG, OUTFIT_CATALOG } from './garage';
import { getLevelConfig, getZoneDifficulty, TOTAL_LEVELS, WEATHER_VARIANTS, ZONES } from './levels';
import { PHOTO_FILTERS } from './photomode';
import { DEFAULT_PROGRESS } from './platform';
import { ytPlayables } from './ytPlayables';
import {
  CalloutEvent,
  GameEvents,
  GameMode,
  GameScreen,
  GarageCategory,
  HudSnapshot,
  JudgeScoreEvent,
  PhotoFilterId,
  PlayerProgress,
  RadioStationId,
  TrickPopupEvent,
  WeatherVariantId,
} from './types';

export class HudController {
  private hudTop = document.getElementById('hud-top')!;
  private hudBottom = document.getElementById('hud-bottom')!;
  private hudLevelBadge = document.getElementById('hud-level-badge')!;
  private hudProgressFill = document.getElementById('hud-progress-fill')!;
  private hudDistLabel = document.getElementById('hud-dist-label')!;
  private hudScoreLabel = document.getElementById('hud-score-label')!;
  private hudScore = document.getElementById('hud-score')!;
  private hudTarget = document.getElementById('hud-target')!;
  private hudScorePill = document.getElementById('hud-score-pill')!;
  private streakPill = document.getElementById('streak-pill')!;
  private trickBanner = document.getElementById('trick-banner')!;
  private comboMultBadge = document.getElementById('combo-multiplier-badge')!;
  private comboMultNum = document.getElementById('combo-mult-num')!;
  private comboMultLabel = document.getElementById('combo-mult-label')!;
  private trickPopupFeed = document.getElementById('trick-popup-feed')!;
  private comboChain = document.getElementById('combo-chain')!;
  private alignGauge = document.getElementById('align-gauge')!;
  private alignNeedle = document.getElementById('align-needle')!;
  private speedLines = document.getElementById('speed-lines')!;
  private frostVignette = document.getElementById('frost-vignette');
  private slowmoVignette = document.getElementById('slowmo-vignette')!;
  private cinemaBars = document.getElementById('cinema-bars');
  private avalanchePulse = document.getElementById('avalanche-pulse')!;
  private hudAvalancheBar = document.getElementById('hud-avalanche-bar')!;
  private hudAvalancheTag = document.getElementById('hud-avalanche-tag')!;
  private hudAvalancheFill = document.getElementById('hud-avalanche-fill')!;
  private hudAvalancheDist = document.getElementById('hud-avalanche-dist')!;
  private hudGhostBar = document.getElementById('hud-ghost-bar');
  private hudGhostTag = document.getElementById('hud-ghost-tag');
  private hudGhostGap = document.getElementById('hud-ghost-gap');
  private hudGhostTarget = document.getElementById('hud-ghost-target');
  private hudHalfpipeBar = document.getElementById('hud-halfpipe-bar');
  private hudHpTag = document.getElementById('hud-hp-tag');
  private hudHpAir = document.getElementById('hud-hp-air');
  private hudHpHits = document.getElementById('hud-hp-hits');
  private judgeScorePopup = document.getElementById('judge-score-popup');
  private jsNum = document.getElementById('js-num');
  private jsVerdict = document.getElementById('js-verdict');
  private jsReaction = document.getElementById('js-reaction');
  private jsMeta = document.getElementById('js-meta');
  private flarePill = document.getElementById('flare-pill');
  private challengePill = document.getElementById('stunt-challenge-pill');
  private challengeBadge = document.getElementById('stunt-challenge-badge');
  private challengePrompt = document.getElementById('stunt-challenge-prompt');
  private challengeMeta = document.getElementById('stunt-challenge-meta');
  private challengeFill = document.getElementById('stunt-challenge-fill');
  private actionBtn = document.getElementById('action-btn') as HTMLButtonElement;
  private liveHint = document.getElementById('live-hint')!;
  private grabBar = document.getElementById('grab-bar');
  private grabIndyBtn = document.getElementById('grab-indy');
  private grabMelonBtn = document.getElementById('grab-melon');
  private grabMethodBtn = document.getElementById('grab-method');
  private grabStalefishBtn = document.getElementById('grab-stalefish');
  private grabJapanBtn = document.getElementById('grab-japan');

  private titleOverlay = document.getElementById('title-overlay')!;
  private titleKicker = document.getElementById('title-kicker')!;
  private titleStars = document.getElementById('title-stars')!;
  private titleControlsCopy = document.getElementById('title-controls-copy')!;
  private btnModeEndless = document.getElementById('mode-toggle-endless') as HTMLButtonElement;
  private btnModeLevels = document.getElementById('mode-toggle-levels') as HTMLButtonElement;
  private btnModeAvalanche = document.getElementById('mode-toggle-avalanche') as HTMLButtonElement | null;
  private btnModeGhost = document.getElementById('mode-toggle-ghost') as HTMLButtonElement | null;
  private btnModeHalfpipe = document.getElementById('mode-toggle-halfpipe') as HTMLButtonElement | null;
  private btnModeDaily = document.getElementById('mode-toggle-daily') as HTMLButtonElement | null;
  private modeLevelsSub = document.getElementById('mode-levels-sub');
  private modeEndlessSub = document.getElementById('mode-endless-sub');
  private modeAvalancheSub = document.getElementById('mode-avalanche-sub');
  private modeGhostSub = document.getElementById('mode-ghost-sub');
  private modeHalfpipeSub = document.getElementById('mode-halfpipe-sub');
  private modeDailySub = document.getElementById('mode-daily-sub');
  private dailyTitleList = document.getElementById('daily-title-list');
  private hudDailyTracker = document.getElementById('hud-daily-tracker');
  private lastDailyHudKey = '';
  private lastDailyTitleKey = '';
  private titleWeatherBar = document.getElementById('title-weather-bar');
  private titleStageName = document.getElementById('tsc-stage');
  private titleStageTier = document.getElementById('tsc-tier');
  private titleStageMeta = document.getElementById('tsc-meta');
  private btnStart = document.getElementById('btn-start') as HTMLButtonElement;
  private btnOpenGarage = document.getElementById('btn-open-garage') as HTMLButtonElement | null;
  private btnTitleLevels = document.getElementById('btn-title-levels') as HTMLButtonElement;

  // Victory Podium Overlay DOM
  private podiumOverlay = document.getElementById('podium-overlay');
  private podiumMedalBadge = document.getElementById('podium-medal-badge');
  private podiumSubTag = document.getElementById('podium-sub-tag');
  private podiumScoreVal = document.getElementById('podium-score-val');
  private podiumShredPill = document.getElementById('podium-shred-pill');
  private podiumStat1Label = document.getElementById('podium-stat1-label');
  private podiumStat1Val = document.getElementById('podium-stat1-val');
  private podiumStat2Label = document.getElementById('podium-stat2-label');
  private podiumStat2Val = document.getElementById('podium-stat2-val');
  private btnPodiumPlayAgain = document.getElementById('btn-podium-play-again') as HTMLButtonElement | null;
  private btnPodiumDoubleShred = document.getElementById('btn-podium-double-shred') as HTMLButtonElement | null;
  private btnPodiumReplay = document.getElementById('btn-podium-replay') as HTMLButtonElement | null;
  private btnPodiumGarage = document.getElementById('btn-podium-garage') as HTMLButtonElement | null;
  private btnPodiumMenu = document.getElementById('btn-podium-menu') as HTMLButtonElement | null;
  private podiumAdNotice = document.getElementById('podium-ad-notice');

  private gameoverOverlay = document.getElementById('gameover-overlay')!;
  private summaryKicker = document.getElementById('summary-kicker')!;
  private summaryTitle = document.getElementById('summary-title')!;
  private summaryStars = document.getElementById('summary-stars')!;
  private summaryScore = document.getElementById('summary-score')!;
  private summaryTargetNote = document.getElementById('summary-target-note')!;
  private summaryShredEarned = document.getElementById('summary-shred-earned');
  private newBestTag = document.getElementById('new-best-tag')!;
  private statBestCombo = document.getElementById('stat-best-combo')!;
  private statStomped = document.getElementById('stat-stomped')!;
  private statPerfect = document.getElementById('stat-perfect')!;
  private statMaxAir = document.getElementById('stat-max-air')!;
  private btnNextLevel = document.getElementById('btn-next-level') as HTMLButtonElement;
  private btnRewardRevive = document.getElementById('btn-reward-revive') as HTMLButtonElement | null;
  private btnSummaryDoubleShred = document.getElementById('btn-summary-double-shred') as HTMLButtonElement | null;
  private btnWatchReplay = document.getElementById('btn-watch-replay') as HTMLButtonElement | null;
  private btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
  private btnSummaryGarage = document.getElementById('btn-summary-garage') as HTMLButtonElement | null;
  private btnSummaryLevels = document.getElementById('btn-summary-levels') as HTMLButtonElement;
  private summaryAdNotice = document.getElementById('summary-ad-notice');

  // Garage DOM
  private garageOverlay = document.getElementById('garage-overlay');
  private garageShredPts = document.getElementById('garage-shred-pts');
  private btnCloseGarage = document.getElementById('btn-close-garage') as HTMLButtonElement | null;
  private garageDragStage = document.getElementById('garage-drag-stage');
  private garageItemsGrid = document.getElementById('garage-items-grid');
  private btnGarageReward = document.getElementById('btn-garage-reward') as HTMLButtonElement | null;
  private garageAdNotice = document.getElementById('garage-ad-notice');
  private garageFeedback = document.getElementById('garage-feedback');
  private garageCategory: GarageCategory = 'boards';
  private lastGarageRenderKey = '';

  // Highlight Reel DOM
  private replayOverlay = document.getElementById('replay-overlay');
  private replayClipPill = document.getElementById('replay-clip-pill');
  private replayTrickName = document.getElementById('replay-trick-name');
  private replayTrickMeta = document.getElementById('replay-trick-meta');
  private replayProgFill = document.getElementById('replay-prog-fill');
  private btnSkipReplay = document.getElementById('btn-skip-replay') as HTMLButtonElement | null;

  // Photo Mode DOM
  private btnPhotoMode = document.getElementById('btn-photo-mode') as HTMLButtonElement | null;
  private photoOverlay = document.getElementById('photo-overlay');
  private photoShutterFlash = document.getElementById('photo-shutter-flash');
  private photoDragStage = document.getElementById('photo-drag-stage');
  private photoToast = document.getElementById('photo-toast');
  private photoZoomSlider = document.getElementById('photo-zoom-slider') as HTMLInputElement | null;
  private photoFiltersBar = document.getElementById('photo-filters-bar');
  private btnPhotoResume = document.getElementById('btn-photo-resume') as HTMLButtonElement | null;
  private btnPhotoDone = document.getElementById('btn-photo-done') as HTMLButtonElement | null;
  private btnPhotoRotLeft = document.getElementById('btn-photo-rot-left') as HTMLButtonElement | null;
  private btnPhotoRotRight = document.getElementById('btn-photo-rot-right') as HTMLButtonElement | null;
  private btnPhotoReset = document.getElementById('btn-photo-reset') as HTMLButtonElement | null;
  private btnPhotoCapture = document.getElementById('btn-photo-capture') as HTMLButtonElement | null;
  private photoToastTimer: number | null = null;
  private lastPhotoFilter: PhotoFilterId = 'natural';

  private levelModal = document.getElementById('level-modal')!;
  private weatherSelector = document.getElementById('weather-selector')!;
  private levelModalGrid = document.getElementById('level-modal-grid')!;
  private levelModalStars = document.getElementById('level-modal-stars')!;
  private btnCloseLevels = document.getElementById('btn-close-levels') as HTMLButtonElement;
  private btnHudLevels = document.getElementById('btn-hud-levels') as HTMLButtonElement;

  private btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
  private btnTilt = document.getElementById('btn-tilt') as HTMLButtonElement;
  private hudRadioPill = document.getElementById('hud-radio-pill') as HTMLButtonElement | null;
  private hudRadioName = document.getElementById('hud-radio-name');
  private titleRadioPill = document.getElementById('title-radio-pill') as HTMLButtonElement | null;
  private titleRadioName = document.getElementById('title-radio-name');
  private heliIntroOverlay = document.getElementById('heli-intro-overlay');
  private heliIntroKicker = document.getElementById('heli-intro-kicker');
  private heliIntroTitle = document.getElementById('heli-intro-title');
  private heliIntroSkip = document.getElementById('heli-intro-skip');

  private bannerTimer: number | null = null;
  private judgeTimer: number | null = null;
  private popupTimers = new Set<number>();
  private lastComboDisplayKey = '';
  private isTouch = false;
  private defaultHint = '';
  private lastProgress: PlayerProgress | null = null;
  private lastScreen: GameScreen = 'title';
  private currentLevel = 1;
  private currentWeather: WeatherVariantId = 'clear';
  private onSelectLevelCb: (level: number) => void;
  private onSelectWeatherCb: (weather: WeatherVariantId) => void;
  private onPauseCb: () => void;
  private onResumeCb: () => void;
  private onPreviewGarageCb: (cat: GarageCategory, id: string) => void;
  private onSelectGarageCb: (cat: GarageCategory, id: string) => { status: 'equipped' | 'unlocked' | 'insufficient'; needed?: number };
  private onSetPhotoFilterCb: (filter: PhotoFilterId) => void;
  private modalOpen = false;
  private cleanupFns: (() => void)[] = [];

  constructor(
    events: EventEmitter<GameEvents>,
    callbacks: {
      onStart: () => void;
      onRestart: () => void;
      onReturnToMenu: () => void;
      onNextLevel: () => void;
      onClaimSecondWind: () => Promise<{ earned: boolean; inPlayables: boolean }>;
      onClaimDoubleShred: () => Promise<{ earned: boolean; bonus: number; inPlayables: boolean }>;
      onClaimGarageShred: () => Promise<{ earned: boolean; bonus: number; inPlayables: boolean }>;
      onSelectMode: (mode: GameMode) => void;
      onSelectLevel: (level: number) => void;
      onSelectWeather: (weather: WeatherVariantId) => void;
      onOpenGarage: () => void;
      onCloseGarage: () => void;
      onRotateGarage: (deltaYaw: number) => void;
      onPreviewGarage: (cat: GarageCategory, id: string) => void;
      onSelectGarage: (cat: GarageCategory, id: string) => { status: 'equipped' | 'unlocked' | 'insufficient'; needed?: number };
      onWatchReplay: () => void;
      onSkipReplay: () => void;
      onTogglePhotoMode: () => void;
      onOrbitPhoto: (deltaYaw: number, deltaPitch: number) => void;
      onSetPhotoZoom: (dist: number) => void;
      onResetPhotoAngle: () => void;
      onSetPhotoFilter: (filter: PhotoFilterId) => void;
      onCapturePhoto: () => string | null;
      onPause: () => void;
      onResume: () => void;
      onToggleMute: () => boolean;
      onCycleRadio: () => RadioStationId;
      onSkipHeliIntro: () => void;
      onToggleTilt: () => Promise<boolean>;
      isTiltSupported: () => boolean;
    }
  ) {
    this.onSelectLevelCb = callbacks.onSelectLevel;
    this.onSelectWeatherCb = callbacks.onSelectWeather;
    this.onPauseCb = callbacks.onPause;
    this.onResumeCb = callbacks.onResume;
    this.onPreviewGarageCb = callbacks.onPreviewGarage;
    this.onSelectGarageCb = callbacks.onSelectGarage;
    this.onSetPhotoFilterCb = callbacks.onSetPhotoFilter;
    this.isTouch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    this.updateDeviceCopy();
    this.buildPhotoFilterChips();

    const onStartClick = () => {
      this.closeLevelModal(false);
      callbacks.onStart();
    };
    const onRestartClick = () => {
      this.closeLevelModal(false);
      callbacks.onRestart();
    };
    const onReturnToMenuClick = () => {
      this.closeLevelModal(false);
      callbacks.onReturnToMenu();
    };
    const onNextClick = () => {
      this.closeLevelModal(false);
      callbacks.onNextLevel();
    };
    const onModeEndlessClick = () => callbacks.onSelectMode('endless');
    const onModeLevelsClick = () => callbacks.onSelectMode('levels');
    const onModeAvalancheClick = () => callbacks.onSelectMode('avalanche');
    const onModeGhostClick = () => callbacks.onSelectMode('ghost');
    const onModeHalfpipeClick = () => callbacks.onSelectMode('halfpipe');
    const onModeDailyClick = () => callbacks.onSelectMode('daily');
    const onOpenLevels = () => this.openLevelModal();
    const onCloseLevels = () => this.closeLevelModal(true);

    const onOpenGarageClick = () => {
      this.closeLevelModal(false);
      this.lastGarageRenderKey = '';
      if (this.garageAdNotice) this.garageAdNotice.textContent = '';
      if (this.garageFeedback) {
        this.garageFeedback.textContent = 'Earn Shred Points from clean landings!';
      }
      callbacks.onOpenGarage();
    };
    const onRewardReviveClick = async () => {
      if (!this.btnRewardRevive || this.btnRewardRevive.disabled) return;
      this.btnRewardRevive.disabled = true;
      this.btnRewardRevive.textContent = 'LOADING AD...';
      if (this.summaryAdNotice) this.summaryAdNotice.textContent = '';
      const res = await callbacks.onClaimSecondWind();
      if (!res.earned) {
        this.btnRewardRevive.disabled = false;
        this.btnRewardRevive.textContent = '📺 SECOND WIND (AD)';
        if (this.summaryAdNotice) {
          this.summaryAdNotice.textContent = res.inPlayables
            ? 'Ad closed early — watch the full ad for a Second Wind.'
            : 'Rewarded ads are available when playing on YouTube Playables.';
        }
      }
    };
    const onDoubleShredClick = async (targetBtn: HTMLButtonElement | null, noticeEl: HTMLElement | null) => {
      if (!targetBtn || targetBtn.disabled) return;
      targetBtn.disabled = true;
      targetBtn.textContent = 'LOADING AD...';
      if (noticeEl) noticeEl.textContent = '';
      const res = await callbacks.onClaimDoubleShred();
      targetBtn.disabled = false;
      targetBtn.textContent = '📺 2× SHRED PTS (AD)';
      if (res.earned) {
        if (noticeEl) noticeEl.textContent = `★ Doubled! +${ytPlayables.formatNumber(res.bonus)} bonus Shred Points!`;
      } else if (noticeEl) {
        noticeEl.textContent = res.inPlayables
          ? 'Ad closed early — watch the full ad to double your Shred Points.'
          : 'Rewarded ads are available when playing on YouTube Playables.';
      }
    };
    const onSummaryDoubleShredClick = () => void onDoubleShredClick(this.btnSummaryDoubleShred, this.summaryAdNotice);
    const onPodiumDoubleShredClick = () => void onDoubleShredClick(this.btnPodiumDoubleShred, this.podiumAdNotice);
    const onGarageRewardClick = async () => {
      if (!this.btnGarageReward || this.btnGarageReward.disabled) return;
      this.btnGarageReward.disabled = true;
      this.btnGarageReward.textContent = 'LOADING AD...';
      if (this.garageAdNotice) this.garageAdNotice.textContent = '';
      const res = await callbacks.onClaimGarageShred();
      this.btnGarageReward.disabled = false;
      this.btnGarageReward.textContent = '📺 +500 SHRED PTS (AD)';
      if (res.earned) {
        if (this.garageAdNotice) this.garageAdNotice.textContent = `★ Earned +${ytPlayables.formatNumber(res.bonus)} Shred Points!`;
      } else if (this.garageAdNotice) {
        this.garageAdNotice.textContent = res.inPlayables
          ? 'Ad closed early — watch the full ad for +500 Shred Points.'
          : 'Rewarded ads are available when playing on YouTube Playables.';
      }
    };
    const onCloseGarageClick = () => callbacks.onCloseGarage();
    const onWatchReplayClick = () => callbacks.onWatchReplay();
    const onSkipReplayClick = () => callbacks.onSkipReplay();
    const onPhotoToggleClick = () => callbacks.onTogglePhotoMode();
    const onPhotoRotLeftClick = () => callbacks.onOrbitPhoto(-0.35, 0);
    const onPhotoRotRightClick = () => callbacks.onOrbitPhoto(0.35, 0);
    const onPhotoResetClick = () => {
      callbacks.onResetPhotoAngle();
      if (this.photoZoomSlider) this.photoZoomSlider.value = '4.6';
    };
    const onPhotoZoomInput = () => {
      if (!this.photoZoomSlider) return;
      callbacks.onSetPhotoZoom(Number(this.photoZoomSlider.value));
    };
    const onPhotoCaptureClick = () => {
      const url = callbacks.onCapturePhoto();
      if (this.photoShutterFlash) {
        this.photoShutterFlash.classList.add('flash');
        window.setTimeout(() => this.photoShutterFlash?.classList.remove('flash'), 65);
      }
      if (this.photoToast) {
        this.photoToast.textContent = url ? 'SNAPSHOT SAVED!' : 'SNAPSHOT CAPTURED!';
        this.photoToast.classList.add('show');
        if (this.photoToastTimer !== null) window.clearTimeout(this.photoToastTimer);
        this.photoToastTimer = window.setTimeout(() => {
          this.photoToast?.classList.remove('show');
          this.photoToastTimer = null;
        }, 1600);
      }
    };

    // Garage tab buttons
    const garageTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.garage-tab'));
    for (const tab of garageTabs) {
      const cat = tab.dataset.garageTab as GarageCategory | undefined;
      if (!cat) continue;
      const onTabClick = () => {
        this.garageCategory = cat;
        this.lastGarageRenderKey = '';
        for (const t of garageTabs) {
          const isAct = t.dataset.garageTab === cat;
          t.classList.toggle('active', isAct);
          t.setAttribute('aria-selected', isAct ? 'true' : 'false');
        }
        if (this.lastProgress) {
          this.renderGarageItems(this.lastProgress);
        }
      };
      tab.addEventListener('click', onTabClick);
      this.cleanupFns.push(() => tab.removeEventListener('click', onTabClick));
    }

    // Drag-to-rotate in Garage 3D preview
    if (this.garageDragStage) {
      let dragging = false;
      let lastX = 0;
      const onDown = (e: PointerEvent) => {
        dragging = true;
        lastX = e.clientX;
        try { this.garageDragStage?.setPointerCapture(e.pointerId); } catch {}
      };
      const onMove = (e: PointerEvent) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        lastX = e.clientX;
        callbacks.onRotateGarage(dx * 0.011);
      };
      const onUp = () => { dragging = false; };
      this.garageDragStage.addEventListener('pointerdown', onDown);
      this.garageDragStage.addEventListener('pointermove', onMove);
      this.garageDragStage.addEventListener('pointerup', onUp);
      this.garageDragStage.addEventListener('pointercancel', onUp);
      this.cleanupFns.push(
        () => this.garageDragStage?.removeEventListener('pointerdown', onDown),
        () => this.garageDragStage?.removeEventListener('pointermove', onMove),
        () => this.garageDragStage?.removeEventListener('pointerup', onUp),
        () => this.garageDragStage?.removeEventListener('pointercancel', onUp)
      );
    }

    // Drag-to-orbit & wheel-to-zoom in Photo Mode
    if (this.photoDragStage) {
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      const onDown = (e: PointerEvent) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        try { this.photoDragStage?.setPointerCapture(e.pointerId); } catch {}
      };
      const onMove = (e: PointerEvent) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        callbacks.onOrbitPhoto(-dx * 0.0085, dy * 0.0065);
      };
      const onUp = () => { dragging = false; };
      const onWheel = (e: WheelEvent) => {
        if (!this.photoZoomSlider) return;
        e.preventDefault();
        const cur = Number(this.photoZoomSlider.value);
        const next = Math.max(2.2, Math.min(10.5, cur + Math.sign(e.deltaY) * 0.4));
        this.photoZoomSlider.value = next.toFixed(1);
        callbacks.onSetPhotoZoom(next);
      };
      this.photoDragStage.addEventListener('pointerdown', onDown);
      this.photoDragStage.addEventListener('pointermove', onMove);
      this.photoDragStage.addEventListener('pointerup', onUp);
      this.photoDragStage.addEventListener('pointercancel', onUp);
      this.photoDragStage.addEventListener('wheel', onWheel, { passive: false });
      this.cleanupFns.push(
        () => this.photoDragStage?.removeEventListener('pointerdown', onDown),
        () => this.photoDragStage?.removeEventListener('pointermove', onMove),
        () => this.photoDragStage?.removeEventListener('pointerup', onUp),
        () => this.photoDragStage?.removeEventListener('pointercancel', onUp),
        () => this.photoDragStage?.removeEventListener('wheel', onWheel)
      );
    }

    // Global keyboard shortcuts: M for Alpine Radio, P / C for Photo Mode, Escape to close Photo Mode / Replay / Garage
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyM') {
        callbacks.onCycleRadio();
      } else if (e.code === 'KeyP' || e.code === 'KeyC') {
        callbacks.onTogglePhotoMode();
      } else if (e.code === 'Escape') {
        if (this.photoOverlay && !this.photoOverlay.classList.contains('hidden')) {
          callbacks.onTogglePhotoMode();
        } else if (this.replayOverlay && !this.replayOverlay.classList.contains('hidden')) {
          callbacks.onSkipReplay();
        } else if (this.garageOverlay && !this.garageOverlay.classList.contains('hidden')) {
          callbacks.onCloseGarage();
        }
      }
    };
    window.addEventListener('keydown', onGlobalKey);

    const onMuteClick = () => {
      const muted = callbacks.onToggleMute();
      this.btnMute.textContent = muted ? 'OFF' : 'SFX';
      this.btnMute.classList.toggle('active', !muted);
    };
    const onRadioClick = (e: Event) => {
      e.stopPropagation();
      callbacks.onCycleRadio();
    };
    const onSkipHeliIntroClick = () => {
      callbacks.onSkipHeliIntro();
    };
    const onTiltClick = async () => {
      const enabled = await callbacks.onToggleTilt();
      this.btnTilt.classList.toggle('active', enabled);
      this.btnTilt.textContent = enabled ? 'TILT ON' : 'TILT';
    };

    this.btnStart.addEventListener('click', onStartClick);
    this.btnRestart.addEventListener('click', onRestartClick);
    this.btnNextLevel.addEventListener('click', onNextClick);
    this.btnModeEndless.addEventListener('click', onModeEndlessClick);
    this.btnModeLevels.addEventListener('click', onModeLevelsClick);
    this.btnModeAvalanche?.addEventListener('click', onModeAvalancheClick);
    this.btnModeGhost?.addEventListener('click', onModeGhostClick);
    this.btnModeHalfpipe?.addEventListener('click', onModeHalfpipeClick);
    this.btnModeDaily?.addEventListener('click', onModeDailyClick);
    this.btnPodiumPlayAgain?.addEventListener('click', onRestartClick);
    this.btnPodiumDoubleShred?.addEventListener('click', onPodiumDoubleShredClick);
    this.btnPodiumReplay?.addEventListener('click', onWatchReplayClick);
    this.btnPodiumGarage?.addEventListener('click', onOpenGarageClick);
    this.btnPodiumMenu?.addEventListener('click', onReturnToMenuClick);
    this.btnTitleLevels.addEventListener('click', onOpenLevels);
    this.btnSummaryLevels.addEventListener('click', onOpenLevels);
    this.btnHudLevels.addEventListener('click', onOpenLevels);
    this.btnCloseLevels.addEventListener('click', onCloseLevels);
    this.btnOpenGarage?.addEventListener('click', onOpenGarageClick);
    this.btnSummaryGarage?.addEventListener('click', onOpenGarageClick);
    this.btnCloseGarage?.addEventListener('click', onCloseGarageClick);
    this.btnRewardRevive?.addEventListener('click', onRewardReviveClick);
    this.btnSummaryDoubleShred?.addEventListener('click', onSummaryDoubleShredClick);
    this.btnGarageReward?.addEventListener('click', onGarageRewardClick);
    this.btnWatchReplay?.addEventListener('click', onWatchReplayClick);
    this.btnSkipReplay?.addEventListener('click', onSkipReplayClick);
    this.btnPhotoMode?.addEventListener('click', onPhotoToggleClick);
    this.btnPhotoResume?.addEventListener('click', onPhotoToggleClick);
    this.btnPhotoDone?.addEventListener('click', onPhotoToggleClick);
    this.btnPhotoRotLeft?.addEventListener('click', onPhotoRotLeftClick);
    this.btnPhotoRotRight?.addEventListener('click', onPhotoRotRightClick);
    this.btnPhotoReset?.addEventListener('click', onPhotoResetClick);
    this.photoZoomSlider?.addEventListener('input', onPhotoZoomInput);
    this.btnPhotoCapture?.addEventListener('click', onPhotoCaptureClick);
    this.btnMute.addEventListener('click', onMuteClick);
    this.btnMute.classList.add('active');
    this.hudRadioPill?.addEventListener('click', onRadioClick);
    this.titleRadioPill?.addEventListener('click', onRadioClick);
    this.heliIntroOverlay?.addEventListener('click', onSkipHeliIntroClick);
    this.btnTilt.classList.toggle('hidden', !callbacks.isTiltSupported());
    this.btnTilt.addEventListener('click', onTiltClick);

    // Quick weather chips directly on the title screen
    if (this.titleWeatherBar) {
      const chips = Array.from(this.titleWeatherBar.querySelectorAll<HTMLButtonElement>('.tw-chip'));
      for (const chip of chips) {
        const wId = chip.dataset.weather as WeatherVariantId | undefined;
        if (!wId) continue;
        const onChipClick = () => {
          this.currentWeather = wId;
          this.onSelectWeatherCb(wId);
          this.syncTitleWeatherChips();
        };
        chip.addEventListener('click', onChipClick);
        this.cleanupFns.push(() => chip.removeEventListener('click', onChipClick));
      }
    }

    const onHud = (snap: HudSnapshot) => this.renderHud(snap);
    const onCallout = (ev: CalloutEvent) => this.showCallout(ev);
    const onTrickPopup = (ev: TrickPopupEvent) => this.showTrickPopup(ev);
    const onJudgeScore = (ev: JudgeScoreEvent) => this.showJudgeScore(ev);
    const onScreen = (screen: GameScreen) => this.setScreen(screen);

    events.on('hud', onHud);
    events.on('callout', onCallout);
    events.on('trickPopup', onTrickPopup);
    events.on('judgeScore', onJudgeScore);
    events.on('screen', onScreen);

    this.cleanupFns.push(
      () => window.removeEventListener('keydown', onGlobalKey),
      () => this.btnStart.removeEventListener('click', onStartClick),
      () => this.btnRestart.removeEventListener('click', onRestartClick),
      () => this.btnNextLevel.removeEventListener('click', onNextClick),
      () => this.btnModeEndless.removeEventListener('click', onModeEndlessClick),
      () => this.btnModeLevels.removeEventListener('click', onModeLevelsClick),
      () => this.btnModeAvalanche?.removeEventListener('click', onModeAvalancheClick),
      () => this.btnModeGhost?.removeEventListener('click', onModeGhostClick),
      () => this.btnModeHalfpipe?.removeEventListener('click', onModeHalfpipeClick),
      () => this.btnModeDaily?.removeEventListener('click', onModeDailyClick),
      () => this.btnPodiumPlayAgain?.removeEventListener('click', onRestartClick),
      () => this.btnPodiumDoubleShred?.removeEventListener('click', onPodiumDoubleShredClick),
      () => this.btnPodiumReplay?.removeEventListener('click', onWatchReplayClick),
      () => this.btnPodiumGarage?.removeEventListener('click', onOpenGarageClick),
      () => this.btnPodiumMenu?.removeEventListener('click', onReturnToMenuClick),
      () => this.btnTitleLevels.removeEventListener('click', onOpenLevels),
      () => this.btnSummaryLevels.removeEventListener('click', onOpenLevels),
      () => this.btnHudLevels.removeEventListener('click', onOpenLevels),
      () => this.btnCloseLevels.removeEventListener('click', onCloseLevels),
      () => this.btnOpenGarage?.removeEventListener('click', onOpenGarageClick),
      () => this.btnSummaryGarage?.removeEventListener('click', onOpenGarageClick),
      () => this.btnCloseGarage?.removeEventListener('click', onCloseGarageClick),
      () => this.btnRewardRevive?.removeEventListener('click', onRewardReviveClick),
      () => this.btnSummaryDoubleShred?.removeEventListener('click', onSummaryDoubleShredClick),
      () => this.btnGarageReward?.removeEventListener('click', onGarageRewardClick),
      () => this.btnWatchReplay?.removeEventListener('click', onWatchReplayClick),
      () => this.btnSkipReplay?.removeEventListener('click', onSkipReplayClick),
      () => this.btnPhotoMode?.removeEventListener('click', onPhotoToggleClick),
      () => this.btnPhotoResume?.removeEventListener('click', onPhotoToggleClick),
      () => this.btnPhotoDone?.removeEventListener('click', onPhotoToggleClick),
      () => this.btnPhotoRotLeft?.removeEventListener('click', onPhotoRotLeftClick),
      () => this.btnPhotoRotRight?.removeEventListener('click', onPhotoRotRightClick),
      () => this.btnPhotoReset?.removeEventListener('click', onPhotoResetClick),
      () => this.photoZoomSlider?.removeEventListener('input', onPhotoZoomInput),
      () => this.btnPhotoCapture?.removeEventListener('click', onPhotoCaptureClick),
      () => this.btnMute.removeEventListener('click', onMuteClick),
      () => this.hudRadioPill?.removeEventListener('click', onRadioClick),
      () => this.titleRadioPill?.removeEventListener('click', onRadioClick),
      () => this.heliIntroOverlay?.removeEventListener('click', onSkipHeliIntroClick),
      () => this.btnTilt.removeEventListener('click', onTiltClick),
      () => events.off('hud', onHud),
      () => events.off('callout', onCallout),
      () => events.off('trickPopup', onTrickPopup),
      () => events.off('judgeScore', onJudgeScore),
      () => events.off('screen', onScreen)
    );
  }

  public dispose(): void {
    if (this.bannerTimer !== null) {
      window.clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    if (this.judgeTimer !== null) {
      window.clearTimeout(this.judgeTimer);
      this.judgeTimer = null;
    }
    if (this.photoToastTimer !== null) {
      window.clearTimeout(this.photoToastTimer);
      this.photoToastTimer = null;
    }
    this.clearTrickPopups();
    for (const fn of this.cleanupFns) {
      fn();
    }
    this.cleanupFns = [];
  }

  private buildPhotoFilterChips(): void {
    if (!this.photoFiltersBar) return;
    this.photoFiltersBar.innerHTML = '';
    for (const f of PHOTO_FILTERS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'photo-filter-chip' + (f.id === 'natural' ? ' active' : '');
      btn.dataset.filter = f.id;
      btn.textContent = f.name;
      btn.addEventListener('click', () => {
        this.onSetPhotoFilterCb(f.id);
      });
      this.photoFiltersBar.appendChild(btn);
    }
  }

  private renderGarageItems(prog: PlayerProgress): void {
    if (!this.garageItemsGrid) return;
    const g = prog.garage || DEFAULT_GARAGE_STATE;
    const key = `${this.garageCategory}:${prog.shredPoints}:${g.equippedBoard}:${g.equippedLed}:${g.equippedOutfit}:${g.unlockedBoards.length}:${g.unlockedLeds.length}:${g.unlockedOutfits.length}`;
    if (key === this.lastGarageRenderKey) return;
    this.lastGarageRenderKey = key;

    this.garageItemsGrid.innerHTML = '';
    const catalog =
      this.garageCategory === 'boards'
        ? BOARD_CATALOG
        : this.garageCategory === 'leds'
          ? LED_CATALOG
          : OUTFIT_CATALOG;
    const unlockedList: string[] =
      this.garageCategory === 'boards'
        ? g.unlockedBoards
        : this.garageCategory === 'leds'
          ? g.unlockedLeds
          : g.unlockedOutfits;
    const equippedId: string =
      this.garageCategory === 'boards'
        ? g.equippedBoard
        : this.garageCategory === 'leds'
          ? g.equippedLed
          : g.equippedOutfit;

    for (const item of catalog) {
      const isEquipped = item.id === equippedId;
      const isUnlocked = unlockedList.includes(item.id);
      const canAfford = prog.shredPoints >= item.cost;

      const card = document.createElement('button');
      card.type = 'button';
      card.className =
        'garage-card' + (isEquipped ? ' equipped' : !isUnlocked ? ' locked' : '');
      const statusText = isEquipped
        ? '✓ EQUIPPED'
        : isUnlocked
          ? 'EQUIP'
          : canAfford
            ? `UNLOCK • ${ytPlayables.formatNumber(item.cost)} PTS`
            : `🔒 ${ytPlayables.formatNumber(item.cost)} PTS`;

      card.innerHTML = `
        <div class="gc-head">
          <span class="gc-swatch" style="background:linear-gradient(135deg,${item.swatchPrimary} 52%,${item.swatchAccent} 52%)"></span>
          <div>
            <div class="gc-title">${item.name}</div>
            <div class="gc-sub">${item.tagline}</div>
          </div>
        </div>
        <div class="gc-status">${statusText}</div>
      `;

      card.addEventListener('click', () => {
        if (!isUnlocked && !canAfford) {
          this.onPreviewGarageCb(this.garageCategory, item.id);
          const need = item.cost - prog.shredPoints;
          if (this.garageFeedback) {
            this.garageFeedback.textContent = `Previewing ${item.name} — need ${ytPlayables.formatNumber(need)} more Shred Points!`;
          }
          return;
        }
        const res = this.onSelectGarageCb(this.garageCategory, item.id);
        if (this.garageFeedback) {
          if (res.status === 'unlocked') {
            this.garageFeedback.textContent = `UNLOCKED & EQUIPPED ${item.name.toUpperCase()}!`;
          } else if (res.status === 'equipped') {
            this.garageFeedback.textContent = `Equipped ${item.name}!`;
          } else if (res.needed) {
            this.garageFeedback.textContent = `Need ${ytPlayables.formatNumber(res.needed)} more Shred Points!`;
          }
        }
      });

      this.garageItemsGrid.appendChild(card);
    }
  }

  private clearTrickPopups(): void {
    for (const id of this.popupTimers) {
      window.clearTimeout(id);
    }
    this.popupTimers.clear();
    this.trickPopupFeed.innerHTML = '';
  }

  private openLevelModal(): void {
    this.modalOpen = true;
    this.onPauseCb();
    this.renderWeatherSelector();
    this.renderLevelGrid();
    this.levelModal.classList.remove('hidden');
  }

  private closeLevelModal(resume: boolean): void {
    if (!this.modalOpen) return;
    this.modalOpen = false;
    this.levelModal.classList.add('hidden');
    if (resume) {
      this.onResumeCb();
    }
  }

  private syncTitleWeatherChips(): void {
    if (!this.titleWeatherBar) return;
    const chips = Array.from(this.titleWeatherBar.querySelectorAll<HTMLButtonElement>('.tw-chip'));
    for (const chip of chips) {
      const isAct = chip.dataset.weather === this.currentWeather;
      chip.classList.toggle('active', isAct);
      chip.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    }
  }

  private renderWeatherSelector(): void {
    this.weatherSelector.innerHTML = '';
    for (const w of WEATHER_VARIANTS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'weather-chip' + (w.id === this.currentWeather ? ' active' : '');
      btn.dataset.weather = w.id;
      btn.setAttribute('aria-pressed', w.id === this.currentWeather ? 'true' : 'false');
      btn.innerHTML = `<span class="wc-icon">${w.icon}</span><span class="wc-name">${w.shortName}</span>`;
      btn.addEventListener('click', () => {
        this.currentWeather = w.id;
        this.onSelectWeatherCb(w.id);
        this.renderWeatherSelector();
        this.syncTitleWeatherChips();
      });
      this.weatherSelector.appendChild(btn);
    }
  }

  private renderLevelGrid(): void {
    const prog: PlayerProgress = this.lastProgress || {
      ...DEFAULT_PROGRESS,
      mode: 'endless',
      stars: {},
      bestScores: {},
      weather: this.currentWeather,
      garage: {
        ...DEFAULT_PROGRESS.garage,
        unlockedBoards: [...DEFAULT_PROGRESS.garage.unlockedBoards],
        unlockedLeds: [...DEFAULT_PROGRESS.garage.unlockedLeds],
        unlockedOutfits: [...DEFAULT_PROGRESS.garage.unlockedOutfits],
      },
    };
    let totalStars = 0;
    for (const st of Object.values(prog.stars)) totalStars += st;
    this.levelModalStars.textContent = `★ ${totalStars} / ${TOTAL_LEVELS * 3}`;

    this.levelModalGrid.innerHTML = '';

    for (let zi = 0; zi < ZONES.length; zi++) {
      const zone = ZONES[zi];
      const diff = getZoneDifficulty(zi);
      const startLvl = zi * 11 + 1;
      const endLvl = Math.min(TOTAL_LEVELS, startLvl + 10);

      const section = document.createElement('div');
      section.className = 'zone-section';

      const header = document.createElement('div');
      header.className = 'zone-header';
      header.innerHTML = `<span class="zone-dot" style="background:${zone.accentHex}"></span><span>${zone.name}</span><span class="zone-tier-badge" style="border-color:${diff.badgeColor};color:${diff.badgeColor}">T${diff.tier} ${diff.label}</span><span class="zone-range">LVL ${startLvl}–${endLvl}</span>`;
      section.appendChild(header);

      const grid = document.createElement('div');
      grid.className = 'level-grid';

      for (let lvl = startLvl; lvl <= endLvl; lvl++) {
        const unlocked = lvl <= prog.unlockedLevel;
        const stars = prog.stars[lvl] || 0;
        const cfg = getLevelConfig(lvl);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'level-tile' + (unlocked ? ' unlocked' : ' locked') + (lvl === this.currentLevel ? ' current' : '');
        btn.disabled = !unlocked;
        btn.title = unlocked ? `Level ${lvl}: ${cfg.name} (${diff.label} • Target ${cfg.targetScore})` : `Locked — Clear Level ${lvl - 1}`;

        const starStr = unlocked
          ? '★'.repeat(stars) + '☆'.repeat(3 - stars)
          : '🔒';

        btn.innerHTML = `<span class="lt-num">${lvl}</span><span class="lt-stars${stars > 0 ? ' earned' : ''}">${starStr}</span>`;

        if (unlocked) {
          btn.addEventListener('click', () => {
            this.closeLevelModal(false);
            this.onResumeCb();
            this.onSelectLevelCb(lvl);
          });
        }
        grid.appendChild(btn);
      }

      section.appendChild(grid);
      this.levelModalGrid.appendChild(section);
    }
  }

  private updateDeviceCopy(): void {
    if (this.isTouch) {
      this.titleControlsCopy.innerHTML =
        '<strong>TAP POP</strong> on ramps &bull; <strong>SWIPE / TILT</strong> to Spin &amp; Flip<br />Chain <strong>PRO GRABS</strong> + <strong>FLIP</strong> in mid-air for massive combos!';
      this.defaultHint = 'Swipe/Tilt to Spin & Flip • Chain Pro Grabs in air';
    } else {
      this.titleControlsCopy.innerHTML =
        '<strong>SPACE</strong> Pop/Grab &bull; <strong>A/D</strong> Spin &bull; <strong>W/S</strong> Flip &amp; Cork/Rodeo<br /><strong>Q/E/R/F/Z/X/G</strong> Indy, Melon, Method, Stalefish, Nose, Tail, Japan Air!';
      this.defaultHint = 'SPACE: Pop • A/D: Spin • W/S: Flip • Q/E/R/F/G: Pro Grabs';
    }
    this.liveHint.textContent = this.defaultHint;
  }

  private setScreen(screen: GameScreen): void {
    this.lastScreen = screen;
    this.titleOverlay.classList.toggle('hidden', screen !== 'title');
    this.gameoverOverlay.classList.toggle('hidden', screen !== 'gameover');
    this.hudTop.classList.toggle('visible', screen === 'playing');
    this.hudBottom.classList.toggle('visible', screen === 'playing');
    this.clearTrickPopups();
    this.lastComboDisplayKey = '';
    this.comboMultBadge.classList.remove('show', 'tier-hot', 'tier-blazing', 'tier-legend', 'pop');
    if (screen !== 'playing') {
      this.alignGauge.classList.remove('visible');
      this.comboChain.classList.remove('show');
      this.grabBar?.classList.remove('visible');
      this.liveHint.classList.remove('hidden');
      this.speedLines.style.opacity = '0';
      if (this.slowmoVignette) this.slowmoVignette.style.opacity = '0';
      if (this.cinemaBars) this.cinemaBars.style.setProperty('--cinema', '0');
      if (this.flarePill) this.flarePill.classList.remove('active');
      if (this.hudGhostBar) this.hudGhostBar.classList.remove('visible', 'ahead', 'behind');
      if (this.hudHalfpipeBar) this.hudHalfpipeBar.classList.remove('visible');
      if (this.hudDailyTracker) this.hudDailyTracker.classList.remove('visible');
      if (this.judgeScorePopup) this.judgeScorePopup.classList.remove('show', 'perfect');
      if (this.challengePill) this.challengePill.classList.remove('show', 'ready', 'completed', 'failed');
      if (this.avalanchePulse) {
        this.avalanchePulse.style.opacity = '0';
        this.avalanchePulse.classList.remove('critical');
      }
    }
  }

  private renderHud(snap: HudSnapshot): void {
    this.lastProgress = snap.progress;
    if (this.lastScreen !== snap.screen) {
      this.lastScreen = snap.screen;
      if (snap.screen === 'gameover') {
        if (this.summaryAdNotice) this.summaryAdNotice.textContent = '';
        if (this.podiumAdNotice) this.podiumAdNotice.textContent = '';
      }
    }
    this.btnMute.textContent = snap.isMuted ? 'OFF' : 'SFX';
    this.btnMute.classList.toggle('active', !snap.isMuted);
    if (snap.inPlayablesEnv) {
      this.btnTilt.classList.add('hidden');
    }
    this.currentLevel = snap.level;
    this.currentWeather = snap.weather;
    this.syncTitleWeatherChips();

    // Sync Garage, Highlight Reel, Freestyle Photo Mode, and Victory Podium overlays cleanly without HUD clutter
    this.garageOverlay?.classList.toggle('hidden', !snap.garageOpen);
    this.replayOverlay?.classList.toggle('hidden', !snap.replayActive);
    this.photoOverlay?.classList.toggle('hidden', !snap.photoModeActive);

    const showPodium = snap.podiumActive && !snap.replayActive && !snap.garageOpen;
    this.podiumOverlay?.classList.toggle('hidden', !showPodium);

    this.titleOverlay.classList.toggle('hidden', snap.screen !== 'title' || snap.garageOpen);
    this.gameoverOverlay.classList.toggle(
      'hidden',
      snap.screen !== 'gameover' || snap.replayActive || snap.garageOpen || snap.podiumActive
    );
    const showHeliIntro =
      snap.screen === 'playing' &&
      snap.heliIntroActive &&
      !snap.photoModeActive &&
      !snap.garageOpen &&
      !snap.replayActive &&
      !snap.podiumActive;
    this.heliIntroOverlay?.classList.toggle('hidden', !showHeliIntro);
    if (showHeliIntro) {
      if (this.heliIntroKicker) {
        this.heliIntroKicker.textContent = `HELI DROP-IN • ${snap.zoneName.toUpperCase()}`;
      }
      if (this.heliIntroTitle) {
        this.heliIntroTitle.textContent =
          snap.mode === 'levels'
            ? `LVL ${snap.level} • ${snap.levelName.toUpperCase()}`
            : snap.levelName.toUpperCase();
      }
      if (this.heliIntroSkip) {
        this.heliIntroSkip.textContent = this.isTouch ? 'TAP TO DROP IN' : 'SPACE OR CLICK TO DROP IN';
      }
    }

    // Sync Dynamic Alpine Radio pills (HUD + Title)
    const radioLabel =
      snap.radioStation === 'synthwave'
        ? 'SYNTHWAVE FM'
        : snap.radioStation === 'acoustic'
          ? 'ACOUSTIC MTN'
          : 'RADIO OFF';
    const syncRadioPill = (pill: HTMLButtonElement | null, labelEl: HTMLElement | null) => {
      if (!pill) return;
      pill.classList.toggle('station-synthwave', snap.radioStation === 'synthwave');
      pill.classList.toggle('station-acoustic', snap.radioStation === 'acoustic');
      pill.classList.toggle('station-off', snap.radioStation === 'off');
      pill.classList.toggle('playing', snap.radioPlaying);
      if (labelEl) labelEl.textContent = radioLabel;
    };
    syncRadioPill(this.hudRadioPill, this.hudRadioName);
    syncRadioPill(this.titleRadioPill, this.titleRadioName);

    const showPlayHud =
      snap.screen === 'playing' &&
      !snap.heliIntroActive &&
      !snap.photoModeActive &&
      !snap.garageOpen &&
      !snap.replayActive &&
      !snap.podiumActive;
    this.hudTop.classList.toggle('visible', showPlayHud);
    this.hudBottom.classList.toggle('visible', showPlayHud);
    document.querySelector('.callout-zone')?.classList.toggle('hidden', !showPlayHud);

    // Populate Victory Podium frosted-glass overlay
    if (showPodium && snap.podiumConfig) {
      const pc = snap.podiumConfig;
      if (this.podiumMedalBadge) {
        const icon = pc.placement === 1 ? '🏆' : pc.placement === 2 ? '🥈' : '🥉';
        this.podiumMedalBadge.textContent = `${icon} ${pc.title}`;
        this.podiumMedalBadge.classList.toggle('place-2', pc.placement === 2);
        this.podiumMedalBadge.classList.toggle('place-3', pc.placement === 3);
      }
      if (this.podiumSubTag) {
        this.podiumSubTag.textContent = pc.subtitle;
      }
      if (this.podiumScoreVal) {
        this.podiumScoreVal.textContent = pc.scoreLabel;
      }
      if (this.podiumShredPill) {
        this.podiumShredPill.textContent = `+${ytPlayables.formatNumber(pc.shredPointsEarned)} SHRED PTS`;
      }
      if (this.btnPodiumDoubleShred) {
        this.btnPodiumDoubleShred.classList.toggle('hidden', !snap.canRewardDoubleShred);
        if (!snap.adInProgress) {
          this.btnPodiumDoubleShred.disabled = false;
          this.btnPodiumDoubleShred.textContent = '📺 2× SHRED PTS (AD)';
        }
      }
      if (this.podiumStat1Label) this.podiumStat1Label.textContent = pc.stat1Label;
      if (this.podiumStat1Val) this.podiumStat1Val.textContent = pc.stat1Value;
      if (this.podiumStat2Label) this.podiumStat2Label.textContent = pc.stat2Label;
      if (this.podiumStat2Val) this.podiumStat2Val.textContent = pc.stat2Value;
      if (this.btnPodiumReplay) {
        this.btnPodiumReplay.classList.toggle('hidden', !snap.hasHighlights);
      }
    }

    if (this.btnOpenGarage) {
      this.btnOpenGarage.textContent =
        snap.shredPoints > 0
          ? `GARAGE • ${ytPlayables.formatNumber(snap.shredPoints)}`
          : 'GARAGE';
    }
    if (snap.garageOpen) {
      if (this.garageShredPts) {
        this.garageShredPts.textContent = `${ytPlayables.formatNumber(snap.shredPoints)} SHRED PTS`;
      }
      this.renderGarageItems(snap.progress);
    }

    if (snap.replayActive) {
      if (this.replayClipPill) {
        this.replayClipPill.textContent = `CLIP ${snap.replayClipIndex} / ${snap.replayTotalClips} • SLOW-MO`;
      }
      if (this.replayTrickName) {
        this.replayTrickName.textContent = snap.replayTrickName || 'BIG AIR HIGHLIGHT';
      }
      if (this.replayTrickMeta) {
        const airPart = snap.replayAirMeters > 0 ? ` • ${snap.replayAirMeters.toFixed(1)}m AIR` : '';
        this.replayTrickMeta.textContent = `+${ytPlayables.formatNumber(snap.replayPoints)} PTS${airPart}`;
      }
      if (this.replayProgFill) {
        this.replayProgFill.style.width = `${Math.round(snap.replayProgress * 100)}%`;
      }
    }

    if (snap.photoModeActive) {
      this.alignGauge.classList.remove('visible');
      this.speedLines.style.opacity = '0';
      if (this.photoZoomSlider && document.activeElement !== this.photoZoomSlider) {
        this.photoZoomSlider.value = snap.photoZoom.toFixed(1);
      }
      if (this.photoFilterChanged(snap.photoFilter)) {
        this.lastPhotoFilter = snap.photoFilter;
        const chips = this.photoFiltersBar
          ? Array.from(this.photoFiltersBar.querySelectorAll<HTMLButtonElement>('.photo-filter-chip'))
          : [];
        for (const chip of chips) {
          chip.classList.toggle('active', chip.dataset.filter === snap.photoFilter);
        }
      }
    }

    const isEndless = snap.mode === 'endless';
    const isAvalanche = snap.mode === 'avalanche';
    const isGhost = snap.mode === 'ghost';
    const isHalfpipe = snap.mode === 'halfpipe';
    const isDaily = snap.mode === 'daily';

    // Mode toggle & title screen readout
    this.btnModeEndless.classList.toggle('active', isEndless);
    this.btnModeEndless.setAttribute('aria-pressed', isEndless ? 'true' : 'false');
    this.btnModeLevels.classList.toggle('active', snap.mode === 'levels');
    this.btnModeLevels.setAttribute('aria-pressed', snap.mode === 'levels' ? 'true' : 'false');
    this.btnModeAvalanche?.classList.toggle('active', isAvalanche);
    this.btnModeAvalanche?.setAttribute('aria-pressed', isAvalanche ? 'true' : 'false');
    this.btnModeGhost?.classList.toggle('active', isGhost);
    this.btnModeGhost?.setAttribute('aria-pressed', isGhost ? 'true' : 'false');
    this.btnModeHalfpipe?.classList.toggle('active', isHalfpipe);
    this.btnModeHalfpipe?.setAttribute('aria-pressed', isHalfpipe ? 'true' : 'false');
    this.btnModeDaily?.classList.toggle('active', isDaily);
    this.btnModeDaily?.setAttribute('aria-pressed', isDaily ? 'true' : 'false');

    if (this.modeLevelsSub) {
      this.modeLevelsSub.textContent = `STAGE ${snap.level}/${snap.totalLevels}`;
    }
    if (this.modeEndlessSub) {
      this.modeEndlessSub.textContent =
        snap.bestDistance > 0 ? `BEST ${ytPlayables.formatNumber(snap.bestDistance)}m` : 'INFINITE';
    }
    if (this.modeAvalancheSub) {
      this.modeAvalancheSub.textContent =
        snap.avalancheBestDistance > 0 ? `BEST ${ytPlayables.formatNumber(snap.avalancheBestDistance)}m` : 'CLIFF CHASE';
    }
    if (this.modeGhostSub) {
      this.modeGhostSub.textContent =
        snap.ghost.hasSavedGhost && snap.ghost.ghostBestDistance > 0
          ? `PB ${ytPlayables.formatNumber(snap.ghost.ghostBestDistance)}m`
          : 'VS PACE';
    }
    if (this.modeHalfpipeSub) {
      this.modeHalfpipeSub.textContent =
        snap.halfpipeJam.contestBestAir > 0
          ? `AIR ${snap.halfpipeJam.contestBestAir.toFixed(1)}m`
          : 'VERT CONTEST';
    }
    if (this.modeDailySub) {
      const dc = snap.dailyChallenge;
      this.modeDailySub.textContent =
        dc.completedCount >= dc.totalCount
          ? `ALL ${dc.totalCount}/${dc.totalCount} ✓`
          : `${dc.completedCount}/${dc.totalCount} • BONUS`;
    }

    if (this.dailyTitleList) {
      this.dailyTitleList.classList.toggle('show', isDaily);
      if (isDaily) {
        const dc = snap.dailyChallenge;
        const tKey = `${dc.dateKey}:${dc.objectives.map((o) => `${o.id}:${o.completed ? 1 : 0}`).join(',')}`;
        if (tKey !== this.lastDailyTitleKey) {
          this.lastDailyTitleKey = tKey;
          this.dailyTitleList.innerHTML = dc.objectives
            .map(
              (o) =>
                `<div class="daily-title-row${o.completed ? ' done' : ''}"><span>${o.completed ? '✓' : '○'} ${o.title}</span><span class="daily-title-reward">${o.completed ? 'DONE' : `+${o.rewardShredPoints} PTS`}</span></div>`
            )
            .join('');
        }
      }
    }

    if (isAvalanche) {
      this.titleKicker.textContent = 'Avalanche Chase • Cliffside Escape';
      this.btnStart.textContent = 'OUTRUN THE AVALANCHE';
      this.btnTitleLevels.textContent = '55 STAGES & WEATHER';
      this.titleStars.textContent = `BEST ESCAPE ${ytPlayables.formatNumber(snap.avalancheBestDistance)}m  •  HIGH ${ytPlayables.formatNumber(snap.highScore)}`;
      if (this.titleStageName) {
        this.titleStageName.textContent = 'AVALANCHE CHASE • CLIFF GORGE';
      }
      if (this.titleStageTier) {
        this.titleStageTier.textContent = 'EXTREME ESCAPE';
        this.titleStageTier.style.borderColor = '#ff5b2e';
        this.titleStageTier.style.color = '#ffb499';
      }
      if (this.titleStageMeta) {
        this.titleStageMeta.innerHTML = `<span>STEEP CLIFFS • ROARING SNOW WALL</span><span>BEST ${ytPlayables.formatNumber(snap.avalancheBestDistance)}m</span>`;
      }
    } else if (isDaily) {
      const dc = snap.dailyChallenge;
      this.titleKicker.textContent = `Daily Trick Challenge • ${dc.displayDate}`;
      this.btnStart.textContent = 'START DAILY CHALLENGE';
      this.btnTitleLevels.textContent = '55 STAGES & WEATHER';
      this.titleStars.textContent = `TODAY ${dc.completedCount}/${dc.totalCount} COMPLETE  •  +${dc.allClearBonusAmount} ALL-CLEAR BONUS`;
      if (this.titleStageName) {
        this.titleStageName.textContent = `DAILY OBJECTIVES • ${dc.displayDate}`;
      }
      if (this.titleStageTier) {
        this.titleStageTier.textContent = `${dc.completedCount}/${dc.totalCount} DONE`;
        this.titleStageTier.style.borderColor = '#2ee59d';
        this.titleStageTier.style.color = '#a7f3d0';
      }
      if (this.titleStageMeta) {
        this.titleStageMeta.innerHTML = `<span>ROTATING DAILY RUN • SHRED BONUS</span><span>ALL-CLEAR +${dc.allClearBonusAmount}</span>`;
      }
    } else if (isHalfpipe) {
      this.titleKicker.textContent = 'Halfpipe Jam • 60s Vert Air Contest';
      this.btnStart.textContent = 'DROP INTO HALFPIPE';
      this.btnTitleLevels.textContent = '55 STAGES & WEATHER';
      this.titleStars.textContent = `BEST JAM ${ytPlayables.formatNumber(snap.halfpipeJam.contestBestScore)}  •  PEAK AIR ${snap.halfpipeJam.contestBestAir.toFixed(1)}m`;
      if (this.titleStageName) {
        this.titleStageName.textContent = 'HALFPIPE JAM • SUPERPIPE VERT';
      }
      if (this.titleStageTier) {
        this.titleStageTier.textContent = 'JUDGED 60s';
        this.titleStageTier.style.borderColor = '#ffca3a';
        this.titleStageTier.style.color = '#ffe680';
      }
      if (this.titleStageMeta) {
        this.titleStageMeta.innerHTML = `<span>WALL-TO-WALL AIR • JUDGE SCORES</span><span>BEST ${snap.halfpipeJam.contestBestAir.toFixed(1)}m</span>`;
      }
    } else if (isGhost) {
      this.titleKicker.textContent = 'Ghost Race • Beat Your Best Run';
      this.btnStart.textContent = 'START GHOST RACE';
      this.btnTitleLevels.textContent = '55 STAGES & WEATHER';
      this.titleStars.textContent = snap.ghost.hasSavedGhost
        ? `PB GHOST ${ytPlayables.formatNumber(snap.ghost.ghostBestDistance)}m  •  BEST ${ytPlayables.formatNumber(snap.ghost.ghostBestScore)}`
        : `NO PB SAVED YET  •  RACE PACE GHOST & SET YOUR FIRST!`;
      if (this.titleStageName) {
        this.titleStageName.textContent = snap.ghost.hasSavedGhost
          ? 'GHOST RACE • VS PERSONAL BEST'
          : 'GHOST RACE • VS PACE SETTER';
      }
      if (this.titleStageTier) {
        this.titleStageTier.textContent = 'HOLO GHOST';
        this.titleStageTier.style.borderColor = '#a78bfa';
        this.titleStageTier.style.color = '#ddd6fe';
      }
      if (this.titleStageMeta) {
        this.titleStageMeta.innerHTML = `<span>NEON SLALOM &amp; AVALANCHE</span><span>${
          snap.ghost.hasSavedGhost ? `BEAT ${snap.ghost.ghostBestDistance}m` : 'SETS 1ST PB'
        }</span>`;
      }
    } else if (isEndless) {
      this.titleKicker.textContent = 'Endless Backcountry • Neon Slalom';
      this.btnStart.textContent = 'PLAY ENDLESS RUN';
      this.btnTitleLevels.textContent = '55 STAGES & WEATHER';
      this.titleStars.textContent = `BEST DIST ${ytPlayables.formatNumber(snap.bestDistance)}m  •  HIGH ${ytPlayables.formatNumber(snap.highScore)}`;
      if (this.titleStageName) {
        this.titleStageName.textContent = 'ENDLESS SUMMIT • NEON SLALOM';
      }
      if (this.titleStageTier) {
        this.titleStageTier.textContent = 'SCALING SPEED';
        this.titleStageTier.style.borderColor = '#22d3ee';
        this.titleStageTier.style.color = '#a5f3fc';
      }
      if (this.titleStageMeta) {
        this.titleStageMeta.innerHTML = `<span>TRICK SLALOM GATES • AVALANCHE</span><span>BEST ${ytPlayables.formatNumber(snap.bestDistance)}m</span>`;
      }
    } else {
      const cfg = getLevelConfig(snap.level);
      const diff = getZoneDifficulty(cfg.zoneIndex);
      const baseKmh = Math.round(cfg.baseSpeed * 3.1);
      this.titleKicker.textContent = '55 Summit Stages • Alpine Big Air';
      this.btnStart.textContent = `PLAY LEVEL ${snap.level}`;
      this.btnTitleLevels.textContent = '55 STAGES & WEATHER';
      this.titleStars.textContent = `LVL ${snap.unlockedLevel}/${snap.totalLevels}  •  ★ ${snap.totalStars}/${snap.totalLevels * 3}  •  BEST ${ytPlayables.formatNumber(snap.highScore)}`;
      if (this.titleStageName) {
        this.titleStageName.textContent = `LVL ${snap.level} • ${cfg.name.toUpperCase()}`;
      }
      if (this.titleStageTier) {
        this.titleStageTier.textContent = `TIER ${diff.tier} • ${diff.label}`;
        this.titleStageTier.style.borderColor = diff.badgeColor;
        this.titleStageTier.style.color = diff.badgeColor;
      }
      if (this.titleStageMeta) {
        this.titleStageMeta.innerHTML = `<span>${cfg.zone.name.toUpperCase()} • ${cfg.lengthMeters}m • ${baseKmh} KM/H</span><span>TARGET ${ytPlayables.formatNumber(cfg.targetScore)}</span>`;
      }
    }

    // Gameplay HUD top bar
    if (isHalfpipe) {
      const hp = snap.halfpipeJam;
      this.hudLevelBadge.textContent = 'PIPE JAM';
      this.hudProgressFill.style.width = `${(snap.progressNorm * 100).toFixed(1)}%`;
      this.hudProgressFill.style.background =
        hp.timeLeft <= 10
          ? 'linear-gradient(90deg, #ff5b2e, #ffca3a)'
          : 'linear-gradient(90deg, #ffca3a, #fb923c)';
      this.hudDistLabel.textContent = `${hp.timeLeft.toFixed(1)}s`;
      this.hudScoreLabel.textContent = 'Jam Total / Best';
      this.hudScore.textContent = ytPlayables.formatNumber(snap.score);
      this.hudTarget.textContent = `/ ${ytPlayables.formatNumber(hp.contestBestScore)}`;
      this.hudScorePill.classList.toggle('target-met', hp.lastJudgeScore >= 9.0);
      this.hudScorePill.classList.toggle('star3-met', snap.score > 0 && snap.score >= hp.contestBestScore);
    } else if (isEndless || isAvalanche || isGhost || isDaily) {
      this.hudLevelBadge.textContent = isDaily
        ? 'DAILY'
        : isAvalanche
          ? `CHASE ${ytPlayables.formatNumber(snap.distanceMeters)}m`
          : `${ytPlayables.formatNumber(snap.distanceMeters)}m`;
      this.hudProgressFill.style.width = `${(snap.progressNorm * 100).toFixed(1)}%`;
      this.hudProgressFill.style.background = isAvalanche
        ? 'linear-gradient(90deg, #ff5b2e, #ffca3a)'
        : isDaily
          ? 'linear-gradient(90deg, #2ee59d, #ffca3a)'
          : isGhost
            ? 'linear-gradient(90deg, #a78bfa, #22d3ee)'
            : `linear-gradient(90deg, #22d3ee, ${snap.zoneAccent})`;
      this.hudDistLabel.textContent = isDaily
        ? `${snap.dailyChallenge.completedCount}/${snap.dailyChallenge.totalCount} OBJ`
        : isAvalanche
          ? `BEST ${ytPlayables.formatNumber(snap.avalancheBestDistance)}m`
          : isGhost
            ? `GHOST ${ytPlayables.formatNumber(snap.ghost.ghostBestDistance)}m`
            : `BEST ${ytPlayables.formatNumber(snap.bestDistance)}m`;
      this.hudScoreLabel.textContent = isAvalanche
        ? 'Chase Score'
        : isDaily
          ? 'Daily Score'
          : isGhost
            ? 'Ghost Score'
            : 'Score / Best';
      this.hudScore.textContent = ytPlayables.formatNumber(snap.score);
      this.hudTarget.textContent = `/ ${ytPlayables.formatNumber(snap.highScore)}`;
      this.hudScorePill.classList.toggle(
        'target-met',
        isAvalanche
          ? snap.distanceMeters > 0 && snap.distanceMeters >= snap.progress.avalancheBestDistance
          : isDaily
            ? snap.dailyChallenge.completedCount > 0
            : isGhost
              ? snap.ghost.beatingGhost
              : snap.score > 0 && snap.score >= snap.progress.endlessHighScore
      );
      this.hudScorePill.classList.toggle('star3-met', snap.score > 0 && snap.score >= snap.progress.highScore);
    } else {
      this.hudLevelBadge.textContent = `LVL ${snap.level}`;
      this.hudProgressFill.style.width = `${(snap.progressNorm * 100).toFixed(1)}%`;
      this.hudProgressFill.style.background = `linear-gradient(90deg, #22d3ee, ${snap.zoneAccent})`;
      this.hudDistLabel.textContent = `${snap.distanceRemaining}m`;
      this.hudScoreLabel.textContent = 'Score / Target';
      this.hudScore.textContent = ytPlayables.formatNumber(snap.score);
      this.hudTarget.textContent = `/ ${ytPlayables.formatNumber(snap.targetScore)}`;
      this.hudScorePill.classList.toggle('target-met', snap.score >= snap.targetScore);
      this.hudScorePill.classList.toggle('star3-met', snap.score >= snap.star3Score);
    }

    // Compact Live Daily Challenge HUD Tracker
    if (this.hudDailyTracker) {
      const showDailyHud = showPlayHud && isDaily;
      this.hudDailyTracker.classList.toggle('visible', showDailyHud);
      if (showDailyHud) {
        const dc = snap.dailyChallenge;
        const hKey = dc.objectives.map((o) => `${o.id}:${o.progress}:${o.completed ? 1 : 0}`).join('|');
        if (hKey !== this.lastDailyHudKey) {
          this.lastDailyHudKey = hKey;
          this.hudDailyTracker.innerHTML = dc.objectives
            .map((o) => {
              const progText = o.completed
                ? '✓ DONE'
                : o.target >= 1000
                  ? `${ytPlayables.formatNumber(o.progress)}/${ytPlayables.formatNumber(o.target)}`
                  : `${o.progress}/${o.target}`;
              return `<div class="dt-row${o.completed ? ' done' : ''}"><span class="dt-label">${o.completed ? '✓' : '▸'} ${o.shortTitle}</span><span class="dt-prog">${progText}</span></div>`;
            })
            .join('');
        }
      }
    }

    // Halfpipe Jam Live Air Height & Hits Pill
    if (this.hudHalfpipeBar && this.hudHpTag && this.hudHpAir && this.hudHpHits) {
      const showHpHud = snap.screen === 'playing' && isHalfpipe;
      this.hudHalfpipeBar.classList.toggle('visible', showHpHud);
      if (showHpHud) {
        const hp = snap.halfpipeJam;
        if (snap.airborne && hp.currentAirMeters > 0.6) {
          const ft = Math.round(hp.currentAirMeters * 3.28084);
          this.hudHpTag.textContent = 'LIVE AIR';
          this.hudHpAir.textContent = `${hp.currentAirMeters.toFixed(1)}m • ${ft} FT`;
        } else {
          this.hudHpTag.textContent = 'BEST AIR';
          this.hudHpAir.textContent = `${hp.bestAirMeters.toFixed(1)}m • ${hp.bestAirFeet} FT`;
        }
        this.hudHpHits.textContent =
          hp.lastJudgeScore > 0
            ? `${hp.hitsCompleted} HITS • ${hp.lastJudgeScore.toFixed(1)}`
            : `${hp.hitsCompleted} HITS`;
      }
    }

    // Live Ghost Split Pill (Ghost Race mode only)
    if (this.hudGhostBar && this.hudGhostTag && this.hudGhostGap && this.hudGhostTarget) {
      const showGhostHud = snap.screen === 'playing' && isGhost;
      this.hudGhostBar.classList.toggle('visible', showGhostHud);
      if (showGhostHud) {
        const gap = snap.ghost.gapMeters;
        const ahead = gap >= 0;
        this.hudGhostBar.classList.toggle('ahead', ahead);
        this.hudGhostBar.classList.toggle('behind', !ahead);
        this.hudGhostTag.textContent = snap.ghost.isPaceSetter ? 'PACE GHOST' : 'PB GHOST';
        this.hudGhostGap.textContent = `${ahead ? '+' : ''}${gap}m`;
        this.hudGhostTarget.textContent = snap.ghost.beatGhostRecord
          ? 'NEW RECORD!'
          : `REC ${snap.ghost.ghostBestDistance}m`;
      }
    }

    // Avalanche 4-stage proximity indicator (hidden in Halfpipe Jam contest mode)
    this.hudAvalancheBar.classList.toggle('hidden', isHalfpipe);
    const avDist = Math.max(0, Math.round(snap.avalancheDistance));
    const danger = isHalfpipe ? 0 : Math.max(0, Math.min(1, snap.avalancheDanger));
    this.hudAvalancheDist.textContent = `${avDist}m`;
    this.hudAvalancheFill.style.width = `${Math.max(8, Math.round(danger * 100))}%`;
    const isCritical = danger >= 0.8;
    const isDanger = !isCritical && danger >= 0.52;
    const isWarn = !isCritical && !isDanger && danger >= 0.22;
    this.hudAvalancheBar.classList.toggle('critical', isCritical);
    this.hudAvalancheBar.classList.toggle('danger', isDanger);
    this.hudAvalancheBar.classList.toggle('warn', isWarn);
    this.hudAvalancheTag.textContent = isCritical
      ? 'OUTRUN IT!'
      : isDanger
        ? 'AVALANCHE!'
        : isWarn
          ? 'CLOSING IN'
          : 'AVALANCHE';

    if (snap.screen === 'playing' && this.avalanchePulse) {
      const pulseOpacity = danger > 0.24 ? Math.min(0.95, Math.pow((danger - 0.24) / 0.76, 1.1)) : 0;
      this.avalanchePulse.style.opacity = pulseOpacity.toFixed(3);
      this.avalanchePulse.classList.toggle('critical', isCritical || isDanger);
    }

    if (snap.streak > 1) {
      this.streakPill.classList.add('active');
      this.streakPill.textContent = `×${snap.streak}`;
    } else {
      this.streakPill.classList.remove('active');
    }

    if (this.flarePill) {
      const showFlare = snap.screen === 'playing' && snap.isNight && snap.flareActive;
      this.flarePill.classList.toggle('active', showFlare);
      if (showFlare) {
        this.flarePill.textContent = `🔥 ${Math.ceil(snap.flareTimeLeft)}s`;
      }
    }

    // Compact Timed Stunt Challenge Neon Gate Pill
    if (this.challengePill && this.challengeBadge && this.challengePrompt && this.challengeMeta && this.challengeFill) {
      const ch = snap.screen === 'playing' ? snap.activeChallenge : null;
      if (ch) {
        this.challengePill.style.setProperty('--ch-accent', ch.accentHex);
        this.challengePill.classList.add('show');
        this.challengePill.classList.toggle('ready', ch.status === 'ready');
        this.challengePill.classList.toggle('completed', ch.status === 'completed');
        this.challengePill.classList.toggle('failed', ch.status === 'failed');

        if (ch.status === 'completed') {
          this.challengeBadge.textContent = 'CLEAR!';
          this.challengePrompt.textContent = `${ch.shortLabel} GATE CLEARED!`;
          this.challengeMeta.textContent = `+${ch.bonusPoints}`;
          this.challengeFill.style.width = '100%';
        } else if (ch.status === 'failed') {
          this.challengeBadge.textContent = 'MISSED';
          this.challengePrompt.textContent = `${ch.shortLabel} GATE MISSED`;
          this.challengeMeta.textContent = '0 pts';
          this.challengeFill.style.width = '0%';
        } else if (ch.status === 'ready') {
          this.challengeBadge.textContent = 'LOCKED!';
          this.challengePrompt.textContent = `CLEAR NEON GATE! (+${ch.bonusPoints})`;
          this.challengeMeta.textContent = `${ch.distanceMeters}m`;
          this.challengeFill.style.width = '100%';
        } else {
          this.challengeBadge.textContent = 'STUNT';
          this.challengePrompt.textContent = ch.prompt;
          this.challengeMeta.textContent = `${ch.timeLeft.toFixed(1)}s • ${ch.distanceMeters}m`;
          const pct = ch.timeLimit > 0 ? Math.max(0, Math.min(100, (ch.timeLeft / ch.timeLimit) * 100)) : 0;
          this.challengeFill.style.width = `${pct.toFixed(1)}%`;
        }
      } else {
        this.challengePill.classList.remove('show', 'ready', 'completed', 'failed');
      }
    }

    // Action button & contextual mid-air grab bar
    const showGrabBar = snap.screen === 'playing' && snap.airborne && !snap.grinding;
    this.grabBar?.classList.toggle('visible', showGrabBar);
    this.liveHint.classList.toggle('hidden', showGrabBar);
    this.grabIndyBtn?.classList.toggle('active', snap.activeGrab === 'indy');
    this.grabMelonBtn?.classList.toggle('active', snap.activeGrab === 'melon');
    this.grabMethodBtn?.classList.toggle('active', snap.activeGrab === 'method');
    this.grabStalefishBtn?.classList.toggle('active', snap.activeGrab === 'stalefish');
    this.grabJapanBtn?.classList.toggle('active', snap.activeGrab === 'japan_air');

    if (snap.grinding) {
      this.actionBtn.classList.remove('airborne');
      this.actionBtn.classList.add('grinding');
      this.actionBtn.textContent = 'OLLIE!';
    } else if (snap.airborne) {
      this.actionBtn.classList.remove('grinding');
      this.actionBtn.classList.add('airborne');
      const grabBtnLabel =
        snap.activeGrab === 'japan_air'
          ? 'JAPAN!'
          : snap.activeGrab === 'stalefish'
            ? 'STALE!'
            : snap.activeGrab === 'method'
              ? 'METHOD!'
              : snap.activeGrab === 'melon'
                ? 'MELON!'
                : snap.activeGrab === 'indy'
                  ? 'INDY!'
                  : snap.activeGrab === 'nosegrab'
                    ? 'NOSE!'
                    : snap.activeGrab === 'tailgrab'
                      ? 'TAIL!'
                      : 'GRAB';
      this.actionBtn.textContent = grabBtnLabel;
    } else {
      this.actionBtn.classList.remove('airborne', 'grinding');
      this.actionBtn.textContent = snap.nearRamp ? 'POP!' : 'POP';
    }

    // Contextual hint
    if (snap.heliRescuing) {
      this.liveHint.textContent = 'HELI RESCUE! Air-lifting clear of the avalanche!';
    } else if (snap.nitroActive) {
      this.liveHint.textContent = `NITRO BOOST! ${snap.nitroTimeLeft.toFixed(1)}s`;
    } else if (snap.slalomBoostActive) {
      this.liveHint.textContent = `NEON SLALOM BOOST! ×${snap.streak} MULTIPLIER!`;
    } else if (snap.grinding) {
      this.liveHint.textContent = this.isTouch
        ? `${snap.grindLabel || 'GRIND'}! Drag L/R Boardslide • Down Tailpress`
        : `${snap.grindLabel || 'GRIND'}! A/D Boardslide • S Tailpress • SPACE Pop`;
    } else if (isCritical) {
      this.liveHint.textContent = snap.heliRescueReady
        ? 'AVALANCHE CRITICAL! Rescue Heli standing by!'
        : 'OUTRUN THE AVALANCHE! Stomp clean landings!';
    } else if (isDanger) {
      this.liveHint.textContent = 'AVALANCHE CLOSE! Keep your speed up!';
    } else if (snap.inHalfpipe) {
      this.liveHint.textContent = this.isTouch
        ? 'HALFPIPE! Carve walls & grind the coping lip!'
        : 'HALFPIPE! Hold A/D to carve walls & grind the lip';
    } else if (snap.onIce) {
      this.liveHint.textContent = 'GLACIER ICE! Speed Boost!';
    } else if (snap.isNight && snap.flareActive) {
      this.liveHint.textContent = 'NIGHT RUN • Grab Flare Sticks & hit Neon Gates!';
    } else if (isEndless || isGhost) {
      this.liveHint.textContent = 'Spin or Grab through Neon Slalom Gates for Speed + Mult!';
    } else {
      this.liveHint.textContent = this.defaultHint;
    }

    // Dynamic Combo Multiplier Badge & Live Combo Chain
    const inTrickState = snap.airborne || snap.grinding;
    const hasActiveCombo = inTrickState && (snap.comboLabels.length > 0 || snap.pendingPoints > 0);
    if (hasActiveCombo) {
      const chainText = snap.comboLabels.slice(-3).join(' + ');
      const fallback = snap.grinding ? snap.grindLabel || 'RAIL GRIND' : 'BIG AIR';
      this.comboChain.textContent = `${chainText || fallback} • +${snap.pendingPoints}`;
      this.comboChain.classList.add('show');

      // Show dynamic multiplier badge when chaining tricks or riding a streak
      const mult = Math.max(1, snap.streak);
      const count = Math.max(1, snap.comboCount);
      const showBadge = mult > 1 || count >= 1;
      if (showBadge) {
        this.comboMultNum.textContent = `×${mult}`;
        this.comboMultLabel.textContent = count > 1 ? `${count} TRICK COMBO` : mult > 1 ? 'STREAK MULT' : 'BIG AIR';
        this.comboMultBadge.classList.add('show');
        this.comboMultBadge.classList.toggle('tier-hot', mult >= 3 && mult < 5);
        this.comboMultBadge.classList.toggle('tier-blazing', mult >= 5 && mult < 7);
        this.comboMultBadge.classList.toggle('tier-legend', mult >= 7 || count >= 4);

        const displayKey = `${mult}:${count}`;
        if (displayKey !== this.lastComboDisplayKey) {
          this.lastComboDisplayKey = displayKey;
          this.comboMultBadge.classList.remove('pop');
          void this.comboMultBadge.offsetWidth;
          this.comboMultBadge.classList.add('pop');
        }
      }
    } else if (!inTrickState) {
      this.comboChain.classList.remove('show');
      this.comboMultBadge.classList.remove('show', 'tier-hot', 'tier-blazing', 'tier-legend', 'pop');
      this.lastComboDisplayKey = '';
    }

    // Landing alignment gauge
    this.alignGauge.classList.toggle('visible', showPlayHud && snap.airborne);
    if (showPlayHud && snap.airborne) {
      const pct = 50 + Math.max(-1, Math.min(1, snap.alignNorm)) * 46;
      this.alignNeedle.style.left = `${pct.toFixed(1)}%`;
    }

    // Dynamic speed lines, reactive frost lens vignette, slow-mo vignette & cinematic letterbox bars
    this.speedLines.style.opacity = showPlayHud ? (snap.speedIntensity * 0.72).toFixed(3) : '0';
    this.speedLines.classList.toggle('nitro', snap.nitroActive || snap.slalomBoostActive);
    if (this.frostVignette) {
      const frostVis = showPlayHud
        ? Math.max(0, Math.min(0.92, snap.frostIntensity * 0.88))
        : snap.screen === 'title' && !snap.garageOpen && (snap.weather === 'blizzard' || snap.mode === 'avalanche')
          ? Math.min(0.45, snap.frostIntensity * 0.55)
          : 0;
      this.frostVignette.style.opacity = frostVis.toFixed(3);
    }
    if (this.slowmoVignette) {
      const slowVis = snap.replayActive ? 0.65 : showPlayHud ? snap.slowMoIntensity * 0.92 : 0;
      this.slowmoVignette.style.opacity = slowVis.toFixed(3);
    }
    if (this.cinemaBars) {
      const barAmt = snap.replayActive
        ? 1
        : showHeliIntro
          ? 0.88
          : showPlayHud
            ? Math.max(0, Math.min(1, snap.cameraCutBlend))
            : 0;
      this.cinemaBars.style.setProperty('--cinema', barAmt.toFixed(3));
    }

    // Run Summary Card (Halfpipe Jam vs Ghost Race vs Avalanche Chase vs Endless Runner vs 55 Levels)
    if (snap.screen === 'gameover') {
      if (this.btnRewardRevive) {
        this.btnRewardRevive.classList.toggle('hidden', !snap.canRewardSecondWind);
        if (!snap.adInProgress) {
          this.btnRewardRevive.disabled = false;
          this.btnRewardRevive.textContent = '📺 SECOND WIND (AD)';
        }
      }
      if (this.btnSummaryDoubleShred) {
        this.btnSummaryDoubleShred.classList.toggle('hidden', !snap.canRewardDoubleShred);
        if (!snap.adInProgress) {
          this.btnSummaryDoubleShred.disabled = false;
          this.btnSummaryDoubleShred.textContent = '📺 2× SHRED PTS (AD)';
        }
      }
      if (this.summaryShredEarned) {
        const showPts = snap.runShredPointsEarned > 0;
        this.summaryShredEarned.classList.toggle('show', showPts);
        if (showPts) {
          this.summaryShredEarned.textContent = `+${ytPlayables.formatNumber(snap.runShredPointsEarned)} SHRED PTS`;
        }
      }
      if (this.btnWatchReplay) {
        this.btnWatchReplay.classList.toggle('hidden', !snap.hasHighlights);
      }
      if (isHalfpipe) {
        const hp = snap.halfpipeJam;
        this.summaryKicker.textContent = `HALFPIPE JAM • ${hp.hitsCompleted} VERT HITS`;
        this.summaryTitle.textContent = hp.avgJudgeScore >= 9.2 ? 'GOLD MEDAL RUN!' : 'HALFPIPE JAM COMPLETE!';
        this.summaryTitle.classList.remove('failed');
        this.summaryStars.classList.add('hidden');
        this.summaryScore.textContent = ytPlayables.formatNumber(snap.score);
        this.summaryTargetNote.textContent = `Peak Air: ${hp.bestAirMeters.toFixed(1)}m (${hp.bestAirFeet} FT)  •  Avg Judge: ${
          hp.avgJudgeScore > 0 ? hp.avgJudgeScore.toFixed(1) : '—'
        }  •  Best: ${ytPlayables.formatNumber(hp.contestBestScore)}`;
        this.newBestTag.textContent = snap.isNewBestDistance ? 'NEW BEST AIR HEIGHT!' : 'NEW HALFPIPE RECORD!';
        this.newBestTag.classList.toggle('show', snap.isNewBest || snap.isNewBestDistance);
        this.statBestCombo.textContent = ytPlayables.formatNumber(snap.stats.bestCombo);
        this.statStomped.textContent = String(hp.hitsCompleted);
        this.statPerfect.textContent = hp.avgJudgeScore > 0 ? hp.avgJudgeScore.toFixed(1) : '—';
        this.statMaxAir.textContent = `${hp.bestAirMeters.toFixed(1)}m`;
        this.btnNextLevel.classList.add('hidden');
        this.btnRestart.textContent = 'DROP IN AGAIN';
        this.btnSummaryLevels.textContent = 'STAGES';
      } else if (isAvalanche) {
        this.summaryKicker.textContent = `AVALANCHE CHASE • ${snap.zoneName.toUpperCase()}`;
        this.summaryTitle.textContent = snap.caughtByAvalanche
          ? 'BURIED BY THE AVALANCHE!'
          : 'AVALANCHE RUN OVER';
        this.summaryTitle.classList.toggle('failed', snap.caughtByAvalanche);
        this.summaryStars.classList.add('hidden');
        this.summaryScore.textContent = `${ytPlayables.formatNumber(snap.distanceMeters)}m`;
        this.summaryTargetNote.textContent = `Best Escape: ${ytPlayables.formatNumber(snap.avalancheBestDistance)}m  •  Score: ${ytPlayables.formatNumber(snap.score)}`;
        const showRecord = snap.isNewBestDistance || snap.isNewBest;
        this.newBestTag.textContent = snap.isNewBestDistance ? 'NEW BEST ESCAPE DISTANCE!' : 'NEW CHASE HIGH SCORE!';
        this.newBestTag.classList.toggle('show', showRecord);
        this.statBestCombo.textContent = ytPlayables.formatNumber(snap.stats.bestCombo);
        this.statStomped.textContent = String(snap.stats.tricksStomped);
        this.statPerfect.textContent = String(snap.stats.perfectLandings);
        this.statMaxAir.textContent = `${snap.stats.maxAirMeters}m`;
        this.btnNextLevel.classList.add('hidden');
        this.btnRestart.textContent = 'OUTRUN AGAIN';
        this.btnSummaryLevels.textContent = 'STAGES';
      } else if (isGhost) {
        const beat = snap.ghost.beatGhostRecord;
        this.summaryKicker.textContent = `GHOST RACE • ${snap.zoneName.toUpperCase()}`;
        this.summaryTitle.textContent = beat
          ? 'GHOST BEATEN!'
          : snap.caughtByAvalanche
            ? 'AVALANCHE CAUGHT YOU!'
            : 'GHOST RACE COMPLETE';
        this.summaryTitle.classList.toggle('failed', !beat);
        this.summaryStars.classList.add('hidden');
        this.summaryScore.textContent = `${ytPlayables.formatNumber(snap.distanceMeters)}m`;
        this.summaryTargetNote.textContent = beat
          ? `New Personal Best Ghost Saved!  •  Score: ${ytPlayables.formatNumber(snap.score)}  •  Slalom Gates: ${snap.slalomGatesCleared}`
          : `Ghost PB: ${ytPlayables.formatNumber(snap.ghost.ghostBestDistance)}m  •  Score: ${ytPlayables.formatNumber(snap.score)}  •  Slalom: ${snap.slalomGatesCleared}`;
        this.newBestTag.textContent = beat ? 'NEW PERSONAL BEST GHOST!' : 'NEW HIGH SCORE!';
        this.newBestTag.classList.toggle('show', beat || snap.isNewBest);
        this.statBestCombo.textContent = ytPlayables.formatNumber(snap.stats.bestCombo);
        this.statStomped.textContent = String(snap.stats.tricksStomped);
        this.statPerfect.textContent = String(snap.stats.perfectLandings);
        this.statMaxAir.textContent = `${snap.stats.maxAirMeters}m`;
        this.btnNextLevel.classList.add('hidden');
        this.btnRestart.textContent = 'RACE GHOST AGAIN';
        this.btnSummaryLevels.textContent = 'STAGES';
      } else if (isDaily) {
        const dc = snap.dailyChallenge;
        this.summaryKicker.textContent = `DAILY CHALLENGE • ${dc.displayDate}`;
        this.summaryTitle.textContent =
          dc.completedCount >= dc.totalCount
            ? 'ALL DAILY GOALS CLEAR!'
            : snap.caughtByAvalanche
              ? 'DAILY RUN COMPLETE'
              : 'DAILY RUN COMPLETE';
        this.summaryTitle.classList.toggle('failed', dc.completedCount === 0 && snap.caughtByAvalanche);
        this.summaryStars.classList.add('hidden');
        this.summaryScore.textContent = `${dc.completedCount}/${dc.totalCount} GOALS`;
        this.summaryTargetNote.textContent = `Score: ${ytPlayables.formatNumber(snap.score)}  •  Distance: ${ytPlayables.formatNumber(snap.distanceMeters)}m  •  Daily Bonus: +${ytPlayables.formatNumber(dc.bonusEarnedThisRun)} Shred`;
        this.newBestTag.textContent = 'DAILY SHRED BONUS EARNED!';
        this.newBestTag.classList.toggle('show', dc.bonusEarnedThisRun > 0);
        this.statBestCombo.textContent = ytPlayables.formatNumber(snap.stats.bestCombo);
        this.statStomped.textContent = String(snap.stats.tricksStomped);
        this.statPerfect.textContent = String(snap.stats.perfectLandings);
        this.statMaxAir.textContent = `${snap.stats.maxAirMeters}m`;
        this.btnNextLevel.classList.add('hidden');
        this.btnRestart.textContent = 'SHRED DAILY AGAIN';
        this.btnSummaryLevels.textContent = 'STAGES';
      } else if (isEndless) {
        this.summaryKicker.textContent = `ENDLESS RUN • ${snap.zoneName.toUpperCase()}`;
        this.summaryTitle.textContent = snap.caughtByAvalanche
          ? 'AVALANCHE CAUGHT YOU!'
          : 'ENDLESS RUN OVER';
        this.summaryTitle.classList.toggle('failed', snap.caughtByAvalanche);
        this.summaryStars.classList.add('hidden');
        this.summaryScore.textContent = `${ytPlayables.formatNumber(snap.distanceMeters)}m`;
        this.summaryTargetNote.textContent = `Best: ${ytPlayables.formatNumber(snap.bestDistance)}m  •  Score: ${ytPlayables.formatNumber(snap.score)}  •  Slalom: ${snap.slalomGatesCleared}`;
        const showRecord = snap.isNewBestDistance || snap.isNewBest;
        this.newBestTag.textContent = snap.isNewBestDistance ? 'NEW BEST DISTANCE!' : 'NEW HIGH SCORE!';
        this.newBestTag.classList.toggle('show', showRecord);
        this.statBestCombo.textContent = ytPlayables.formatNumber(snap.stats.bestCombo);
        this.statStomped.textContent = String(snap.stats.tricksStomped);
        this.statPerfect.textContent = String(snap.stats.perfectLandings);
        this.statMaxAir.textContent = `${snap.stats.maxAirMeters}m`;
        this.btnNextLevel.classList.add('hidden');
        this.btnRestart.textContent = 'RUN AGAIN';
        this.btnSummaryLevels.textContent = 'STAGES';
      } else {
        this.summaryStars.classList.remove('hidden');
        this.summaryKicker.textContent = `LEVEL ${snap.level} • ${snap.levelName.toUpperCase()}`;
        this.summaryTitle.textContent = snap.caughtByAvalanche
          ? 'CAUGHT BY THE AVALANCHE!'
          : snap.levelPassed
            ? 'LEVEL COMPLETE!'
            : 'TARGET MISSED';
        this.summaryTitle.classList.toggle('failed', !snap.levelPassed);

        const starsHtml = [1, 2, 3]
          .map((i) => `<span class="star-icon${i <= snap.starsEarned ? ' lit' : ''}">★</span>`)
          .join('');
        this.summaryStars.innerHTML = starsHtml;

        this.summaryScore.textContent = ytPlayables.formatNumber(snap.score);
        this.summaryTargetNote.textContent = snap.caughtByAvalanche
          ? 'Keep your speed up & stomp clean landings to outrun it!'
          : snap.levelPassed
            ? `Target: ${ytPlayables.formatNumber(snap.targetScore)}  •  3★: ${ytPlayables.formatNumber(snap.star3Score)}`
            : `Need ${ytPlayables.formatNumber(snap.targetScore)} pts to clear Level ${snap.level}`;

        this.newBestTag.textContent = 'NEW ALL-TIME BEST!';
        this.newBestTag.classList.toggle('show', snap.isNewBest);
        this.statBestCombo.textContent = ytPlayables.formatNumber(snap.stats.bestCombo);
        this.statStomped.textContent = String(snap.stats.tricksStomped);
        this.statPerfect.textContent = String(snap.stats.perfectLandings);
        this.statMaxAir.textContent = `${snap.stats.maxAirMeters}m`;

        const hasNext = snap.levelPassed && snap.level < snap.totalLevels;
        this.btnNextLevel.classList.toggle('hidden', !hasNext);
        this.btnNextLevel.textContent = `NEXT: LEVEL ${snap.level + 1}`;
        this.btnRestart.textContent = snap.levelPassed ? 'REPLAY' : 'RETRY LEVEL';
        this.btnSummaryLevels.textContent = 'LEVELS';
      }
    }
  }

  private showJudgeScore(ev: JudgeScoreEvent): void {
    if (!this.judgeScorePopup || !this.jsNum || !this.jsVerdict || !this.jsReaction || !this.jsMeta) return;
    const verdict = ev.label.replace(/^[0-9.]+\s*/, '') || 'CLEAN!';
    this.jsNum.textContent = ev.score.toFixed(1);
    this.jsVerdict.textContent = verdict;
    this.jsReaction.textContent = ev.reaction;
    const parts: string[] = [`${ev.airHeightMeters.toFixed(1)}m (${ev.airHeightFeet} FT)`];
    if (ev.wallTransfer) parts.push('WALL-TO-WALL');
    parts.push(`+${ytPlayables.formatNumber(ev.totalPoints)}`);
    this.jsMeta.textContent = parts.join(' • ');

    this.judgeScorePopup.classList.remove('show', 'perfect');
    if (ev.score >= 9.5) {
      this.judgeScorePopup.classList.add('perfect');
    }
    void this.judgeScorePopup.offsetWidth;
    this.judgeScorePopup.classList.add('show');

    if (this.judgeTimer !== null) {
      window.clearTimeout(this.judgeTimer);
    }
    this.judgeTimer = window.setTimeout(() => {
      this.judgeScorePopup?.classList.remove('show', 'perfect');
      this.judgeTimer = null;
    }, 1850);
  }

  private showTrickPopup(ev: TrickPopupEvent): void {
    const item = document.createElement('div');
    item.className = `trick-popup-item tier-${ev.tier}${ev.variant ? ` grab-${ev.variant}` : ''}`;

    const badgeHtml = ev.badge ? `<span class="tp-badge">${ev.badge}</span>` : '';
    const ptsHtml = ev.points ? `<span class="tp-pts">+${ev.points}</span>` : '';
    item.innerHTML = `${badgeHtml}<span class="tp-name">${ev.name}</span>${ptsHtml}`;

    // Keep at most 3 simultaneous trick popups stacked cleanly
    while (this.trickPopupFeed.children.length >= 3) {
      this.trickPopupFeed.firstElementChild?.remove();
    }
    this.trickPopupFeed.appendChild(item);

    const fadeTimer = window.setTimeout(() => {
      this.popupTimers.delete(fadeTimer);
      item.classList.add('fade-out');
      const removeTimer = window.setTimeout(() => {
        this.popupTimers.delete(removeTimer);
        item.remove();
      }, 240);
      this.popupTimers.add(removeTimer);
    }, 980);
    this.popupTimers.add(fadeTimer);
  }

  private showCallout(ev: CalloutEvent): void {
    this.trickBanner.textContent = ev.subtitle ? `${ev.title} ${ev.subtitle}` : ev.title;
    this.trickBanner.classList.remove('perfect', 'clean', 'wipeout', 'show');
    if (ev.tone !== 'neutral') {
      this.trickBanner.classList.add(ev.tone);
    }
    void this.trickBanner.offsetWidth;
    this.trickBanner.classList.add('show');

    if (this.bannerTimer !== null) {
      window.clearTimeout(this.bannerTimer);
    }
    this.bannerTimer = window.setTimeout(() => {
      this.trickBanner.classList.remove('show');
      this.bannerTimer = null;
    }, 1150);
  }

  private photoFilterChanged(filter: PhotoFilterId): boolean {
    return filter !== this.lastPhotoFilter;
  }
}
