import { SnowSummitGame } from './game';
import { HudController } from './hud';
import { ytPlayables } from './ytPlayables';

let activeGame: SnowSummitGame | null = null;
let activeHud: HudController | null = null;
let unloadRegistered = false;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function teardown(releaseContext = false): void {
  if (activeHud) {
    activeHud.dispose();
    activeHud = null;
  }
  if (activeGame) {
    activeGame.dispose(releaseContext);
    activeGame = null;
  }
}

function setFallbackVisible(visible: boolean): void {
  const fallback = document.getElementById('webgl-fallback');
  const titleOverlay = document.getElementById('title-overlay');
  if (fallback) {
    fallback.classList.toggle('hidden', !visible);
  }
  if (titleOverlay && visible) {
    titleOverlay.classList.add('hidden');
  }
}

async function createGameWithRetry(actionBtn: HTMLButtonElement): Promise<SnowSummitGame | null> {
  const retryDelays = [0, 220, 550];
  let lastError: unknown = null;

  for (let i = 0; i < retryDelays.length; i++) {
    if (retryDelays[i] > 0) {
      await delay(retryDelays[i]);
    }
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    if (!canvas) return null;
    try {
      return new SnowSummitGame(canvas, actionBtn);
    } catch (err) {
      lastError = err;
    }
  }

  console.warn('Snow Summit Stunts: WebGL initialization failed after retries.', lastError);
  return null;
}

async function boot(): Promise<void> {
  ytPlayables.installHealthHooks();
  teardown(true);
  setFallbackVisible(false);

  try {
    await Promise.race([document.fonts.ready, delay(350)]);
  } catch {
    // Continue even if font readiness fails
  }

  const actionBtn = document.getElementById('action-btn') as HTMLButtonElement | null;
  if (!actionBtn) return;

  const game = await createGameWithRetry(actionBtn);
  if (!game) {
    ytPlayables.logError();
    setFallbackVisible(true);
    ytPlayables.notifyFirstFrameReady();
    ytPlayables.notifyGameReady();
    return;
  }

  activeGame = game;
  activeHud = new HudController(game.events, {
    onStart: () => game.startRun(),
    onRestart: () => {
      void game.restartWithAd();
    },
    onReturnToMenu: () => game.returnToMenu(),
    onNextLevel: () => {
      void game.nextLevelWithAd();
    },
    onClaimSecondWind: () => game.claimRewardedSecondWind(),
    onClaimDoubleShred: () => game.claimRewardedDoubleShred(),
    onClaimGarageShred: () => game.claimRewardedGarageShred(),
    onSelectMode: (mode) => game.setMode(mode),
    onSelectLevel: (level: number) => game.selectLevel(level),
    onSelectWeather: (weather) => game.setWeather(weather),
    onOpenGarage: () => game.openGarage(),
    onCloseGarage: () => game.closeGarage(),
    onRotateGarage: (deltaYaw) => game.rotateGarage(deltaYaw),
    onPreviewGarage: (cat, id) => game.previewGarageItem(cat, id),
    onSelectGarage: (cat, id) => game.selectOrUnlockGarageItem(cat, id),
    onWatchReplay: () => {
      game.startHighlightReel();
    },
    onSkipReplay: () => game.skipHighlightReel(),
    onTogglePhotoMode: () => game.togglePhotoMode(),
    onOrbitPhoto: (dyaw, dpitch) => game.orbitPhotoMode(dyaw, dpitch),
    onSetPhotoZoom: (dist) => game.setPhotoZoom(dist),
    onResetPhotoAngle: () => game.resetPhotoAngle(),
    onSetPhotoFilter: (filter) => game.setPhotoFilter(filter),
    onCapturePhoto: () => game.capturePhoto(),
    onPause: () => window.game?.pause(),
    onResume: () => window.game?.resume(),
    onToggleMute: () => game.toggleMute(),
    onCycleRadio: () => game.cycleRadioStation(),
    onSkipHeliIntro: () => game.skipHeliIntro(),
    onToggleTilt: () => game.input.toggleTilt(),
    isTiltSupported: () => game.input.isTiltSupported(),
  });

  if (!unloadRegistered) {
    unloadRegistered = true;
    const onUnload = () => teardown(true);
    window.addEventListener('pagehide', onUnload);
    window.addEventListener('beforeunload', onUnload);

    const retryBtn = document.getElementById('btn-webgl-retry');
    retryBtn?.addEventListener('click', () => {
      void boot();
    });
  }

  game.start();
}

void boot();
