import { GrabType } from './types';
import { ytPlayables } from './ytPlayables';

export interface InputState {
  steerX: number; // -1..1 (carve on ground, spin in air)
  flipY: number;  // -1..1 (front/backflip in air)
  leanY: number;  // -1..1 (-1 lean back for tailpress, +1 lean forward)
  grabHeld: boolean;
  grabType: GrabType; // 'none' = auto/neutral, otherwise explicit grab variation
  jumpQueued: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private pointerActive = false;
  private pointerId = -1;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerDownTime = 0;
  private dragHoldSteer = 0;
  private dragImpulseSteer = 0;
  private dragHoldFlip = 0;
  private dragImpulseFlip = 0;

  private actionBtnHeld = false;
  private touchGrabBtn: GrabType = 'none';
  private touchFlipHeld = false;
  private jumpQueued = false;
  private externalSpin: number | null = null;
  private externalFlip: number | null = null;
  private externalGrab: boolean | null = null;
  private externalGrabType: GrabType | null = null;

  // DeviceOrientation tilt support
  private tiltEnabled = false;
  private tiltSteer = 0;
  private tiltFlip = 0;
  private baseBeta: number | null = null;
  private orientationAttached = false;

  private canvas: HTMLCanvasElement;
  private actionBtn: HTMLButtonElement;
  private onUserGesture: () => void;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundOrientation: (e: DeviceOrientationEvent) => void;
  private boundActionDown: (e: Event) => void;
  private boundActionUp: () => void;
  private grabBtnCleanups: (() => void)[] = [];

  private static shapeResponse(raw: number, deadzone: number, exponent: number): number {
    const abs = Math.abs(raw);
    if (abs <= deadzone) return 0;
    const norm = Math.min(1, (abs - deadzone) / (1 - deadzone));
    return Math.sign(raw) * Math.pow(norm, exponent);
  }

  constructor(canvas: HTMLCanvasElement, actionBtn: HTMLButtonElement, onUserGesture: () => void) {
    this.canvas = canvas;
    this.actionBtn = actionBtn;
    this.onUserGesture = onUserGesture;

    this.boundKeyDown = (e) => {
      this.onUserGesture();
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.keys.has(e.code) && e.code === 'Space') {
        this.jumpQueued = true;
      }
      this.keys.add(e.code);
    };

    this.boundKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this.boundPointerDown = (e) => {
      this.onUserGesture();
      if (this.pointerActive) return;
      this.pointerActive = true;
      this.pointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.pointerStartX = e.clientX;
      this.pointerStartY = e.clientY;
      this.pointerDownTime = performance.now();
      this.dragHoldSteer = 0;
      this.dragImpulseSteer = 0;
      this.dragHoldFlip = 0;
      this.dragImpulseFlip = 0;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    };

    this.boundPointerMove = (e) => {
      if (!this.pointerActive || e.pointerId !== this.pointerId) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const w = Math.max(240, window.innerWidth);
      const rawHoldX = Math.max(-1, Math.min(1, (e.clientX - this.pointerStartX) / (w * 0.19)));
      this.dragHoldSteer = InputManager.shapeResponse(rawHoldX, 0.05, 1.2);
      this.dragImpulseSteer = Math.max(-0.55, Math.min(0.55, this.dragImpulseSteer * 0.5 + (dx / w) * 6.5));

      const h = Math.max(360, window.innerHeight);
      const rawHoldY = Math.max(-1, Math.min(1, -(e.clientY - this.pointerStartY) / (h * 0.18)));
      this.dragHoldFlip = InputManager.shapeResponse(rawHoldY, 0.07, 1.2);
      this.dragImpulseFlip = Math.max(-0.5, Math.min(0.5, this.dragImpulseFlip * 0.5 - (dy / h) * 5.4));
    };

    this.boundPointerUp = (e) => {
      if (!this.pointerActive || e.pointerId !== this.pointerId) return;
      const elapsed = performance.now() - this.pointerDownTime;
      const dist = Math.hypot(e.clientX - this.pointerStartX, e.clientY - this.pointerStartY);
      if (elapsed < 240 && dist < 24) {
        this.jumpQueued = true;
      }
      this.pointerActive = false;
      this.pointerId = -1;
      this.dragHoldSteer = 0;
      this.dragImpulseSteer = 0;
      this.dragHoldFlip = 0;
      this.dragImpulseFlip = 0;
    };

    this.boundOrientation = (e) => {
      if (!this.tiltEnabled) return;
      if (typeof e.gamma === 'number') {
        // Phone roll left/right (-30..+30 deg) with smooth deadzone & low-pass filter
        const raw = Math.max(-1, Math.min(1, e.gamma / 30));
        const shaped = InputManager.shapeResponse(raw, 0.11, 1.3);
        this.tiltSteer += (shaped - this.tiltSteer) * 0.36;
      }
      if (typeof e.beta === 'number') {
        if (this.baseBeta === null) this.baseBeta = e.beta;
        const diff = e.beta - this.baseBeta;
        const rawFlip = Math.max(-1, Math.min(1, -diff / 30));
        const shapedFlip = InputManager.shapeResponse(rawFlip, 0.22, 1.35);
        this.tiltFlip += (shapedFlip - this.tiltFlip) * 0.32;
      }
    };

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    this.canvas.addEventListener('pointermove', this.boundPointerMove);
    this.canvas.addEventListener('pointerup', this.boundPointerUp);
    this.canvas.addEventListener('pointercancel', this.boundPointerUp);

    // Thumb POP/GRAB button
    this.boundActionDown = (e: Event) => {
      e.preventDefault();
      this.onUserGesture();
      this.actionBtnHeld = true;
      this.jumpQueued = true;
      this.actionBtn.classList.add('pressed');
    };
    this.boundActionUp = () => {
      this.actionBtnHeld = false;
      this.touchGrabBtn = 'none';
      this.touchFlipHeld = false;
      this.actionBtn.classList.remove('pressed');
      document.querySelectorAll('.grab-pill-btn.pressed').forEach((el) => el.classList.remove('pressed'));
    };
    this.actionBtn.addEventListener('pointerdown', this.boundActionDown);
    window.addEventListener('pointerup', this.boundActionUp);
    window.addEventListener('pointercancel', this.boundActionUp);

    // Contextual mid-air pro grab variation buttons
    const grabBindings: Array<{ id: string; type: GrabType }> = [
      { id: 'grab-indy', type: 'indy' },
      { id: 'grab-melon', type: 'melon' },
      { id: 'grab-method', type: 'method' },
      { id: 'grab-stalefish', type: 'stalefish' },
      { id: 'grab-japan', type: 'japan_air' },
    ];
    for (const binding of grabBindings) {
      const btn = document.getElementById(binding.id);
      if (!btn) continue;
      const onDown = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.onUserGesture();
        this.touchGrabBtn = binding.type;
        btn.classList.add('pressed');
      };
      btn.addEventListener('pointerdown', onDown);
      this.grabBtnCleanups.push(() => btn.removeEventListener('pointerdown', onDown));
    }

    // Contextual mid-air Flip / Off-Axis button
    const flipBtn = document.getElementById('trick-flip');
    if (flipBtn) {
      const onFlipDown = (e: Event) => {
        e.preventDefault();
        e.stopPropagation();
        this.onUserGesture();
        this.touchFlipHeld = true;
        flipBtn.classList.add('pressed');
      };
      flipBtn.addEventListener('pointerdown', onFlipDown);
      this.grabBtnCleanups.push(() => flipBtn.removeEventListener('pointerdown', onFlipDown));
    }
  }

  public isTiltSupported(): boolean {
    if (ytPlayables.isInPlayablesEnv()) return false;
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    const doc = document as unknown as {
      permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
      featurePolicy?: { allowsFeature?: (name: string) => boolean };
    };
    try {
      if (doc.permissionsPolicy?.allowsFeature && !doc.permissionsPolicy.allowsFeature('accelerometer')) {
        return false;
      }
      if (doc.featurePolicy?.allowsFeature && !doc.featurePolicy.allowsFeature('accelerometer')) {
        return false;
      }
    } catch {
      return false;
    }
    return true;
  }

  public async toggleTilt(): Promise<boolean> {
    this.onUserGesture();
    if (this.tiltEnabled) {
      this.tiltEnabled = false;
      this.tiltSteer = 0;
      this.tiltFlip = 0;
      if (this.orientationAttached) {
        window.removeEventListener('deviceorientation', this.boundOrientation);
        this.orientationAttached = false;
      }
      return false;
    }

    if (!this.isTiltSupported()) {
      return false;
    }

    const devOrient = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOrient?.requestPermission === 'function') {
      try {
        const res = await devOrient.requestPermission();
        if (res !== 'granted') return false;
      } catch {
        return false;
      }
    }
    this.baseBeta = null;
    this.tiltEnabled = true;
    if (!this.orientationAttached) {
      window.addEventListener('deviceorientation', this.boundOrientation);
      this.orientationAttached = true;
    }
    return true;
  }

  public isTiltEnabled(): boolean {
    return this.tiltEnabled;
  }

  public clearHeldInputs(): void {
    this.keys.clear();
    this.pointerActive = false;
    this.pointerId = -1;
    this.dragHoldSteer = 0;
    this.dragImpulseSteer = 0;
    this.dragHoldFlip = 0;
    this.dragImpulseFlip = 0;
    this.actionBtnHeld = false;
    this.touchGrabBtn = 'none';
    this.touchFlipHeld = false;
    this.jumpQueued = false;
    this.actionBtn.classList.remove('pressed');
    document.querySelectorAll('.grab-pill-btn.pressed').forEach((el) => el.classList.remove('pressed'));
  }

  public queueJump(): void {
    this.jumpQueued = true;
  }

  public setExternalSpin(val: number | null): void {
    this.externalSpin = val;
  }

  public setExternalFlip(val: number | null): void {
    this.externalFlip = val;
  }

  public setExternalGrab(active: boolean | null, grabType: GrabType | null = null): void {
    this.externalGrab = active;
    this.externalGrabType = active ? grabType : null;
  }

  public poll(): InputState {
    // Keyboard
    let kbSteer = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kbSteer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kbSteer += 1;

    // Vertical flip controls: S / ArrowDown / Shift = Backflip (+1), W / ArrowUp = Frontflip (-1)
    let kbFlip = 0;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
      kbFlip += 1;
    }
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
      kbFlip -= 1;
    }

    // Dedicated signature pro grab keys (Q/1 Indy, E/2 Melon, R/3 Method, F/4 Stalefish, Z/5 Nose, X/6 Tail, G/7 Japan Air)
    let kbGrabType: GrabType = 'none';
    if (this.keys.has('KeyQ') || this.keys.has('Digit1')) {
      kbGrabType = 'indy';
    } else if (this.keys.has('KeyE') || this.keys.has('Digit2')) {
      kbGrabType = 'melon';
    } else if (this.keys.has('KeyR') || this.keys.has('Digit3')) {
      kbGrabType = 'method';
    } else if (this.keys.has('KeyF') || this.keys.has('Digit4')) {
      kbGrabType = 'stalefish';
    } else if (this.keys.has('KeyZ') || this.keys.has('Digit5')) {
      kbGrabType = 'nosegrab';
    } else if (this.keys.has('KeyX') || this.keys.has('Digit6')) {
      kbGrabType = 'tailgrab';
    } else if (this.keys.has('KeyG') || this.keys.has('Digit7')) {
      kbGrabType = 'japan_air';
    }
    const kbGrab = kbGrabType !== 'none' || this.keys.has('Space');

    // Hardware Gamepad
    let gpSteer = 0;
    let gpFlip = 0;
    let gpGrab = false;
    let gpGrabType: GrabType = 'none';
    let gpJump = false;
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) {
        if (!pad) continue;
        if (Math.abs(pad.axes[0] || 0) > 0.15) gpSteer = pad.axes[0];
        if (Math.abs(pad.axes[1] || 0) > 0.25) gpFlip = pad.axes[1];
        if (pad.buttons[0]?.pressed) gpJump = true;
        if (pad.buttons[1]?.pressed) {
          gpGrab = true;
          gpGrabType = 'indy';
        } else if (pad.buttons[2]?.pressed) {
          gpGrab = true;
          gpGrabType = 'melon';
        } else if (pad.buttons[3]?.pressed) {
          gpGrab = true;
          gpGrabType = 'method';
        } else if (pad.buttons[4]?.pressed) {
          gpGrab = true;
          gpGrabType = 'stalefish';
        } else if (pad.buttons[5]?.pressed) {
          gpGrab = true;
          gpGrabType = 'japan_air';
        } else if (pad.buttons[7]?.pressed) {
          gpGrab = true;
        }
        break;
      }
    } catch {
      // Ignore gamepad errors
    }

    // Decay only the flick impulse; keep held offset steady while thumb is held
    if (this.pointerActive) {
      this.dragImpulseSteer *= 0.84;
      this.dragImpulseFlip *= 0.84;
    }

    const dragSteer = Math.max(-1, Math.min(1, this.dragHoldSteer + this.dragImpulseSteer));
    const dragFlip = Math.max(-1, Math.min(1, this.dragHoldFlip + this.dragImpulseFlip));

    let steerX = kbSteer !== 0 ? kbSteer : gpSteer !== 0 ? gpSteer : this.pointerActive ? dragSteer : this.tiltEnabled ? this.tiltSteer : 0;
    if (this.externalSpin !== null) steerX = this.externalSpin;

    let kbLean = 0;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbLean -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbLean += 1;

    let flipY = this.touchFlipHeld
      ? 1
      : kbFlip !== 0
        ? kbFlip
        : gpFlip !== 0
          ? gpFlip
          : this.pointerActive
            ? dragFlip
            : this.tiltEnabled
              ? this.tiltFlip
              : 0;
    if (this.externalFlip !== null) flipY = this.externalFlip;

    const leanY = kbLean !== 0 ? kbLean : gpFlip !== 0 ? -gpFlip : this.pointerActive ? dragFlip : this.tiltEnabled ? this.tiltFlip : 0;
    const touchGrabActive = this.touchGrabBtn !== 'none';
    const grabHeld = this.externalGrab !== null ? this.externalGrab : kbGrab || gpGrab || this.actionBtnHeld || touchGrabActive;

    // Resolve explicit grab variation: external -> touch grab pill -> keyboard -> gamepad -> directional action button
    let grabType: GrabType = 'none';
    if (this.externalGrabType && this.externalGrabType !== 'none') {
      grabType = this.externalGrabType;
    } else if (touchGrabActive) {
      grabType = this.touchGrabBtn;
    } else if (kbGrabType !== 'none') {
      grabType = kbGrabType;
    } else if (gpGrabType !== 'none') {
      grabType = gpGrabType;
    } else if (grabHeld) {
      if (steerX < -0.28 && flipY > 0.25) grabType = 'stalefish';
      else if (steerX > 0.28 && flipY > 0.25) grabType = 'japan_air';
      else if (steerX < -0.25) grabType = 'melon';
      else if (steerX > 0.25) grabType = 'method';
      else if (flipY > 0.28) grabType = 'tailgrab';
      else if (flipY < -0.28) grabType = 'nosegrab';
    }

    const jump = this.jumpQueued || gpJump;
    this.jumpQueued = false;

    return {
      steerX: Math.max(-1, Math.min(1, steerX)),
      flipY: Math.max(-1, Math.min(1, flipY)),
      leanY: Math.max(-1, Math.min(1, leanY)),
      grabHeld,
      grabType,
      jumpQueued: jump,
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    this.canvas.removeEventListener('pointermove', this.boundPointerMove);
    this.canvas.removeEventListener('pointerup', this.boundPointerUp);
    this.canvas.removeEventListener('pointercancel', this.boundPointerUp);
    if (this.orientationAttached) {
      window.removeEventListener('deviceorientation', this.boundOrientation);
      this.orientationAttached = false;
    }
    this.actionBtn.removeEventListener('pointerdown', this.boundActionDown);
    window.removeEventListener('pointerup', this.boundActionUp);
    window.removeEventListener('pointercancel', this.boundActionUp);
    for (const cleanup of this.grabBtnCleanups) {
      cleanup();
    }
    this.grabBtnCleanups = [];
  }
}
