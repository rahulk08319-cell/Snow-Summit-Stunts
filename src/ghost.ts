import * as THREE from 'three';
import { MountainTerrain } from './terrain';
import { GhostRaceHud, GhostSampleTuple, GrabType, SavedGhostRun } from './types';

export const GHOST_RACE_SEED = 42069;
const SAMPLE_INTERVAL = 0.12;
const MAX_RECORDED_SAMPLES = 850;

const GRAB_TO_CODE: Record<GrabType, number> = {
  none: 0,
  indy: 1,
  melon: 2,
  method: 3,
  nosegrab: 4,
  tailgrab: 5,
  stalefish: 6,
  japan_air: 7,
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export class GhostRaceSystem {
  public readonly group = new THREE.Group();
  private riderSpin = new THREE.Group();
  private ghostModel: THREE.Object3D | null = null;
  private fallbackMesh: THREE.Group;
  private ghostMat: THREE.MeshStandardMaterial;
  private beaconRing: THREE.Mesh;
  private beaconBeam: THREE.Mesh;
  private beaconMat: THREE.MeshBasicMaterial;

  private savedGhost: SavedGhostRun | null = null;
  private activeGhost: SavedGhostRun | null = null;
  private isPaceSetter = true;

  // Live recording buffer for current run
  private recording: GhostSampleTuple[] = [];
  private recordAccum = 0;
  private runTime = 0;
  private active = false;

  // Live replay state
  private replayIdx = 0;
  private ghostPos = new THREE.Vector3(0, 0, 0);
  private ghostDistance = 0;
  private gapMeters = 0;
  private beatGhostRecord = false;
  private recordCalloutFired = false;

  constructor() {
    this.group.visible = false;
    this.group.add(this.riderSpin);

    // Translucent holographic ghost material (reused across all cloned meshes)
    this.ghostMat = new THREE.MeshStandardMaterial({
      color: 0x38e8ff,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.75,
      roughness: 0.18,
      metalness: 0.1,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // Fallback holographic rider + board until snowboarder.glb loads
    this.fallbackMesh = new THREE.Group();
    const boardGeom = new THREE.BoxGeometry(0.38, 0.06, 1.75);
    const board = new THREE.Mesh(boardGeom, this.ghostMat);
    board.position.y = 0.05;
    this.fallbackMesh.add(board);

    const bodyGeom = new THREE.CapsuleGeometry(0.24, 0.92, 6, 10);
    const body = new THREE.Mesh(bodyGeom, this.ghostMat);
    body.position.y = 0.85;
    this.fallbackMesh.add(body);

    const headGeom = new THREE.SphereGeometry(0.2, 10, 8);
    const head = new THREE.Mesh(headGeom, this.ghostMat);
    head.position.y = 1.56;
    this.fallbackMesh.add(head);

    this.riderSpin.add(this.fallbackMesh);

    // Glowing holographic base ring & vertical marker pillar so the ghost reads clearly at distance
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const ringGeom = new THREE.RingGeometry(0.65, 1.05, 22);
    ringGeom.rotateX(-Math.PI / 2);
    this.beaconRing = new THREE.Mesh(ringGeom, this.beaconMat);
    this.beaconRing.position.y = 0.12;
    this.group.add(this.beaconRing);

    const beamGeom = new THREE.CylinderGeometry(0.06, 0.42, 3.8, 10, 1, true);
    this.beaconBeam = new THREE.Mesh(beamGeom, this.beaconMat);
    this.beaconBeam.position.y = 1.95;
    this.group.add(this.beaconBeam);
  }

  public setRiderTemplate(template: THREE.Object3D | null): void {
    if (!template) return;
    if (this.ghostModel) {
      this.riderSpin.remove(this.ghostModel);
      this.ghostModel = null;
    }
    const clone = template.clone(true);
    clone.scale.setScalar(1.04);
    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = this.ghostMat;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
      }
    });
    this.fallbackMesh.visible = false;
    this.ghostModel = clone;
    this.riderSpin.add(clone);
  }

  public setSavedGhost(run: SavedGhostRun | null): void {
    this.savedGhost = run;
  }

  public getSavedGhost(): SavedGhostRun | null {
    return this.savedGhost;
  }

  public hasSavedGhost(): boolean {
    return this.savedGhost !== null;
  }

  /**
   * Generates a smooth, beatable Pace-Setter ghost along the deterministic Ghost Race slope
   * when no personal best ghost is saved yet.
   */
  private buildPaceSetterGhost(terrain: MountainTerrain): SavedGhostRun {
    const samples: GhostSampleTuple[] = [];
    const totalDuration = 34.0;
    const dt = 0.2;
    let z = 0;
    for (let t = 0; t <= totalDuration + 0.001; t += dt) {
      const speed = 25.5 + Math.min(8.5, t * 0.28);
      if (t > 0) z -= speed * dt;
      const cx = terrain.getTrackCenterX(z);
      const sway = Math.sin(t * 1.45) * 3.4;
      const x = cx + sway;
      const groundY = terrain.getHeight(x, z);
      const ramp = terrain.getRampAt(x, z);
      // Graceful simulated hop right after kickers
      const airArc = ramp ? Math.max(0, Math.sin(((ramp.zStart - z) / 16) * Math.PI) * 1.4) : 0;
      const y = groundY + airArc;
      const carveRoll = -Math.cos(t * 1.45) * 0.28;
      samples.push([
        round2(t),
        round2(x),
        round2(y),
        round2(z),
        0,
        -0.24,
        round2(carveRoll),
        0,
      ]);
    }
    const finalDist = Math.floor(Math.max(0, -z));
    return {
      version: 1,
      seed: GHOST_RACE_SEED,
      distance: finalDist,
      score: Math.round(finalDist * 4.5),
      duration: totalDuration,
      samples,
    };
  }

  public startRace(terrain: MountainTerrain): void {
    this.active = true;
    this.runTime = 0;
    this.recordAccum = 0;
    this.recording = [];
    this.replayIdx = 0;
    this.ghostDistance = 0;
    this.gapMeters = 0;
    this.beatGhostRecord = false;
    this.recordCalloutFired = false;

    if (this.savedGhost && this.savedGhost.samples.length >= 2) {
      this.activeGhost = this.savedGhost;
      this.isPaceSetter = false;
    } else {
      this.activeGhost = this.buildPaceSetterGhost(terrain);
      this.isPaceSetter = true;
    }

    const first = this.activeGhost.samples[0];
    this.ghostPos.set(first[1], first[2], first[3]);
    this.group.position.copy(this.ghostPos);
    this.group.visible = true;
  }

  public stop(): void {
    this.active = false;
    this.group.visible = false;
  }

  public update(
    simDt: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    playerPitch: number,
    playerRoll: number,
    activeGrab: GrabType,
    elapsed: number
  ): { justBeatRecord: boolean; ghostPos: THREE.Vector3 } {
    let justBeatRecord = false;
    if (!this.active) {
      return { justBeatRecord: false, ghostPos: this.ghostPos };
    }

    this.runTime += simDt;

    // 1. Record current player sample at fixed intervals
    this.recordAccum += simDt;
    if (
      (this.recording.length === 0 || this.recordAccum >= SAMPLE_INTERVAL) &&
      this.recording.length < MAX_RECORDED_SAMPLES
    ) {
      this.recordAccum = 0;
      this.recording.push([
        round2(this.runTime),
        round2(playerPos.x),
        round2(playerPos.y),
        round2(playerPos.z),
        round2(playerYaw),
        round2(playerPitch),
        round2(playerRoll),
        GRAB_TO_CODE[activeGrab] ?? 0,
      ]);
    }

    // 2. Interpolate active ghost replay at current runTime
    if (this.activeGhost && this.activeGhost.samples.length >= 2) {
      const samples = this.activeGhost.samples;
      const lastIdx = samples.length - 1;
      const maxT = samples[lastIdx][0];

      if (this.runTime >= maxT) {
        const last = samples[lastIdx];
        this.ghostPos.set(last[1], last[2], last[3]);
        this.group.position.copy(this.ghostPos);
        this.riderSpin.rotation.set(last[5], last[4], last[6]);
        // Fade gently once the ghost finishes its recorded run
        const overT = this.runTime - maxT;
        this.ghostMat.opacity = Math.max(0.14, 0.46 - overT * 0.14);
        this.beaconMat.opacity = Math.max(0.1, 0.45 - overT * 0.15);
      } else {
        while (this.replayIdx < lastIdx - 1 && samples[this.replayIdx + 1][0] < this.runTime) {
          this.replayIdx++;
        }
        const a = samples[this.replayIdx];
        const b = samples[Math.min(lastIdx, this.replayIdx + 1)];
        const span = Math.max(0.0001, b[0] - a[0]);
        const u = Math.max(0, Math.min(1, (this.runTime - a[0]) / span));

        this.ghostPos.set(
          THREE.MathUtils.lerp(a[1], b[1], u),
          THREE.MathUtils.lerp(a[2], b[2], u),
          THREE.MathUtils.lerp(a[3], b[3], u)
        );
        this.group.position.copy(this.ghostPos);
        this.riderSpin.rotation.set(
          THREE.MathUtils.lerp(a[5], b[5], u),
          THREE.MathUtils.lerp(a[4], b[4], u),
          THREE.MathUtils.lerp(a[6], b[6], u)
        );

        // Pulsing holographic shimmer (cyan for PB ghost, violet-cyan for Pace Setter)
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 6.5);
        this.ghostMat.opacity = 0.38 + pulse * 0.14;
        this.ghostMat.emissiveIntensity = 1.55 + pulse * 0.65;
        this.beaconMat.opacity = 0.36 + pulse * 0.24;
        this.beaconRing.scale.setScalar(0.94 + pulse * 0.14);
      }

      this.ghostDistance = Math.max(0, -this.ghostPos.z);
      const playerDist = Math.max(0, -playerPos.z);
      this.gapMeters = Math.round(playerDist - this.ghostDistance);

      // Detect passing the ghost's total distance record mid-run!
      if (playerDist > this.activeGhost.distance) {
        this.beatGhostRecord = true;
        if (!this.recordCalloutFired) {
          this.recordCalloutFired = true;
          justBeatRecord = true;
        }
      }
    }

    return { justBeatRecord, ghostPos: this.ghostPos };
  }

  /**
   * Finalizes the recorded run and determines if it beats the previous saved ghost.
   */
  public finishRace(
    finalDistance: number,
    finalScore: number,
    playerPos: THREE.Vector3
  ): { beatGhost: boolean; newGhostRun: SavedGhostRun | null } {
    this.active = false;

    // Push final sample
    if (this.recording.length < MAX_RECORDED_SAMPLES) {
      this.recording.push([
        round2(this.runTime),
        round2(playerPos.x),
        round2(playerPos.y),
        round2(playerPos.z),
        0,
        0,
        0,
        0,
      ]);
    }

    const prevBestDist = this.savedGhost ? this.savedGhost.distance : 0;
    const prevBestScore = this.savedGhost ? this.savedGhost.score : 0;
    const targetDist = this.activeGhost ? this.activeGhost.distance : 0;

    const beatActiveGhost = finalDistance > targetDist || (finalDistance === targetDist && finalScore > (this.activeGhost?.score ?? 0));
    const isNewPersonalBest =
      this.savedGhost === null
        ? finalDistance >= 40
        : finalDistance > prevBestDist || (finalDistance === prevBestDist && finalScore > prevBestScore);

    this.beatGhostRecord = beatActiveGhost || isNewPersonalBest;

    let newGhostRun: SavedGhostRun | null = null;
    if (isNewPersonalBest && this.recording.length >= 2) {
      newGhostRun = {
        version: 1,
        seed: GHOST_RACE_SEED,
        distance: Math.floor(finalDistance),
        score: Math.floor(finalScore),
        duration: round2(this.runTime),
        samples: this.recording,
      };
      this.savedGhost = newGhostRun;
    }

    return { beatGhost: this.beatGhostRecord, newGhostRun };
  }

  public getHudState(): GhostRaceHud {
    const ghostBestDist = this.savedGhost
      ? this.savedGhost.distance
      : this.activeGhost
        ? this.activeGhost.distance
        : 0;
    const ghostBestScore = this.savedGhost
      ? this.savedGhost.score
      : this.activeGhost
        ? this.activeGhost.score
        : 0;
    return {
      active: this.active,
      hasSavedGhost: this.savedGhost !== null,
      isPaceSetter: this.isPaceSetter,
      gapMeters: this.gapMeters,
      ghostDistance: Math.floor(this.ghostDistance),
      ghostBestDistance: ghostBestDist,
      ghostBestScore,
      beatingGhost: this.gapMeters >= 0,
      beatGhostRecord: this.beatGhostRecord,
    };
  }
}
