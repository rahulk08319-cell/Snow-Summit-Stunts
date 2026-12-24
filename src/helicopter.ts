import * as THREE from 'three';
import { MountainTerrain } from './terrain';

interface NitroCanisterItem {
  active: boolean;
  landed: boolean;
  root: THREE.Group;
  modelWrap: THREE.Group;
  beacon: THREE.Mesh;
  ring: THREE.Mesh;
  pos: THREE.Vector3;
  vy: number;
  age: number;
}

export interface HeliUpdateResult {
  collectedNitro: boolean;
  nitroPos: THREE.Vector3 | null;
  heliProximity: number;
  droppedCanister: boolean;
  active: boolean;
}

type HeliMode = 'idle' | 'drop_intro' | 'drop_flyby' | 'rescuing' | 'departing';

const MAX_CANISTERS = 3;

/**
 * Stylized 3D Alpine Rescue Helicopter with spinning main/tail rotors,
 * volumetric searchlight cone, Nitro Boost canister drops, and emergency
 * Avalanche Air-Lift Rescue winch/beam.
 */
export class RescueHelicopterSystem {
  public readonly group = new THREE.Group();

  private heliRoot = new THREE.Group();
  private heliModelWrap = new THREE.Group();
  private mainRotorPivot: THREE.Object3D | null = null;
  private tailRotorPivot: THREE.Object3D | null = null;
  private fallbackMesh: THREE.Group;
  private strobeMat: THREE.MeshBasicMaterial;
  private searchlightCone: THREE.Mesh;

  // Rescue cable & glowing air-lift beam
  private rescueGroup = new THREE.Group();
  private rescueCable: THREE.Mesh;
  private rescueBeam: THREE.Mesh;
  private rescueHarnessRing: THREE.Mesh;

  // Dropped Nitro Boost canisters
  private canisters: NitroCanisterItem[] = [];
  private canisterTemplate: THREE.Object3D | null = null;

  // Flight state
  private mode: HeliMode = 'idle';
  private modeTimer = 0;
  private nextDropTimer = 4.2;
  private flybySide = 1;
  private flybyDuration = 5.4;
  private hasDroppedThisPass = false;
  private flybyZOffset = -34;
  private elapsed = 0;

  private heliPos = new THREE.Vector3(0, 30, 0);
  private heliTargetPos = new THREE.Vector3(0, 30, 0);
  private heliVel = new THREE.Vector3();

  constructor() {
    this.group.add(this.heliRoot);
    this.heliRoot.add(this.heliModelWrap);
    this.heliRoot.visible = false;

    // Lightweight fallback silhouette if GLB hasn't finished loading yet
    this.fallbackMesh = new THREE.Group();
    const fbHull = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 1.3, 3.6),
      new THREE.MeshStandardMaterial({ color: 0xe62b1e, roughness: 0.35 })
    );
    fbHull.position.y = 1.2;
    this.fallbackMesh.add(fbHull);
    this.heliModelWrap.add(this.fallbackMesh);

    // Pulsing navigation strobe light
    this.strobeMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), this.strobeMat);
    strobe.position.set(0, 2.7, 4.9);
    this.heliRoot.add(strobe);

    // Volumetric searchlight / spotlight cone pointing down-forward from nose
    const coneGeom = new THREE.ConeGeometry(4.2, 16.5, 24, 1, true);
    // Shift so tip sits at origin and cone expands downward along -Y
    coneGeom.translate(0, -8.25, 0);
    const coneMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0x9beeff) },
        uOpacity: { value: 0.11 },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          // Soft fade at both wide bottom (vUv.y = 0) and tip (vUv.y = 1), plus edge softness
          float fadeBottom = smoothstep(0.0, 0.42, vUv.y);
          float fadeTop = smoothstep(1.0, 0.85, vUv.y);
          float edgeSoft = pow(abs(dot(normalize(vNormalView), normalize(vViewDir))), 1.35);
          gl_FragColor = vec4(uColor, fadeBottom * fadeTop * edgeSoft * uOpacity);
        }
      `,
    });
    this.searchlightCone = new THREE.Mesh(coneGeom, coneMat);
    this.searchlightCone.position.set(0, 0.65, -2.0);
    this.searchlightCone.rotation.x = -0.26;
    this.heliRoot.add(this.searchlightCone);

    // Rescue winch cable + translucent glowing air-lift beam + harness ring
    const cableGeom = new THREE.CylinderGeometry(0.045, 0.045, 1.0, 6);
    cableGeom.translate(0, -0.5, 0);
    const cableMat = new THREE.MeshStandardMaterial({
      color: 0xffd24d,
      emissive: 0xaa6600,
      roughness: 0.3,
      metalness: 0.75,
    });
    this.rescueCable = new THREE.Mesh(cableGeom, cableMat);
    this.rescueGroup.add(this.rescueCable);

    const beamGeom = new THREE.CylinderGeometry(0.32, 1.25, 1.0, 18, 1, true);
    beamGeom.translate(0, -0.5, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.13,
      side: THREE.FrontSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.rescueBeam = new THREE.Mesh(beamGeom, beamMat);
    this.rescueGroup.add(this.rescueBeam);

    const ringGeom = new THREE.TorusGeometry(0.85, 0.08, 8, 20);
    ringGeom.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffca3a,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.rescueHarnessRing = new THREE.Mesh(ringGeom, ringMat);
    this.rescueGroup.add(this.rescueHarnessRing);

    this.rescueGroup.visible = false;
    this.group.add(this.rescueGroup);

    // Pool of Nitro Boost canisters
    const beaconGeom = new THREE.CylinderGeometry(0.32, 0.62, 12.0, 12, 1, true);
    beaconGeom.translate(0, 6.0, 0);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const groundRingGeom = new THREE.RingGeometry(0.68, 1.05, 20);
    groundRingGeom.rotateX(-Math.PI / 2);
    const groundRingMat = new THREE.MeshBasicMaterial({
      color: 0xff7a29,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const fbCanGeom = new THREE.CylinderGeometry(0.34, 0.34, 1.15, 10);
    fbCanGeom.translate(0, 0.575, 0);
    const fbCanMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0b7285,
      emissiveIntensity: 1.2,
      roughness: 0.25,
      metalness: 0.5,
    });

    for (let i = 0; i < MAX_CANISTERS; i++) {
      const root = new THREE.Group();
      root.visible = false;

      const modelWrap = new THREE.Group();
      modelWrap.add(new THREE.Mesh(fbCanGeom, fbCanMat));
      root.add(modelWrap);

      const beacon = new THREE.Mesh(beaconGeom, beaconMat);
      root.add(beacon);

      const ring = new THREE.Mesh(groundRingGeom, groundRingMat);
      ring.position.y = 0.08;
      root.add(ring);

      this.group.add(root);
      this.canisters.push({
        active: false,
        landed: false,
        root,
        modelWrap,
        beacon,
        ring,
        pos: new THREE.Vector3(),
        vy: 0,
        age: 0,
      });
    }
  }

  public setModels(heliModel: THREE.Object3D | null, canisterModel: THREE.Object3D | null): void {
    if (heliModel) {
      this.heliModelWrap.remove(this.fallbackMesh);
      // Exported GLB nose points along +Z; rotate PI so nose faces -Z (downhill)
      heliModel.rotation.y = Math.PI;
      heliModel.scale.setScalar(0.95);
      this.heliModelWrap.add(heliModel);
      this.mainRotorPivot = heliModel.getObjectByName('MainRotorPivot') || null;
      this.tailRotorPivot = heliModel.getObjectByName('TailRotorPivot') || null;
    }

    if (canisterModel) {
      this.canisterTemplate = canisterModel;
      for (const item of this.canisters) {
        item.modelWrap.clear();
        const clone = canisterModel.clone(true);
        clone.scale.setScalar(1.22);
        item.modelWrap.add(clone);
      }
    }
  }

  public reset(): void {
    this.mode = 'idle';
    this.modeTimer = 0;
    this.nextDropTimer = 4.2;
    this.hasDroppedThisPass = false;
    this.heliRoot.visible = false;
    this.rescueGroup.visible = false;
    for (const c of this.canisters) {
      c.active = false;
      c.landed = false;
      c.root.visible = false;
    }
  }

  public isActive(): boolean {
    return this.mode !== 'idle';
  }

  public isRescuing(): boolean {
    return this.mode === 'rescuing';
  }

  public triggerDropFlyby(playerPos: THREE.Vector3, terrain: MountainTerrain): void {
    if (this.mode === 'rescuing') return;
    this.mode = 'drop_flyby';
    this.modeTimer = 0;
    this.hasDroppedThisPass = false;
    this.flybySide = Math.random() < 0.5 ? 1 : -1;
    this.flybyDuration = 5.2;
    this.flybyZOffset = -34;
    const startZ = playerPos.z + this.flybyZOffset;
    const centerX = terrain.getTrackCenterX(startZ);
    const groundY = terrain.getBaseSlopeHeight(centerX, startZ);
    this.heliPos.set(centerX + this.flybySide * 26, groundY + 13.5, startZ);
    this.heliRoot.position.copy(this.heliPos);
    this.heliRoot.visible = true;
    this.rescueGroup.visible = false;
  }

  public startAvalancheRescue(playerPos: THREE.Vector3): void {
    this.mode = 'rescuing';
    this.modeTimer = 0;
    this.heliPos.set(playerPos.x + 8.5, playerPos.y + 11.0, playerPos.z + 4.0);
    this.heliRoot.position.copy(this.heliPos);
    this.heliRoot.visible = true;
    this.rescueGroup.visible = true;
  }

  public endAvalancheRescue(): void {
    if (this.mode !== 'rescuing') return;
    this.mode = 'departing';
    this.modeTimer = 0;
    this.rescueGroup.visible = false;
    this.nextDropTimer = 9.5;
  }

  public getHeliPosition(out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(this.heliPos);
  }

  /**
   * Positions the rescue helicopter hovering over the starting alpine crest
   * for the cinematic drop-in intro sequence.
   */
  public startDropIntro(dropZ: number, terrain: MountainTerrain): THREE.Vector3 {
    this.mode = 'drop_intro';
    this.modeTimer = 0;
    this.rescueGroup.visible = false;
    const hoverZ = dropZ + 6.5;
    const cx = terrain.getTrackCenterX(hoverZ);
    const groundY = terrain.getBaseSlopeHeight(cx, hoverZ);
    this.heliPos.set(cx - 1.2, groundY + 11.4, hoverZ);
    this.heliRoot.position.copy(this.heliPos);
    this.heliRoot.rotation.set(-0.08, -0.14, 0.06);
    this.heliRoot.visible = true;
    return this.getSkidWorldPos();
  }

  private getSkidWorldPos(): THREE.Vector3 {
    // Rider perches on the right landing skid beneath the cabin door
    return new THREE.Vector3(this.heliPos.x + 1.05, this.heliPos.y - 0.35, this.heliPos.z - 0.45);
  }

  /**
   * Animates the helicopter during the drop-in intro:
   * - phaseNorm 0.00..0.40: steady low hover gliding slightly forward toward the drop lip
   * - phaseNorm 0.40..1.00: banks smoothly up and peels away into the alpine sky after rider leaps
   */
  public updateDropIntro(
    dt: number,
    phaseNorm: number,
    dropZ: number,
    terrain: MountainTerrain
  ): { skidPos: THREE.Vector3; heliProximity: number } {
    this.elapsed += dt;
    this.modeTimer += dt;

    if (this.mainRotorPivot) {
      this.mainRotorPivot.rotation.y += dt * 30.0;
    }
    if (this.tailRotorPivot) {
      this.tailRotorPivot.rotation.x += dt * 38.0;
    }
    const strobeOn = Math.sin(this.elapsed * 14.0) > 0.35;
    this.strobeMat.color.setHex(strobeOn ? 0xff453a : 0x551212);

    const p = Math.max(0, Math.min(1, phaseNorm));
    if (p <= 0.42) {
      const hoverT = p / 0.42;
      const hoverZ = dropZ + THREE.MathUtils.lerp(6.8, 3.2, hoverT);
      const cx = terrain.getTrackCenterX(hoverZ);
      const groundY = terrain.getBaseSlopeHeight(cx, hoverZ);
      const bob = Math.sin(this.elapsed * 3.8) * 0.16;
      const swayX = Math.sin(this.elapsed * 2.1) * 0.22;
      this.heliPos.set(cx - 0.95 + swayX, groundY + THREE.MathUtils.lerp(11.6, 10.2, hoverT) + bob, hoverZ);
      this.heliRoot.position.copy(this.heliPos);
      this.heliRoot.rotation.set(
        -0.09 - hoverT * 0.05,
        -0.12 + Math.sin(this.elapsed * 1.6) * 0.03,
        0.04 + Math.cos(this.elapsed * 2.2) * 0.035
      );
      return { skidPos: this.getSkidWorldPos(), heliProximity: 0.94 };
    } else {
      // Bank and peel away up-left and downhill after the snowboarder leaps
      const departT = (p - 0.42) / 0.58;
      const ease = departT * departT;
      this.heliVel.set(-12.5 - ease * 14.0, 6.2 + ease * 8.5, -24.0 - ease * 18.0);
      this.heliPos.addScaledVector(this.heliVel, dt);
      this.heliRoot.position.copy(this.heliPos);
      this.heliRoot.rotation.set(
        THREE.MathUtils.lerp(this.heliRoot.rotation.x, -0.26, Math.min(1, dt * 4.5)),
        THREE.MathUtils.lerp(this.heliRoot.rotation.y, 0.36, Math.min(1, dt * 4.0)),
        THREE.MathUtils.lerp(this.heliRoot.rotation.z, 0.32, Math.min(1, dt * 4.5))
      );
      const prox = Math.max(0.12, 0.92 * (1 - departT * 0.85));
      return { skidPos: this.getSkidWorldPos(), heliProximity: prox };
    }
  }

  public finishDropIntro(): void {
    if (this.mode !== 'drop_intro') return;
    this.mode = 'departing';
    this.modeTimer = 0.6;
    this.nextDropTimer = 7.5;
  }

  private spawnNitroCanister(x: number, y: number, z: number): void {
    const slot = this.canisters.find((c) => !c.active) || this.canisters[0];
    slot.active = true;
    slot.landed = false;
    slot.age = 0;
    slot.pos.set(x, y, z);
    slot.vy = -6.5;
    slot.root.position.copy(slot.pos);
    slot.root.visible = true;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerSpeed: number,
    terrain: MountainTerrain,
    activeGameplay: boolean
  ): HeliUpdateResult {
    this.elapsed += dt;

    // Spin rotors whenever helicopter is visible
    if (this.heliRoot.visible) {
      if (this.mainRotorPivot) {
        this.mainRotorPivot.rotation.y += dt * 26.0;
      }
      if (this.tailRotorPivot) {
        this.tailRotorPivot.rotation.x += dt * 34.0;
      }
      const strobeOn = Math.sin(this.elapsed * 14.0) > 0.35;
      this.strobeMat.color.setHex(strobeOn ? 0xff453a : 0x551212);
    }

    let droppedCanister = false;
    let heliProximity = 0;

    if (!activeGameplay) {
      this.heliRoot.visible = false;
      this.rescueGroup.visible = false;
      return {
        collectedNitro: false,
        nitroPos: null,
        heliProximity: 0,
        droppedCanister: false,
        active: false,
      };
    }

    // State machine for helicopter flight
    if (this.mode === 'idle') {
      this.nextDropTimer -= dt;
      // Don't start a new drop right near the finish gate
      const distToFinish = playerPos.z - terrain.getFinishZ();
      if (this.nextDropTimer <= 0 && distToFinish > 95) {
        this.triggerDropFlyby(playerPos, terrain);
      }
    } else if (this.mode === 'drop_flyby') {
      this.modeTimer += dt;
      const t = Math.min(1, this.modeTimer / this.flybyDuration);

      // Fly smoothly across the slope ahead of the player while matching downhill speed
      const aheadZ = playerPos.z + THREE.MathUtils.lerp(-42, -26, t);
      const centerX = terrain.getTrackCenterX(aheadZ);
      const groundY = terrain.getBaseSlopeHeight(centerX, aheadZ);

      const xSpan = 26;
      const targetX = centerX + this.flybySide * THREE.MathUtils.lerp(xSpan, -xSpan, t);
      const dip = Math.sin(t * Math.PI);
      const targetY = groundY + 13.8 - dip * 3.8;

      const prevX = this.heliPos.x;
      const prevZ = this.heliPos.z;
      this.heliTargetPos.set(targetX, targetY, aheadZ);
      this.heliPos.lerp(this.heliTargetPos, Math.min(1, dt * 6.5));
      this.heliRoot.position.copy(this.heliPos);

      // Bank into cross-slope flight
      const dx = this.heliPos.x - prevX;
      const dz = this.heliPos.z - prevZ;
      const heading = Math.atan2(-dx, -dz);
      this.heliRoot.rotation.set(
        -0.16,
        THREE.MathUtils.lerp(this.heliRoot.rotation.y, heading, Math.min(1, dt * 6)),
        THREE.MathUtils.clamp(-dx * 1.4, -0.32, 0.32)
      );

      // Drop Nitro Boost canister right near the center carving line!
      if (!this.hasDroppedThisPass && t >= 0.44) {
        this.hasDroppedThisPass = true;
        const dropZ = aheadZ - 2.0;
        const dropCenterX = terrain.getTrackCenterX(dropZ);
        const dropOffset = (Math.random() - 0.5) * 3.6;
        const dropX = dropCenterX + dropOffset;
        this.spawnNitroCanister(dropX, this.heliPos.y - 0.8, dropZ);
        droppedCanister = true;
      }

      const dist = this.heliPos.distanceTo(playerPos);
      heliProximity = THREE.MathUtils.clamp(1 - (dist - 12) / 38, 0, 1);

      if (t >= 1) {
        this.mode = 'idle';
        this.heliRoot.visible = false;
        this.nextDropTimer = 10.5 + Math.random() * 3.5;
      }
    } else if (this.mode === 'rescuing') {
      this.modeTimer += dt;
      // Hover directly overhead of the player while pulling them forward
      const hoverX = playerPos.x + Math.sin(this.elapsed * 3.5) * 0.45;
      const hoverY = playerPos.y + 6.4;
      const hoverZ = playerPos.z - 1.2;

      this.heliTargetPos.set(hoverX, hoverY, hoverZ);
      this.heliPos.lerp(this.heliTargetPos, Math.min(1, dt * 10.0));
      this.heliRoot.position.copy(this.heliPos);
      // Nose pitched forward as it surges downhill
      this.heliRoot.rotation.set(-0.24, 0, Math.sin(this.elapsed * 4.2) * 0.08);

      // Stretch rescue cable & air-lift beam from helicopter belly to rider
      const bellyX = this.heliPos.x;
      const bellyY = this.heliPos.y + 0.55;
      const bellyZ = this.heliPos.z;
      const riderChestY = playerPos.y + 1.05;
      const cableLen = Math.max(1.2, bellyY - riderChestY);

      this.rescueGroup.visible = true;
      this.rescueGroup.position.set(bellyX, bellyY, bellyZ);
      this.rescueCable.scale.set(1, cableLen, 1);
      this.rescueBeam.scale.set(1, cableLen, 1);
      this.rescueHarnessRing.position.set(playerPos.x - bellyX, riderChestY - bellyY, playerPos.z - bellyZ);
      this.rescueHarnessRing.rotation.z = this.elapsed * 5.0;

      heliProximity = 1.0;
    } else if (this.mode === 'departing') {
      this.modeTimer += dt;
      this.heliVel.set(-14.0, 9.5, -(playerSpeed + 18.0));
      this.heliPos.addScaledVector(this.heliVel, dt);
      this.heliRoot.position.copy(this.heliPos);
      this.heliRoot.rotation.set(-0.22, 0.35, 0.25);

      const dist = this.heliPos.distanceTo(playerPos);
      heliProximity = THREE.MathUtils.clamp(1 - (dist - 10) / 42, 0, 1);

      if (this.modeTimer >= 2.2) {
        this.mode = 'idle';
        this.heliRoot.visible = false;
      }
    }

    // Update active Nitro Boost canisters & check player pickup
    let collectedNitro = false;
    let nitroPos: THREE.Vector3 | null = null;

    for (const c of this.canisters) {
      if (!c.active) continue;
      c.age += dt;

      const groundY = terrain.getHeight(c.pos.x, c.pos.z);
      if (!c.landed) {
        c.vy -= 14.0 * dt;
        c.pos.y += c.vy * dt;
        if (c.pos.y <= groundY + 0.12) {
          c.pos.y = groundY + 0.12;
          c.vy = 0;
          c.landed = true;
        }
      } else {
        c.pos.y = groundY + 0.15 + Math.sin(this.elapsed * 4.5 + c.age) * 0.14;
      }

      c.root.position.copy(c.pos);
      c.modelWrap.rotation.y = this.elapsed * 2.8;
      c.modelWrap.rotation.z = Math.sin(this.elapsed * 3.2) * 0.12;
      const ringPulse = 1.0 + Math.sin(this.elapsed * 6.5) * 0.18;
      c.ring.scale.set(ringPulse, ringPulse, 1);
      c.beacon.visible = c.landed || c.age > 0.25;

      // Generous pickup hitbox for fast carving
      const dx = Math.abs(playerPos.x - c.pos.x);
      const dz = Math.abs(playerPos.z - c.pos.z);
      const dy = Math.abs(playerPos.y - c.pos.y);
      if (dx <= 2.35 && dz <= 2.75 && dy <= 2.9) {
        c.active = false;
        c.root.visible = false;
        collectedNitro = true;
        nitroPos = c.pos.clone();
        continue;
      }

      // Despawn once player has passed well beyond it
      if (c.pos.z > playerPos.z + 14 || c.age > 18) {
        c.active = false;
        c.root.visible = false;
      }
    }

    return {
      collectedNitro,
      nitroPos,
      heliProximity,
      droppedCanister,
      active: this.mode !== 'idle',
    };
  }
}
