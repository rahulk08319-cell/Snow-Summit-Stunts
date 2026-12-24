import * as THREE from 'three';
import { BoardId, GarageState, LedStickerId, OutfitId } from './types';

export interface GarageItemDef<T extends string> {
  id: T;
  name: string;
  tagline: string;
  cost: number;
  swatchPrimary: string;
  swatchAccent: string;
}

export interface BoardCatalogItem extends GarageItemDef<BoardId> {
  baseColor: string;
  stripeColor: string;
  accentColor: string;
  edgeHex: number;
  bindingHex: number;
  roughness: number;
  metalness: number;
  pattern: 'racing' | 'cyber' | 'carbon' | 'gold';
  scale: [number, number, number];
}

export interface LedCatalogItem extends GarageItemDef<LedStickerId> {
  colorHex: number;
  secondaryHex: number;
  emissiveIntensity: number;
  rainbow?: boolean;
}

export interface OutfitCatalogItem extends GarageItemDef<OutfitId> {
  jacketHex: number;
  jacketAccentHex: number;
  pantsHex: number;
  helmetHex: number;
  goggleHex: number;
  trimHex: number;
  backpackHex: number;
}

export const DEFAULT_GARAGE_STATE: GarageState = {
  equippedBoard: 'alpine_classic',
  equippedLed: 'none',
  equippedOutfit: 'alpine_orange',
  unlockedBoards: ['alpine_classic'],
  unlockedLeds: ['none'],
  unlockedOutfits: ['alpine_orange'],
};

export const BOARD_CATALOG: BoardCatalogItem[] = [
  {
    id: 'alpine_classic',
    name: 'Alpine Classic',
    tagline: 'All-mountain twin deck',
    cost: 0,
    swatchPrimary: '#ff5b2e',
    swatchAccent: '#f8fcff',
    baseColor: '#e84d22',
    stripeColor: '#f8fcff',
    accentColor: '#11263d',
    edgeHex: 0xd5e4ef,
    bindingHex: 0x1a2230,
    roughness: 0.28,
    metalness: 0.12,
    pattern: 'racing',
    scale: [1.0, 1.0, 1.0],
  },
  {
    id: 'neon_cyber',
    name: 'Neon Cyber',
    tagline: 'Wide freestyle synth deck',
    cost: 500,
    swatchPrimary: '#081b33',
    swatchAccent: '#22d3ee',
    baseColor: '#091a30',
    stripeColor: '#22d3ee',
    accentColor: '#f43f8e',
    edgeHex: 0x38e8ff,
    bindingHex: 0x0e2a47,
    roughness: 0.2,
    metalness: 0.32,
    pattern: 'cyber',
    scale: [1.07, 1.0, 1.04],
  },
  {
    id: 'powder_carbon',
    name: 'Powder Carbon',
    tagline: 'Woven carbon freeride',
    cost: 1200,
    swatchPrimary: '#1a2029',
    swatchAccent: '#2ee59d',
    baseColor: '#19202a',
    stripeColor: '#2ee59d',
    accentColor: '#e2f7ff',
    edgeHex: 0x94f7d0,
    bindingHex: 0x12161d,
    roughness: 0.34,
    metalness: 0.42,
    pattern: 'carbon',
    scale: [1.12, 1.04, 1.08],
  },
  {
    id: 'golden_apex',
    name: 'Golden Apex',
    tagline: 'Pro summit championship',
    cost: 2400,
    swatchPrimary: '#ffca3a',
    swatchAccent: '#1c1812',
    baseColor: '#f2b824',
    stripeColor: '#fff4c2',
    accentColor: '#161310',
    edgeHex: 0xffe48f,
    bindingHex: 0xc9921a,
    roughness: 0.18,
    metalness: 0.72,
    pattern: 'gold',
    scale: [1.05, 1.02, 1.06],
  },
];

export const LED_CATALOG: LedCatalogItem[] = [
  {
    id: 'none',
    name: 'Stock Clean',
    tagline: 'No LED underglow',
    cost: 0,
    swatchPrimary: '#1e293b',
    swatchAccent: '#64748b',
    colorHex: 0x000000,
    secondaryHex: 0x000000,
    emissiveIntensity: 0,
  },
  {
    id: 'cyan_pulse',
    name: 'Ice Cyan LED',
    tagline: 'Glacier bolt underglow',
    cost: 400,
    swatchPrimary: '#06b6d4',
    swatchAccent: '#a5f3fc',
    colorHex: 0x22d3ee,
    secondaryHex: 0xa5f3fc,
    emissiveIntensity: 2.2,
  },
  {
    id: 'solar_flare',
    name: 'Solar Flare LED',
    tagline: 'Blazing coral rail strip',
    cost: 850,
    swatchPrimary: '#ff5b2e',
    swatchAccent: '#ffca3a',
    colorHex: 0xff6b2b,
    secondaryHex: 0xffca3a,
    emissiveIntensity: 2.3,
  },
  {
    id: 'hyper_magenta',
    name: 'Hyper Magenta',
    tagline: 'Synthwave pink pulse',
    cost: 1400,
    swatchPrimary: '#f43f8e',
    swatchAccent: '#c084fc',
    colorHex: 0xf43f8e,
    secondaryHex: 0xa855f7,
    emissiveIntensity: 2.4,
  },
  {
    id: 'aurora_prism',
    name: 'Aurora Prism',
    tagline: 'Animated spectrum LEDs',
    cost: 2200,
    swatchPrimary: '#2ee59d',
    swatchAccent: '#38bdf8',
    colorHex: 0x2ee59d,
    secondaryHex: 0x38bdf8,
    emissiveIntensity: 2.5,
    rainbow: true,
  },
];

export const OUTFIT_CATALOG: OutfitCatalogItem[] = [
  {
    id: 'alpine_orange',
    name: 'Summit Orange',
    tagline: 'Classic backcountry pro',
    cost: 0,
    swatchPrimary: '#ff5b2e',
    swatchAccent: '#1d3557',
    jacketHex: 0xf05a28,
    jacketAccentHex: 0x1a2434,
    pantsHex: 0x223854,
    helmetHex: 0xf2f6fa,
    goggleHex: 0xff8c1a,
    trimHex: 0x22d3ee,
    backpackHex: 0x253042,
  },
  {
    id: 'cyber_teal',
    name: 'Cyber Glacier',
    tagline: 'Electric cyan & slate',
    cost: 450,
    swatchPrimary: '#06b6d4',
    swatchAccent: '#f43f8e',
    jacketHex: 0x10b8d6,
    jacketAccentHex: 0x0d1b2e,
    pantsHex: 0x1a2232,
    helmetHex: 0x141c29,
    goggleHex: 0xf43f8e,
    trimHex: 0x67e8f9,
    backpackHex: 0x132a42,
  },
  {
    id: 'crimson_pro',
    name: 'Alpine Crimson',
    tagline: 'Red jacket & snow white',
    cost: 1000,
    swatchPrimary: '#e11d48',
    swatchAccent: '#f8fafc',
    jacketHex: 0xdc2648,
    jacketAccentHex: 0x1c1926,
    pantsHex: 0xdde8f2,
    helmetHex: 0xe63956,
    goggleHex: 0xffca3a,
    trimHex: 0xffe066,
    backpackHex: 0x2b1d28,
  },
  {
    id: 'aurora_violet',
    name: 'Aurora Pulse',
    tagline: 'Ultraviolet & mint',
    cost: 1700,
    swatchPrimary: '#7c3aed',
    swatchAccent: '#2ee59d',
    jacketHex: 0x7c3aed,
    jacketAccentHex: 0x181333,
    pantsHex: 0x1e1b4b,
    helmetHex: 0xede9fe,
    goggleHex: 0x2ee59d,
    trimHex: 0x34d399,
    backpackHex: 0x2e1f5e,
  },
  {
    id: 'gold_summit',
    name: 'Apex Gold',
    tagline: 'Championship gold & onyx',
    cost: 2800,
    swatchPrimary: '#f59e0b',
    swatchAccent: '#18181b',
    jacketHex: 0xf5b31a,
    jacketAccentHex: 0x18181b,
    pantsHex: 0x1c1c22,
    helmetHex: 0x18181f,
    goggleHex: 0x38bdf8,
    trimHex: 0xffe680,
    backpackHex: 0x27231a,
  },
];

export const VALID_BOARD_IDS = new Set<string>(BOARD_CATALOG.map((b) => b.id));
export const VALID_LED_IDS = new Set<string>(LED_CATALOG.map((l) => l.id));
export const VALID_OUTFIT_IDS = new Set<string>(OUTFIT_CATALOG.map((o) => o.id));

export function getBoardDef(id: BoardId): BoardCatalogItem {
  return BOARD_CATALOG.find((b) => b.id === id) ?? BOARD_CATALOG[0];
}

export function getLedDef(id: LedStickerId): LedCatalogItem {
  return LED_CATALOG.find((l) => l.id === id) ?? LED_CATALOG[0];
}

export function getOutfitDef(id: OutfitId): OutfitCatalogItem {
  return OUTFIT_CATALOG.find((o) => o.id === id) ?? OUTFIT_CATALOG[0];
}

function createBoardDeckTexture(def: BoardCatalogItem): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = def.baseColor;
  ctx.fillRect(0, 0, 256, 512);

  if (def.pattern === 'racing') {
    // Bold alpine center racing stripes & summit chevron
    ctx.fillStyle = def.stripeColor;
    ctx.fillRect(102, 0, 52, 512);
    ctx.fillStyle = def.accentColor;
    ctx.fillRect(118, 0, 20, 512);
    ctx.fillStyle = def.stripeColor;
    ctx.beginPath();
    ctx.moveTo(28, 350);
    ctx.lineTo(128, 220);
    ctx.lineTo(228, 350);
    ctx.lineTo(202, 350);
    ctx.lineTo(128, 256);
    ctx.lineTo(54, 350);
    ctx.closePath();
    ctx.fill();
  } else if (def.pattern === 'cyber') {
    // Geometric neon synth grid + twin edge rails
    ctx.strokeStyle = def.stripeColor;
    ctx.lineWidth = 4;
    for (let y = 24; y < 512; y += 36) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(240, y);
      ctx.stroke();
    }
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.moveTo(128, 60);
    ctx.lineTo(210, 256);
    ctx.lineTo(128, 452);
    ctx.lineTo(46, 256);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.fillStyle = def.stripeColor;
    ctx.fillRect(12, 0, 14, 512);
    ctx.fillRect(230, 0, 14, 512);
  } else if (def.pattern === 'carbon') {
    // Carbon fiber weave pattern + electric mint chevrons
    for (let y = 0; y < 512; y += 16) {
      for (let x = 0; x < 256; x += 16) {
        ctx.fillStyle = (x / 16 + y / 16) % 2 === 0 ? '#232c38' : '#121821';
        ctx.fillRect(x, y, 16, 16);
      }
    }
    ctx.strokeStyle = def.stripeColor;
    ctx.lineWidth = 14;
    for (let i = 0; i < 4; i++) {
      const cy = 110 + i * 95;
      ctx.beginPath();
      ctx.moveTo(28, cy + 44);
      ctx.lineTo(128, cy - 18);
      ctx.lineTo(228, cy + 44);
      ctx.stroke();
    }
  } else {
    // Brushed golden apex championship graphic
    const grad = ctx.createLinearGradient(0, 0, 256, 512);
    grad.addColorStop(0, '#ffe37d');
    grad.addColorStop(0.5, '#d99816');
    grad.addColorStop(1, '#ffcf40');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = def.accentColor;
    ctx.beginPath();
    ctx.moveTo(0, 140);
    ctx.lineTo(128, 40);
    ctx.lineTo(256, 140);
    ctx.lineTo(256, 196);
    ctx.lineTo(128, 96);
    ctx.lineTo(0, 196);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 380);
    ctx.lineTo(128, 280);
    ctx.lineTo(256, 380);
    ctx.lineTo(256, 436);
    ctx.lineTo(128, 336);
    ctx.lineTo(0, 436);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Applies board styles, emissive LED sticker/underglow meshes, and outfit colorways
 * directly onto the loaded snowboarder.glb rig (or fallback board).
 */
export class RiderCustomizer {
  private riderRoot: THREE.Object3D | null = null;
  private boardNode: THREE.Object3D | null = null;
  private materialsByName = new Map<string, THREE.MeshStandardMaterial[]>();
  private boardTextures = new Map<BoardId, THREE.CanvasTexture>();

  private ledGroup: THREE.Group;
  private ledStripMat: THREE.MeshStandardMaterial;
  private ledDecalMat: THREE.MeshStandardMaterial;
  private activeLed: LedStickerId = 'none';
  private activeBoard: BoardId = 'alpine_classic';
  private activeOutfit: OutfitId = 'alpine_orange';
  private tmpColor = new THREE.Color();

  constructor() {
    this.ledGroup = new THREE.Group();
    this.ledGroup.name = 'BoardLedStickers';
    this.ledGroup.visible = false;

    this.ledStripMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.1,
    });

    this.ledDecalMat = new THREE.MeshStandardMaterial({
      color: 0xa5f3fc,
      emissive: 0xa5f3fc,
      emissiveIntensity: 2.4,
      roughness: 0.15,
      metalness: 0.15,
    });

    // Left & right neon underglow edge strips along the snowboard deck
    const railGeo = new THREE.BoxGeometry(0.032, 0.026, 1.44);
    const leftRail = new THREE.Mesh(railGeo, this.ledStripMat);
    leftRail.position.set(-0.185, 0.032, 0);
    const rightRail = new THREE.Mesh(railGeo, this.ledStripMat);
    rightRail.position.set(0.185, 0.032, 0);

    // Nose & tail neon arc bars
    const tipGeo = new THREE.BoxGeometry(0.26, 0.024, 0.04);
    const noseBar = new THREE.Mesh(tipGeo, this.ledDecalMat);
    noseBar.position.set(0, 0.055, -0.74);
    const tailBar = new THREE.Mesh(tipGeo, this.ledDecalMat);
    tailBar.position.set(0, 0.055, 0.74);

    // Glowing top-deck neon chevron decals (nose & tail)
    const decalGeo = new THREE.BoxGeometry(0.17, 0.014, 0.24);
    const noseDecal = new THREE.Mesh(decalGeo, this.ledDecalMat);
    noseDecal.position.set(0, 0.068, -0.56);
    noseDecal.rotation.y = Math.PI * 0.25;

    const tailDecal = new THREE.Mesh(decalGeo, this.ledDecalMat);
    tailDecal.position.set(0, 0.068, 0.56);
    tailDecal.rotation.y = Math.PI * 0.25;

    // Subtle glowing under-board neon core bar
    const underGeo = new THREE.BoxGeometry(0.24, 0.016, 1.28);
    const underMesh = new THREE.Mesh(underGeo, this.ledStripMat);
    underMesh.position.set(0, 0.012, 0);

    this.ledGroup.add(leftRail, rightRail, noseBar, tailBar, noseDecal, tailDecal, underMesh);
  }

  public bindRider(rider: THREE.Object3D, fallbackBoard?: THREE.Object3D): void {
    this.riderRoot = rider;
    this.materialsByName.clear();

    rider.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (!std || !std.isMeshStandardMaterial || !std.name) continue;
        const list = this.materialsByName.get(std.name) ?? [];
        if (!list.includes(std)) {
          list.push(std);
          this.materialsByName.set(std.name, list);
        }
      }
    });

    this.boardNode = rider.getObjectByName('Snowboard') || fallbackBoard || null;
    if (this.boardNode) {
      this.boardNode.add(this.ledGroup);
    }

    this.applyLoadout(this.activeBoard, this.activeLed, this.activeOutfit);
  }

  public applyLoadout(boardId: BoardId, ledId: LedStickerId, outfitId: OutfitId): void {
    this.activeBoard = boardId;
    this.activeLed = ledId;
    this.activeOutfit = outfitId;
    this.applyBoard(boardId);
    this.applyLed(ledId);
    this.applyOutfit(outfitId);
  }

  private setMatColor(name: string, hex: number, opts?: { roughness?: number; metalness?: number; clearMap?: boolean }): void {
    const mats = this.materialsByName.get(name);
    if (!mats) return;
    for (const mat of mats) {
      if (opts?.clearMap && mat.map) {
        mat.map = null;
        mat.needsUpdate = true;
      }
      mat.color.setHex(hex);
      if (opts?.roughness !== undefined) mat.roughness = opts.roughness;
      if (opts?.metalness !== undefined) mat.metalness = opts.metalness;
    }
  }

  private applyBoard(boardId: BoardId): void {
    const def = getBoardDef(boardId);
    if (this.boardNode) {
      this.boardNode.scale.set(def.scale[0], def.scale[1], def.scale[2]);
    }
    let tex = this.boardTextures.get(boardId);
    if (!tex) {
      tex = createBoardDeckTexture(def);
      this.boardTextures.set(boardId, tex);
    }

    const topMats = this.materialsByName.get('BoardTop');
    if (topMats) {
      for (const mat of topMats) {
        mat.map = tex;
        mat.color.setHex(0xffffff);
        mat.roughness = def.roughness;
        mat.metalness = def.metalness;
        mat.needsUpdate = true;
      }
    }
    this.setMatColor('BoardEdge', def.edgeHex, { roughness: 0.25, metalness: 0.65 });
    this.setMatColor('BoardBase', new THREE.Color(def.accentColor).getHex(), { roughness: 0.35, metalness: 0.2 });
    this.setMatColor('BindingDark', def.bindingHex);
  }

  private applyLed(ledId: LedStickerId): void {
    const def = getLedDef(ledId);
    if (ledId === 'none') {
      this.ledGroup.visible = false;
      return;
    }
    this.ledGroup.visible = true;
    this.ledStripMat.color.setHex(def.colorHex);
    this.ledStripMat.emissive.setHex(def.colorHex);
    this.ledStripMat.emissiveIntensity = def.emissiveIntensity;
    this.ledDecalMat.color.setHex(def.secondaryHex);
    this.ledDecalMat.emissive.setHex(def.secondaryHex);
    this.ledDecalMat.emissiveIntensity = def.emissiveIntensity * 1.08;
  }

  private applyOutfit(outfitId: OutfitId): void {
    const def = getOutfitDef(outfitId);
    // Clear embedded texture on JacketFabric so colorway tints cleanly without darkening
    this.setMatColor('JacketFabric', def.jacketHex, { roughness: 0.56, metalness: 0.04, clearMap: true });
    this.setMatColor('JacketAccent', def.jacketAccentHex);
    this.setMatColor('SnowPants', def.pantsHex);
    this.setMatColor('HelmetShell', def.helmetHex, { roughness: 0.22, metalness: 0.14 });
    this.setMatColor('GoggleLens', def.goggleHex, { roughness: 0.1, metalness: 0.85 });
    this.setMatColor('CyanAccent', def.trimHex);
    this.setMatColor('BackpackPack', def.backpackHex);
  }

  public update(elapsed: number): void {
    if (this.activeLed === 'none' || !this.ledGroup.visible) return;
    const def = getLedDef(this.activeLed);
    const pulse = 0.82 + 0.28 * Math.sin(elapsed * 5.4);
    if (def.rainbow) {
      const hue1 = (elapsed * 0.28) % 1;
      const hue2 = (hue1 + 0.32) % 1;
      this.tmpColor.setHSL(hue1, 0.95, 0.56);
      this.ledStripMat.color.copy(this.tmpColor);
      this.ledStripMat.emissive.copy(this.tmpColor);
      this.tmpColor.setHSL(hue2, 0.95, 0.62);
      this.ledDecalMat.color.copy(this.tmpColor);
      this.ledDecalMat.emissive.copy(this.tmpColor);
    }
    this.ledStripMat.emissiveIntensity = def.emissiveIntensity * pulse;
    this.ledDecalMat.emissiveIntensity = def.emissiveIntensity * 1.12 * pulse;
  }

  public dispose(): void {
    for (const tex of this.boardTextures.values()) {
      tex.dispose();
    }
    this.boardTextures.clear();
    this.ledStripMat.dispose();
    this.ledDecalMat.dispose();
    this.ledGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) {
        mesh.geometry.dispose();
      }
    });
  }
}
