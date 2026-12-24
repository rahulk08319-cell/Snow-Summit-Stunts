import * as THREE from 'three';
import { PhotoFilterId } from './types';
import { ytPlayables } from './ytPlayables';

export interface PhotoFilterDef {
  id: PhotoFilterId;
  name: string;
  cssFilter: string;
  bloomBoost: number;
  exposureMult: number;
}

export const PHOTO_FILTERS: PhotoFilterDef[] = [
  {
    id: 'natural',
    name: 'Natural',
    cssFilter: 'none',
    bloomBoost: 0,
    exposureMult: 1.0,
  },
  {
    id: 'golden_hour',
    name: 'Golden',
    cssFilter: 'sepia(0.28) saturate(1.38) contrast(1.06) brightness(1.04) hue-rotate(-8deg)',
    bloomBoost: 0.1,
    exposureMult: 1.06,
  },
  {
    id: 'cyber_neon',
    name: 'Cyber Neon',
    cssFilter: 'saturate(1.75) contrast(1.18) hue-rotate(14deg)',
    bloomBoost: 0.22,
    exposureMult: 1.02,
  },
  {
    id: 'bw_contrast',
    name: 'B&W',
    cssFilter: 'grayscale(1) contrast(1.38) brightness(1.04)',
    bloomBoost: 0.04,
    exposureMult: 1.04,
  },
  {
    id: 'frost',
    name: 'Frost',
    cssFilter: 'saturate(1.18) contrast(1.08) brightness(1.06) hue-rotate(-14deg)',
    bloomBoost: 0.14,
    exposureMult: 1.08,
  },
];

export function getPhotoFilterDef(id: PhotoFilterId): PhotoFilterDef {
  return PHOTO_FILTERS.find((f) => f.id === id) ?? PHOTO_FILTERS[0];
}

export class FreestylePhotoMode {
  public active = false;
  public yaw = 0.65;
  public pitch = 0.22;
  public distance = 4.6;
  public filter: PhotoFilterId = 'natural';

  private savedCamPos = new THREE.Vector3();
  private savedCamQuat = new THREE.Quaternion();
  private savedFov = 68;
  private savedBloomStrength = 0.2;
  private savedExposure = 0.96;

  public enter(
    camera: THREE.PerspectiveCamera,
    bloomStrength: number,
    exposure: number
  ): void {
    this.active = true;
    this.savedCamPos.copy(camera.position);
    this.savedCamQuat.copy(camera.quaternion);
    this.savedFov = camera.fov;
    this.savedBloomStrength = bloomStrength;
    this.savedExposure = exposure;

    // Initialize orbit angle nicely to a dramatic 3/4 hero angle
    this.yaw = 0.62;
    this.pitch = 0.18;
    this.distance = 4.6;
    this.filter = 'natural';
  }

  public exit(
    camera: THREE.PerspectiveCamera,
    canvas: HTMLCanvasElement
  ): { bloomStrength: number; exposure: number } {
    this.active = false;
    camera.position.copy(this.savedCamPos);
    camera.quaternion.copy(this.savedCamQuat);
    camera.fov = this.savedFov;
    camera.updateProjectionMatrix();
    canvas.style.filter = 'none';
    return {
      bloomStrength: this.savedBloomStrength,
      exposure: this.savedExposure,
    };
  }

  public orbit(deltaYaw: number, deltaPitch: number): void {
    this.yaw += deltaYaw;
    this.pitch = Math.max(-0.42, Math.min(1.15, this.pitch + deltaPitch));
  }

  public setDistance(dist: number): void {
    this.distance = Math.max(2.2, Math.min(10.5, dist));
  }

  public resetAngle(): void {
    this.yaw = 0.62;
    this.pitch = 0.18;
    this.distance = 4.6;
  }

  public setFilter(filter: PhotoFilterId, canvas: HTMLCanvasElement): PhotoFilterDef {
    this.filter = filter;
    const def = getPhotoFilterDef(filter);
    canvas.style.filter = def.cssFilter;
    return def;
  }

  public applyCamera(camera: THREE.PerspectiveCamera, targetPos: THREE.Vector3): void {
    const focusY = targetPos.y + 0.85;
    const horiz = Math.cos(this.pitch) * this.distance;
    const camX = targetPos.x + Math.sin(this.yaw) * horiz;
    const camY = focusY + Math.sin(this.pitch) * this.distance;
    const camZ = targetPos.z + Math.cos(this.yaw) * horiz;

    camera.position.set(camX, camY, camZ);
    camera.lookAt(targetPos.x, focusY, targetPos.z);
    if (Math.abs(camera.fov - 56) > 0.1) {
      camera.fov = 56;
      camera.updateProjectionMatrix();
    }
  }

  public captureSnapshot(
    sourceCanvas: HTMLCanvasElement,
    renderNow: () => void
  ): string | null {
    try {
      renderNow();
      const w = sourceCanvas.width || sourceCanvas.clientWidth || 720;
      const h = sourceCanvas.height || sourceCanvas.clientHeight || 1280;
      const out = document.createElement('canvas');
      out.width = w;
      out.height = h;
      const ctx = out.getContext('2d');
      if (!ctx) return null;

      const def = getPhotoFilterDef(this.filter);
      ctx.filter = def.cssFilter;
      ctx.drawImage(sourceCanvas, 0, 0, w, h);
      ctx.filter = 'none';

      // Subtle stylish alpine watermark in bottom-right corner
      const pad = Math.max(16, Math.round(w * 0.03));
      const fontSize = Math.max(14, Math.round(w * 0.024));
      ctx.font = `700 ${fontSize}px ChakraPetch, sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(7, 25, 44, 0.55)';
      ctx.fillText('SNOW SUMMIT STUNTS', w - pad + 2, h - pad + 2);
      ctx.fillStyle = 'rgba(248, 252, 255, 0.85)';
      ctx.fillText('SNOW SUMMIT STUNTS', w - pad, h - pad);

      const dataUrl = out.toDataURL('image/png');
      if (!ytPlayables.isInPlayablesEnv()) {
        const link = document.createElement('a');
        link.download = `snow-summit-stunts-${Date.now()}.png`;
        link.href = dataUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      return dataUrl;
    } catch {
      return null;
    }
  }

  public getSavedBloomStrength(): number {
    return this.savedBloomStrength;
  }

  public getSavedExposure(): number {
    return this.savedExposure;
  }
}
