import * as THREE from 'three';

export type PodiumPlacement = 1 | 2 | 3;

export interface PodiumConfig {
  mode: 'halfpipe' | 'ghost';
  placement: PodiumPlacement;
  title: string;
  subtitle: string;
  finalScore: number;
  scoreLabel: string;
  shredPointsEarned: number;
  stat1Label: string;
  stat1Value: string;
  stat2Label: string;
  stat2Value: string;
}

interface ConfettiPiece {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  phase: number;
}

const STEP_SPECS: Record<
  PodiumPlacement,
  { x: number; height: number; width: number; depth: number; metalHex: number; badgeText: string; badgeBg: string }
> = {
  1: {
    x: 0,
    height: 1.25,
    width: 1.72,
    depth: 1.56,
    metalHex: 0xffca3a,
    badgeText: '1ST',
    badgeBg: '#d98a0b',
  },
  2: {
    x: -1.78,
    height: 0.86,
    width: 1.54,
    depth: 1.44,
    metalHex: 0xd8e5f2,
    badgeText: '2ND',
    badgeBg: '#64748b',
  },
  3: {
    x: 1.78,
    height: 0.62,
    width: 1.54,
    depth: 1.44,
    metalHex: 0xd98043,
    badgeText: '3RD',
    badgeBg: '#9a4d22',
  },
};

function createPlaqueTexture(label: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 160);
  grad.addColorStop(0, '#0c2340');
  grad.addColorStop(1, '#061529');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 160);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 144);

  ctx.font = 'bold 74px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accentHex;
  ctx.shadowColor = accentHex;
  ctx.shadowBlur = 14;
  ctx.fillText(label, 128, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBannerTexture(mode: 'halfpipe' | 'ghost'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#071b33');
  grad.addColorStop(0.5, '#123a63');
  grad.addColorStop(1, '#071b33');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 128);

  const accent = mode === 'halfpipe' ? '#ffca3a' : '#22d3ee';
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 118, 512, 10);

  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#c8f0ff';
  ctx.fillText('SNOW SUMMIT STUNTS', 256, 36);

  ctx.font = 'bold 46px sans-serif';
  ctx.fillStyle = accent;
  ctx.shadowColor = accent;
  ctx.shadowBlur = 14;
  ctx.fillText(mode === 'halfpipe' ? 'HALFPIPE JAM PODIUM' : 'GHOST RACE PODIUM', 256, 84);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Self-contained 3D Alpine Victory Podium Celebration Stage.
 * Dynamically builds podium steps, alpine backdrop arch, 3D trophy, and celebratory confetti/snow-sparkles
 * on enter, and disposes all Three.js geometries, materials, and textures cleanly on exit.
 */
export class VictoryPodiumStage {
  public active = false;
  public config: PodiumConfig | null = null;

  private root: THREE.Group | null = null;
  private trophyGroup: THREE.Group | null = null;
  private trophyParent: THREE.Object3D | null = null;
  private trophyStarMesh: THREE.Mesh | null = null;

  private confettiMesh: THREE.InstancedMesh | null = null;
  private confettiPieces: ConfettiPiece[] = [];
  private sparklePoints: THREE.Points | null = null;
  private sparkleBasePos: Float32Array | null = null;

  private ownedGeometries: THREE.BufferGeometry[] = [];
  private ownedMaterials: THREE.Material[] = [];
  private ownedTextures: THREE.Texture[] = [];

  private anchor = new THREE.Vector3();
  private dummy = new THREE.Object3D();
  private elapsed = 0;

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMaterials.push(m);
    return m;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.ownedTextures.push(t);
    return t;
  }

  public enter(
    scene: THREE.Scene,
    anchorPos: THREE.Vector3,
    config: PodiumConfig,
    trophyAttachmentNode: THREE.Object3D | null
  ): void {
    this.exit(scene);

    this.active = true;
    this.config = config;
    this.anchor.copy(anchorPos);
    this.elapsed = 0;

    const root = new THREE.Group();
    root.name = 'VictoryPodiumRoot';
    root.position.copy(anchorPos);
    this.root = root;

    // 1. Snow-dusted alpine stone & timber circular stage deck
    const deckMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xeaf6ff,
        roughness: 0.62,
        metalness: 0.04,
      })
    );
    const deckRimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x16324f,
        roughness: 0.42,
        metalness: 0.35,
      })
    );
    const stageDeck = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(4.2, 4.7, 0.36, 24)), deckMat);
    stageDeck.position.y = 0.18;
    stageDeck.receiveShadow = true;
    root.add(stageDeck);

    const stageRim = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(4.22, 0.08, 10, 32)), deckRimMat);
    stageRim.rotation.x = Math.PI / 2;
    stageRim.position.y = 0.36;
    root.add(stageRim);

    // Subtle glowing alpine ring trim around the podium deck
    const accentHex = config.mode === 'halfpipe' ? 0xffca3a : 0x22d3ee;
    const glowTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: accentHex,
        emissiveIntensity: 1.5,
        roughness: 0.2,
        metalness: 0.2,
      })
    );
    const glowRing = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(4.06, 0.035, 8, 36)), glowTrimMat);
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.38;
    root.add(glowRing);

    // 2. 1st / 2nd / 3rd Place Podium Steps
    const stepBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x122b47,
        roughness: 0.38,
        metalness: 0.26,
      })
    );
    const snowCapMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf4fbff,
        roughness: 0.48,
        metalness: 0.05,
      })
    );

    const placements: PodiumPlacement[] = [1, 2, 3];
    for (const place of placements) {
      const spec = STEP_SPECS[place];
      const stepGroup = new THREE.Group();
      stepGroup.position.set(spec.x, 0.36, 0);

      const body = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(spec.width, spec.height, spec.depth)),
        stepBodyMat
      );
      body.position.y = spec.height * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      stepGroup.add(body);

      // Metallic trim collar at the top of each podium block
      const trimMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: spec.metalHex,
          emissive: spec.metalHex,
          emissiveIntensity: place === config.placement ? 0.55 : 0.16,
          roughness: 0.24,
          metalness: 0.78,
        })
      );
      const collar = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(spec.width + 0.08, 0.1, spec.depth + 0.08)),
        trimMat
      );
      collar.position.y = spec.height - 0.03;
      collar.castShadow = true;
      collar.receiveShadow = true;
      stepGroup.add(collar);

      // Crisp frosted top snow-pad
      const topPad = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(spec.width - 0.06, 0.04, spec.depth - 0.06)),
        snowCapMat
      );
      topPad.position.y = spec.height + 0.03;
      topPad.receiveShadow = true;
      stepGroup.add(topPad);

      // Front metallic placement plaque (1ST / 2ND / 3RD)
      const plaqueTex = this.trackTex(
        createPlaqueTexture(spec.badgeText, '#' + spec.metalHex.toString(16).padStart(6, '0'))
      );
      const plaqueMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          map: plaqueTex,
          roughness: 0.32,
          metalness: 0.22,
          emissive: spec.metalHex,
          emissiveIntensity: place === config.placement ? 0.28 : 0.08,
        })
      );
      const plaqueH = Math.min(0.56, spec.height * 0.62);
      const plaqueW = plaqueH * 1.6;
      const plaque = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(plaqueW, plaqueH)), plaqueMat);
      plaque.position.set(0, spec.height * 0.5, spec.depth * 0.5 + 0.012);
      stepGroup.add(plaque);

      root.add(stepGroup);
    }

    // 3. Alpine Celebration Arch & Banner behind the podium
    const pillarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e3a5f,
        roughness: 0.42,
        metalness: 0.52,
      })
    );
    const pillarGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 4.2, 10));
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-2.9, 2.45, -1.65);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(2.9, 2.45, -1.65);
    rightPillar.castShadow = true;
    root.add(leftPillar, rightPillar);

    const crossbar = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(6.1, 0.16, 0.18)), pillarMat);
    crossbar.position.set(0, 4.48, -1.65);
    root.add(crossbar);

    const bannerTex = this.trackTex(createBannerTexture(config.mode));
    const bannerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: bannerTex,
        emissive: accentHex,
        emissiveIntensity: 0.22,
        roughness: 0.35,
        metalness: 0.1,
      })
    );
    const banner = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(5.2, 1.25)), bannerMat);
    banner.position.set(0, 3.72, -1.55);
    root.add(banner);

    // 4. Sculpted 3D Trophy (Gold/Silver/Bronze) held in rider's raised hand
    this.buildTrophy(config.placement, trophyAttachmentNode);

    // 5. Celebratory Confetti Ribbons (InstancedMesh) & Golden Snow-Sparkle Particles
    this.buildConfetti(root);
    this.buildSparkles(root);

    scene.add(root);
  }

  private buildTrophy(placement: PodiumPlacement, attachmentNode: THREE.Object3D | null): void {
    const trophy = new THREE.Group();
    trophy.name = 'VictoryTrophy';

    const metalColor = placement === 1 ? 0xffcf40 : placement === 2 ? 0xe2edf8 : 0xdc8549;
    const metalMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: metalColor,
        emissive: metalColor,
        emissiveIntensity: 0.34,
        roughness: 0.18,
        metalness: 0.88,
      })
    );
    const baseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x141d2b,
        roughness: 0.36,
        metalness: 0.4,
      })
    );

    // Pedestal base
    const base = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.08, 12)), baseMat);
    base.position.y = 0.04;
    trophy.add(base);

    // Stem
    const stem = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.032, 0.055, 0.14, 10)), metalMat);
    stem.position.y = 0.15;
    trophy.add(stem);

    // Chalice cup
    const cup = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.16, 0.08, 0.24, 16)), metalMat);
    cup.position.y = 0.33;
    trophy.add(cup);

    // Lip ring
    const lip = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.16, 0.018, 8, 20)), metalMat);
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.45;
    trophy.add(lip);

    // Twin curved handles
    const handleGeo = this.trackGeo(new THREE.TorusGeometry(0.085, 0.016, 6, 14, Math.PI));
    const leftHandle = new THREE.Mesh(handleGeo, metalMat);
    leftHandle.position.set(-0.14, 0.34, 0);
    leftHandle.rotation.z = Math.PI * 0.5;
    const rightHandle = new THREE.Mesh(handleGeo, metalMat);
    rightHandle.position.set(0.14, 0.34, 0);
    rightHandle.rotation.z = -Math.PI * 0.5;
    trophy.add(leftHandle, rightHandle);

    // Glowing star emblem hovering just above cup rim
    const starMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff3b0,
        emissive: metalColor,
        emissiveIntensity: 1.85,
        roughness: 0.12,
        metalness: 0.4,
      })
    );
    const star = new THREE.Mesh(this.trackGeo(new THREE.OctahedronGeometry(0.085, 0)), starMat);
    star.position.y = 0.56;
    trophy.add(star);
    this.trophyStarMesh = star;

    this.trophyGroup = trophy;

    if (attachmentNode) {
      // Positioned cleanly and prominently in the rider's raised glove
      trophy.position.set(0.06, -0.32, 0.2);
      trophy.rotation.set(-1.25, 0, 0.12);
      trophy.scale.setScalar(1.38);
      attachmentNode.add(trophy);
      this.trophyParent = attachmentNode;
    } else if (this.root) {
      const spec = STEP_SPECS[placement];
      trophy.position.set(spec.x + 0.5, 0.36 + spec.height + 0.04, 0.3);
      trophy.scale.setScalar(1.38);
      this.root.add(trophy);
      this.trophyParent = this.root;
    }
  }

  private buildConfetti(root: THREE.Group): void {
    const count = 90;
    const geo = this.trackGeo(new THREE.PlaneGeometry(0.13, 0.075));
    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
      })
    );
    const inst = new THREE.InstancedMesh(geo, mat, count);
    const palette = [
      new THREE.Color(0xffca3a),
      new THREE.Color(0x22d3ee),
      new THREE.Color(0xff5b2e),
      new THREE.Color(0x2ee59d),
      new THREE.Color(0xf472b6),
      new THREE.Color(0xffffff),
    ];

    this.confettiPieces = [];
    for (let i = 0; i < count; i++) {
      inst.setColorAt(i, palette[i % palette.length]);
      this.confettiPieces.push({
        x: (Math.random() - 0.5) * 7.2,
        y: 1.0 + Math.random() * 5.2,
        z: (Math.random() - 0.5) * 5.2,
        vx: (Math.random() - 0.5) * 0.65,
        vy: -(0.85 + Math.random() * 1.15),
        vz: (Math.random() - 0.5) * 0.55,
        rx: Math.random() * Math.PI * 2,
        ry: Math.random() * Math.PI * 2,
        rz: Math.random() * Math.PI * 2,
        vrx: (Math.random() - 0.5) * 6.0,
        vry: (Math.random() - 0.5) * 6.0,
        vrz: (Math.random() - 0.5) * 5.0,
        phase: Math.random() * Math.PI * 2,
      });
    }
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
    this.confettiMesh = inst;
  }

  private buildSparkles(root: THREE.Group): void {
    const count = 110;
    const positions = new Float32Array(count * 3);
    const basePos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.8 + Math.random() * 4.2;
      const y = 0.5 + Math.random() * 4.6;
      basePos[i * 3] = Math.cos(ang) * rad;
      basePos[i * 3 + 1] = y;
      basePos[i * 3 + 2] = Math.sin(ang) * rad;
      positions[i * 3] = basePos[i * 3];
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = basePos[i * 3 + 2];
    }
    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = this.trackMat(
      new THREE.PointsMaterial({
        color: 0xffe89e,
        size: 0.075,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const pts = new THREE.Points(geo, mat);
    root.add(pts);
    this.sparklePoints = pts;
    this.sparkleBasePos = basePos;
  }

  public getRiderStepWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    const place = this.config?.placement ?? 1;
    const spec = STEP_SPECS[place];
    return target.set(this.anchor.x + spec.x, this.anchor.y + 0.36 + spec.height + 0.05, this.anchor.z);
  }

  public getAnchor(): THREE.Vector3 {
    return this.anchor;
  }

  public update(dt: number): void {
    if (!this.active) return;
    this.elapsed += dt;

    if (this.trophyStarMesh) {
      this.trophyStarMesh.rotation.y = this.elapsed * 2.6;
      this.trophyStarMesh.position.y = 0.56 + Math.sin(this.elapsed * 4.0) * 0.025;
    }

    if (this.confettiMesh) {
      for (let i = 0; i < this.confettiPieces.length; i++) {
        const p = this.confettiPieces[i];
        p.x += (p.vx + Math.sin(this.elapsed * 2.4 + p.phase) * 0.55) * dt;
        p.y += p.vy * dt;
        p.z += (p.vz + Math.cos(this.elapsed * 2.1 + p.phase) * 0.4) * dt;
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;

        if (p.y < 0.38) {
          p.y = 5.4 + Math.random() * 1.4;
          p.x = (Math.random() - 0.5) * 6.8;
          p.z = (Math.random() - 0.5) * 4.8;
        }

        this.dummy.position.set(p.x, p.y, p.z);
        this.dummy.rotation.set(p.rx, p.ry, p.rz);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.sparklePoints && this.sparkleBasePos) {
      const attr = this.sparklePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const count = arr.length / 3;
      for (let i = 0; i < count; i++) {
        const bx = this.sparkleBasePos[i * 3];
        const by = this.sparkleBasePos[i * 3 + 1];
        const bz = this.sparkleBasePos[i * 3 + 2];
        const t = this.elapsed * 0.9 + i * 0.37;
        arr[i * 3] = bx + Math.sin(t) * 0.25;
        arr[i * 3 + 1] = ((by + this.elapsed * 0.42 + i * 0.13) % 4.6) + 0.5;
        arr[i * 3 + 2] = bz + Math.cos(t * 0.85) * 0.25;
      }
      attr.needsUpdate = true;
    }
  }

  public exit(scene: THREE.Scene): void {
    if (this.trophyGroup && this.trophyParent) {
      this.trophyParent.remove(this.trophyGroup);
    }
    this.trophyGroup = null;
    this.trophyParent = null;
    this.trophyStarMesh = null;

    if (this.root) {
      scene.remove(this.root);
      this.root = null;
    }

    this.confettiMesh = null;
    this.confettiPieces = [];
    this.sparklePoints = null;
    this.sparkleBasePos = null;

    for (const geo of this.ownedGeometries) {
      geo.dispose();
    }
    this.ownedGeometries = [];

    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
    this.ownedMaterials = [];

    for (const tex of this.ownedTextures) {
      tex.dispose();
    }
    this.ownedTextures = [];

    this.active = false;
    this.config = null;
  }
}
