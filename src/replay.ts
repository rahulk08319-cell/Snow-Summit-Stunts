import * as THREE from 'three';
import { GrabType } from './types';

export interface ReplayFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  rootRotX: number;
  rootRotY: number;
  rootRotZ: number;
  spinRotX: number;
  spinRotY: number;
  spinRotZ: number;
  grab: GrabType;
  airborne: boolean;
  grinding: boolean;
  airHeight: number;
}

export interface HighlightClip {
  id: number;
  trickName: string;
  points: number;
  airMeters: number;
  rankScore: number;
  cameraPreset: number; // 0 = low hero orbit, 1 = side dolly sweep, 2 = high summit crane
  frames: ReplayFrame[];
}

export interface ReplayHudState {
  active: boolean;
  clipIndex: number;
  totalClips: number;
  trickName: string;
  points: number;
  airMeters: number;
  progressNorm: number; // 0..1 within current clip
  speedScale: number;
}

const SAMPLE_INTERVAL = 1 / 30;
const RING_DURATION_SEC = 5.5;
const MAX_RING_FRAMES = Math.ceil(RING_DURATION_SEC / SAMPLE_INTERVAL);
const MAX_CLIPS = 3;

export class HighlightReelSystem {
  private ring: ReplayFrame[] = [];
  private sampleAccum = 0;
  private runTime = 0;
  private clips: HighlightClip[] = [];
  private nextClipId = 1;

  // Pending post-stomp capture so the clip includes ~0.65s of the clean stomp aftermath
  private pendingCapture: {
    trickName: string;
    points: number;
    airMeters: number;
    rankScore: number;
    startTime: number;
    endTime: number;
  } | null = null;

  // Playback state
  private playing = false;
  private currentClipIdx = 0;
  private playTime = 0;
  private currentSpeedScale = 0.36;

  public reset(): void {
    this.ring = [];
    this.sampleAccum = 0;
    this.runTime = 0;
    this.clips = [];
    this.pendingCapture = null;
    this.playing = false;
    this.currentClipIdx = 0;
    this.playTime = 0;
  }

  public recordStep(
    dt: number,
    pos: THREE.Vector3,
    rootRot: THREE.Euler,
    spinRot: THREE.Euler,
    grab: GrabType,
    airborne: boolean,
    grinding: boolean,
    airHeight: number
  ): void {
    this.runTime += dt;
    this.sampleAccum += dt;
    if (this.sampleAccum >= SAMPLE_INTERVAL) {
      this.sampleAccum -= SAMPLE_INTERVAL;
      this.ring.push({
        t: this.runTime,
        x: pos.x,
        y: pos.y,
        z: pos.z,
        rootRotX: rootRot.x,
        rootRotY: rootRot.y,
        rootRotZ: rootRot.z,
        spinRotX: spinRot.x,
        spinRotY: spinRot.y,
        spinRotZ: spinRot.z,
        grab,
        airborne,
        grinding,
        airHeight,
      });
      if (this.ring.length > MAX_RING_FRAMES) {
        this.ring.shift();
      }
    }

    if (this.pendingCapture && this.runTime >= this.pendingCapture.endTime) {
      this.finalizePendingCapture();
    }
  }

  public markHighlightMoment(
    trickName: string,
    points: number,
    airMeters: number,
    airDurationSec: number
  ): void {
    const rankScore = points + airMeters * 140;
    if (this.pendingCapture && rankScore <= this.pendingCapture.rankScore) {
      return;
    }
    const lookback = Math.min(3.4, Math.max(1.85, airDurationSec + 0.75));
    this.pendingCapture = {
      trickName: trickName || 'BIG AIR STOMP',
      points: Math.round(points),
      airMeters: Math.round(airMeters * 10) / 10,
      rankScore,
      startTime: Math.max(0, this.runTime - lookback),
      endTime: this.runTime + 0.62,
    };
  }

  public flushPending(): void {
    if (this.pendingCapture) {
      this.finalizePendingCapture();
    }
  }

  private finalizePendingCapture(): void {
    const cap = this.pendingCapture;
    this.pendingCapture = null;
    if (!cap) return;

    const frames = this.ring
      .filter((f) => f.t >= cap.startTime && f.t <= cap.endTime)
      .map((f) => ({ ...f }));
    if (frames.length < 8) return;

    const clip: HighlightClip = {
      id: this.nextClipId++,
      trickName: cap.trickName,
      points: cap.points,
      airMeters: cap.airMeters,
      rankScore: cap.rankScore,
      cameraPreset: (this.clips.length + this.nextClipId) % 3,
      frames,
    };

    this.clips.push(clip);
    this.clips.sort((a, b) => b.rankScore - a.rankScore);
    if (this.clips.length > MAX_CLIPS) {
      this.clips.length = MAX_CLIPS;
    }
  }

  public hasHighlights(): boolean {
    this.flushPending();
    return this.clips.length > 0;
  }

  public getClipCount(): number {
    this.flushPending();
    return this.clips.length;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public startPlayback(): boolean {
    this.flushPending();
    if (this.clips.length === 0) return false;
    this.playing = true;
    this.currentClipIdx = 0;
    this.playTime = 0;
    return true;
  }

  public stopPlayback(): void {
    this.playing = false;
  }

  public updatePlayback(dt: number): {
    finished: boolean;
    frame: ReplayFrame | null;
    clip: HighlightClip | null;
    progressNorm: number;
    speedScale: number;
  } {
    if (!this.playing || this.clips.length === 0) {
      return { finished: true, frame: null, clip: null, progressNorm: 0, speedScale: 1 };
    }

    const clip = this.clips[this.currentClipIdx];
    const startT = clip.frames[0].t;
    const endT = clip.frames[clip.frames.length - 1].t;
    const clipDur = Math.max(0.4, endT - startT);

    // Sample current frame first to modulate slow-motion speed (deepest slow-mo at peak air!)
    const curFrame = this.sampleClipFrame(clip, startT + this.playTime);
    const slowScale = curFrame.airborne && curFrame.airHeight > 1.8 ? 0.26 : curFrame.airborne ? 0.36 : 0.54;
    this.currentSpeedScale = slowScale;

    this.playTime += dt * slowScale;
    if (this.playTime >= clipDur) {
      this.currentClipIdx++;
      this.playTime = 0;
      if (this.currentClipIdx >= this.clips.length) {
        this.playing = false;
        return { finished: true, frame: curFrame, clip, progressNorm: 1, speedScale: slowScale };
      }
      const nextClip = this.clips[this.currentClipIdx];
      return {
        finished: false,
        frame: nextClip.frames[0],
        clip: nextClip,
        progressNorm: 0,
        speedScale: slowScale,
      };
    }

    const progressNorm = Math.max(0, Math.min(1, this.playTime / clipDur));
    return {
      finished: false,
      frame: this.sampleClipFrame(clip, startT + this.playTime),
      clip,
      progressNorm,
      speedScale: slowScale,
    };
  }

  private sampleClipFrame(clip: HighlightClip, targetT: number): ReplayFrame {
    const frames = clip.frames;
    if (targetT <= frames[0].t) return frames[0];
    const last = frames[frames.length - 1];
    if (targetT >= last.t) return last;

    let lo = 0;
    let hi = frames.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= targetT) lo = mid;
      else hi = mid;
    }

    const a = frames[lo];
    const b = frames[hi];
    const span = Math.max(1e-4, b.t - a.t);
    const u = Math.max(0, Math.min(1, (targetT - a.t) / span));

    return {
      t: targetT,
      x: THREE.MathUtils.lerp(a.x, b.x, u),
      y: THREE.MathUtils.lerp(a.y, b.y, u),
      z: THREE.MathUtils.lerp(a.z, b.z, u),
      rootRotX: THREE.MathUtils.lerp(a.rootRotX, b.rootRotX, u),
      rootRotY: THREE.MathUtils.lerp(a.rootRotY, b.rootRotY, u),
      rootRotZ: THREE.MathUtils.lerp(a.rootRotZ, b.rootRotZ, u),
      spinRotX: THREE.MathUtils.lerp(a.spinRotX, b.spinRotX, u),
      spinRotY: THREE.MathUtils.lerp(a.spinRotY, b.spinRotY, u),
      spinRotZ: THREE.MathUtils.lerp(a.spinRotZ, b.spinRotZ, u),
      grab: u < 0.5 ? a.grab : b.grab,
      airborne: u < 0.5 ? a.airborne : b.airborne,
      grinding: u < 0.5 ? a.grinding : b.grinding,
      airHeight: THREE.MathUtils.lerp(a.airHeight, b.airHeight, u),
    };
  }

  public getHudState(): ReplayHudState {
    if (!this.playing || this.clips.length === 0) {
      return {
        active: false,
        clipIndex: 0,
        totalClips: this.clips.length,
        trickName: '',
        points: 0,
        airMeters: 0,
        progressNorm: 0,
        speedScale: 1,
      };
    }
    const clip = this.clips[Math.min(this.currentClipIdx, this.clips.length - 1)];
    const startT = clip.frames[0].t;
    const endT = clip.frames[clip.frames.length - 1].t;
    const dur = Math.max(0.4, endT - startT);
    return {
      active: true,
      clipIndex: this.currentClipIdx + 1,
      totalClips: this.clips.length,
      trickName: clip.trickName,
      points: clip.points,
      airMeters: clip.airMeters,
      progressNorm: Math.max(0, Math.min(1, this.playTime / dur)),
      speedScale: this.currentSpeedScale,
    };
  }
}
