import { GrindVariation, RadioStationId, TrickPopupTier } from './types';
import { StarryNightSynthwave } from './synthwave';

type SfxKey =
  | 'jump'
  | 'grab'
  | 'spin'
  | 'land_clean'
  | 'land_perfect'
  | 'wipeout'
  | 'ui_click';

const SFX_URLS: Record<SfxKey, string> = {
  jump: 'assets/audio/sfx_jump.wav',
  grab: 'assets/audio/sfx_grab.wav',
  spin: 'assets/audio/sfx_spin.wav',
  land_clean: 'assets/audio/sfx_land_clean.wav',
  land_perfect: 'assets/audio/sfx_land_perfect.wav',
  wipeout: 'assets/audio/sfx_wipeout.wav',
  ui_click: 'assets/audio/sfx_ui_click.wav',
};

type VoiceKey = 'yeehaw' | 'massive' | 'stomped' | 'whoa' | 'oof' | 'wipeout';

const VOICE_URLS: Record<VoiceKey, string> = {
  yeehaw: 'assets/audio/vo_yeehaw.mp3',
  massive: 'assets/audio/vo_massive.mp3',
  stomped: 'assets/audio/vo_stomped.mp3',
  whoa: 'assets/audio/vo_whoa.mp3',
  oof: 'assets/audio/vo_oof.mp3',
  wipeout: 'assets/audio/vo_wipeout.mp3',
};

const RADIO_URLS: Record<Exclude<RadioStationId, 'off'>, string> = {
  synthwave: 'assets/audio/bgm_synthwave.mp3',
  acoustic: 'assets/audio/bgm_acoustic.mp3',
};

const RADIO_ORDER: RadioStationId[] = ['synthwave', 'acoustic', 'off'];

// Pentatonic-plus ascending semitone ladder for exhilarating arcade combo pitch scaling
const COMBO_SCALE_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBuffers = new Map<SfxKey, AudioBuffer>();
  private voiceBuffers = new Map<VoiceKey, AudioBuffer>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private lastVoiceTime = -10;
  private lastVoiceCategory: 'big_air' | 'stomp' | 'bail' | null = null;
  private voiceCycleIdx = 0;
  private popNoiseBuffer: AudioBuffer | null = null;
  private lastTrickPopupSfxTime = -1;
  private lastComboMultSfxTime = -1;
  private carveBuffer: AudioBuffer | null = null;
  private carveSource: AudioBufferSourceNode | null = null;
  private carveGain: GainNode | null = null;

  // Dynamic procedural snow carving, continuous sliding roar & edge-friction synthesizer
  private carveDynSource: AudioBufferSourceNode | null = null;
  private carveShearFilter: BiquadFilterNode | null = null;
  private carveShearGain: GainNode | null = null;
  private carveEdgeFilter: BiquadFilterNode | null = null;
  private carveEdgeGain: GainNode | null = null;
  private iceScrapeFilter: BiquadFilterNode | null = null;
  private iceScrapeResFilter: BiquadFilterNode | null = null;
  private iceScrapeGain: GainNode | null = null;
  private slideRoarFilter: BiquadFilterNode | null = null;
  private slideResonanceFilter: BiquadFilterNode | null = null;
  private slideRoarGain: GainNode | null = null;
  private carveDynMaster: GainNode | null = null;
  private lastCarvePitch = 1.0;
  private lastSnowDensity = 0.25;
  private lastIceScrapeTime = -1;
  private lastCrowdCheerTime = -1;
  private crowdNoiseBuffer: AudioBuffer | null = null;

  // Procedural helicopter rotor thump & turbine loop
  private heliRotorSource: AudioBufferSourceNode | null = null;
  private heliRotorFilter: BiquadFilterNode | null = null;
  private heliRotorGain: GainNode | null = null;
  private heliTurbineOsc: OscillatorNode | null = null;
  private heliTurbineGain: GainNode | null = null;

  private grindSource: AudioBufferSourceNode | null = null;
  private grindBandLow: BiquadFilterNode | null = null;
  private grindBandHigh: BiquadFilterNode | null = null;
  private grindSparkleFilter: BiquadFilterNode | null = null;
  private grindSparkleGain: GainNode | null = null;
  private grindRingOsc: OscillatorNode | null = null;
  private grindRingGain: GainNode | null = null;
  private grindScreechOsc: OscillatorNode | null = null;
  private grindScreechFilter: BiquadFilterNode | null = null;
  private grindScreechGain: GainNode | null = null;
  private grindGain: GainNode | null = null;
  private grindActive = false;

  // Dynamic wind whoosh & high-speed wind rush synthesizer (scales with speed, steep descents, big air & slow-mo)
  private windSource: AudioBufferSourceNode | null = null;
  private windBandFilter: BiquadFilterNode | null = null;
  private windRoarFilter: BiquadFilterNode | null = null;
  private windHighRushFilter: BiquadFilterNode | null = null;
  private windBandGain: GainNode | null = null;
  private windRoarGain: GainNode | null = null;
  private windHighRushGain: GainNode | null = null;
  private windMasterGain: GainNode | null = null;
  private windIntensity = 0;

  // Chasing avalanche rumble synthesizer
  private avalancheSource: AudioBufferSourceNode | null = null;
  private avalancheFilter: BiquadFilterNode | null = null;
  private avalancheGain: GainNode | null = null;
  private avalancheSubOsc: OscillatorNode | null = null;
  private avalancheSubGain: GainNode | null = null;

  // Starry Night procedural synthwave soundtrack & Dynamic Alpine Radio channels
  private synthwave: StarryNightSynthwave | null = null;
  private nightMusicRequested = false;
  private radioStation: RadioStationId = 'synthwave';
  private radioTracks = new Map<Exclude<RadioStationId, 'off'>, HTMLAudioElement>();
  private radioBaseVolume = 0.36;

  private unlocked = false;
  private muted = false;
  private systemAudioEnabled = true;
  private systemPaused = false;
  private adMuted = false;
  private loadingStarted = false;

  public isEffectivelyMuted(): boolean {
    return this.muted || !this.systemAudioEnabled || this.systemPaused || this.adMuted;
  }

  public isUserMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.applyMuteAndPowerState();
  }

  public setSystemAudioEnabled(enabled: boolean): void {
    this.systemAudioEnabled = Boolean(enabled);
    this.applyMuteAndPowerState();
  }

  public setSystemPaused(paused: boolean): void {
    this.systemPaused = Boolean(paused);
    this.applyMuteAndPowerState();
  }

  public setAdPlaying(playing: boolean): void {
    this.adMuted = Boolean(playing);
    this.applyMuteAndPowerState();
  }

  private applyMuteAndPowerState(): void {
    const effectivelyMuted = this.isEffectivelyMuted();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(effectivelyMuted ? 0 : 0.85, this.ctx.currentTime, 0.015);
    }
    if (effectivelyMuted) {
      this.setGrindIntensity(0);
      this.setCarveIntensity(0);
      this.setWindState(0, 0, 0, false);
      this.setAvalancheProximity(0);
      this.setHeliProximity(0);
      if (this.ctx && (this.systemPaused || this.adMuted || !this.systemAudioEnabled) && this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } else if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.syncRadioPlayback();
  }

  public unlock(): void {
    if (this.unlocked) {
      if (!this.systemPaused && !this.adMuted && this.systemAudioEnabled && this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.syncRadioPlayback();
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isEffectivelyMuted() ? 0 : 0.85;
    this.masterGain.connect(this.ctx.destination);
    this.unlocked = true;

    if (this.systemPaused || this.adMuted || !this.systemAudioEnabled) {
      if (this.ctx.state === 'running') {
        void this.ctx.suspend();
      }
    } else if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    if (!this.loadingStarted) {
      this.loadingStarted = true;
      this.startDynamicCarveLoop();
      this.startHeliLoop();
      this.startGrindLoop();
      this.startWindLoop();
      this.startAvalancheLoop();
      void this.loadAllBuffers();
      this.initRadioTracks();
      this.syncRadioPlayback();
    }
  }

  private async loadAllBuffers(): Promise<void> {
    if (!this.ctx) return;
    const entries = Object.entries(SFX_URLS) as [SfxKey, string][];
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          if (this.ctx) {
            const decoded = await this.ctx.decodeAudioData(arr);
            this.sfxBuffers.set(key, decoded);
          }
        } catch {
          // Non-fatal if an audio file is unavailable
        }
      })
    );

    try {
      const resp = await fetch('assets/audio/sfx_carve_loop.wav');
      if (resp.ok && this.ctx) {
        const arr = await resp.arrayBuffer();
        this.carveBuffer = await this.ctx.decodeAudioData(arr);
        this.startCarveLoop();
      }
    } catch {
      // Ignore
    }

    const voiceEntries = Object.entries(VOICE_URLS) as [VoiceKey, string][];
    await Promise.all(
      voiceEntries.map(async ([key, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          if (this.ctx) {
            const decoded = await this.ctx.decodeAudioData(arr);
            this.voiceBuffers.set(key, decoded);
          }
        } catch {
          // Non-fatal; fallback synth voice handles missing buffers
        }
      })
    );
  }

  private initRadioTracks(): void {
    const entries = Object.entries(RADIO_URLS) as [Exclude<RadioStationId, 'off'>, string][];
    for (const [station, url] of entries) {
      if (this.radioTracks.has(station)) continue;
      const el = new Audio(url);
      el.loop = true;
      el.preload = 'auto';
      el.volume = 0;
      this.radioTracks.set(station, el);
    }
  }

  public setRadioStation(station: RadioStationId, playTunerSfx = false): void {
    const valid: RadioStationId =
      station === 'acoustic' ? 'acoustic' : station === 'off' ? 'off' : 'synthwave';
    const changed = this.radioStation !== valid;
    this.radioStation = valid;
    if (changed && playTunerSfx) {
      this.playRadioSwitchSfx(valid);
    }
    this.syncRadioPlayback();
  }

  public cycleRadioStation(): RadioStationId {
    const idx = RADIO_ORDER.indexOf(this.radioStation);
    const next = RADIO_ORDER[(idx + 1) % RADIO_ORDER.length];
    this.setRadioStation(next, true);
    return next;
  }

  public getRadioStation(): RadioStationId {
    return this.radioStation;
  }

  public isRadioPlaying(): boolean {
    return !this.isEffectivelyMuted() && this.radioStation !== 'off';
  }

  public setNightRunMusic(active: boolean): void {
    this.nightMusicRequested = active;
    this.syncRadioPlayback();
  }

  private syncRadioPlayback(): void {
    const shouldPlay = this.unlocked && !this.isEffectivelyMuted() && this.radioStation !== 'off';

    // Pause procedural synthwave fallback unless explicitly used as fallback
    if (this.synthwave && (!shouldPlay || this.radioStation !== 'synthwave')) {
      this.synthwave.stop();
    }

    for (const [station, el] of this.radioTracks.entries()) {
      const isTarget = shouldPlay && station === this.radioStation;
      if (isTarget) {
        el.volume = station === 'acoustic' ? this.radioBaseVolume * 1.05 : this.radioBaseVolume;
        if (el.paused) {
          void el.play().catch(() => {
            // Fallback to procedural synthwave if MP3 autoplay/decode is unavailable on Synthwave channel
            if (station === 'synthwave' && this.ctx && this.masterGain) {
              if (!this.synthwave) {
                this.synthwave = new StarryNightSynthwave(this.ctx, this.masterGain);
              }
              this.synthwave.start();
            }
          });
        }
      } else {
        el.volume = 0;
        if (!el.paused) {
          el.pause();
        }
      }
    }
  }

  public playRadioSwitchSfx(station: RadioStationId): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Brief analog FM radio tuner static burst
    const noiseBuf = this.ensurePopNoiseBuffer();
    if (noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(station === 'off' ? 1400 : 2600, now);
      bp.Q.value = 2.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.14, now + 0.012);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.1);
    }

    // Crisp station confirmation chime (neon fifth for Synthwave, warm acoustic third for Acoustic, soft low click for Off)
    const freqs =
      station === 'synthwave'
        ? [587.33, 880.0]
        : station === 'acoustic'
          ? [440.0, 554.37]
          : [329.63, 220.0];
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.042;
      const osc = this.ctx.createOscillator();
      osc.type = station === 'synthwave' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqs[i], t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.12, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    }
  }

  public isSynthwaveActive(): boolean {
    return Boolean(!this.isEffectivelyMuted() && (this.radioStation === 'synthwave' || (this.nightMusicRequested && this.synthwave?.isActive())));
  }

  private startCarveLoop(): void {
    if (!this.ctx || !this.masterGain || !this.carveBuffer || this.carveSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.carveBuffer;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0;
    src.connect(gain);
    gain.connect(this.masterGain);
    src.start(0);
    this.carveSource = src;
    this.carveGain = gain;
  }

  /**
   * Procedural Web Audio snow carving & edge-friction synthesizer:
   * Dual-band sculpted snow-grain noise (plush powder shear + crisp metal-edge bite)
   * whose pitch, filter cutoff, Q, and edge-friction balance dynamically shift with
   * turning speed and snow density.
   */
  private startDynamicCarveLoop(): void {
    if (!this.ctx || !this.masterGain || this.carveDynSource) return;
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 2.2);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);

    let b0 = 0, b1 = 0, b2 = 0;
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.992 * b0 + white * 0.068;
      b1 = 0.962 * b1 + white * 0.16;
      b2 = 0.85 * b2 + white * 0.34;
      const pink = (b0 + b1 + b2) * 0.32;
      // Crisp crystalline snow-edge grain
      const crisp = (white - prev * 0.55) * 0.48;
      prev = white;
      const t = i / sampleRate;
      const grain = 0.84 + 0.16 * Math.sin(t * 2 * Math.PI * 17.0) * Math.cos(t * 2 * Math.PI * 5.5);
      data[i] = Math.max(-1, Math.min(1, (pink * 0.65 + crisp * 0.55) * grain));
    }

    const fade = Math.min(2000, Math.floor(len * 0.05));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[len - fade + i] = data[len - fade + i] * (1 - t) + data[i] * t;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    // 1. Powder Shear body (sweeps with turning speed & snow density)
    const shearFilter = this.ctx.createBiquadFilter();
    shearFilter.type = 'bandpass';
    shearFilter.frequency.value = 780;
    shearFilter.Q.value = 1.15;

    const shearGain = this.ctx.createGain();
    shearGain.gain.value = 0.72;

    // 2. Steel Edge-Friction bite (cuts through sharply during hard carves & packed/icy snow)
    const edgeFilter = this.ctx.createBiquadFilter();
    edgeFilter.type = 'bandpass';
    edgeFilter.frequency.value = 2400;
    edgeFilter.Q.value = 2.4;

    const edgeGain = this.ctx.createGain();
    edgeGain.gain.value = 0.25;

    // 2b. Crisp Board-on-Ice Edge Scrape (glassy high-pass + resonant crystalline formant for ice patches & steep halfpipe walls)
    const iceScrapeFilter = this.ctx.createBiquadFilter();
    iceScrapeFilter.type = 'highpass';
    iceScrapeFilter.frequency.value = 3400;
    iceScrapeFilter.Q.value = 2.2;

    const iceScrapeResFilter = this.ctx.createBiquadFilter();
    iceScrapeResFilter.type = 'bandpass';
    iceScrapeResFilter.frequency.value = 4600;
    iceScrapeResFilter.Q.value = 5.4;

    const iceScrapeGain = this.ctx.createGain();
    iceScrapeGain.gain.value = 0.0;

    // 3. Continuous Snow-Sliding Roar (lowpass rumble + low-mid body resonance scaling with speed, descent steepness & carve)
    const roarFilter = this.ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.value = 320;
    roarFilter.Q.value = 1.2;

    const resonanceFilter = this.ctx.createBiquadFilter();
    resonanceFilter.type = 'peaking';
    resonanceFilter.frequency.value = 195;
    resonanceFilter.Q.value = 2.1;
    resonanceFilter.gain.value = 7.5;

    const roarGain = this.ctx.createGain();
    roarGain.gain.value = 0.55;

    const master = this.ctx.createGain();
    master.gain.value = 0;

    src.connect(shearFilter);
    shearFilter.connect(shearGain);
    shearGain.connect(master);

    src.connect(edgeFilter);
    edgeFilter.connect(edgeGain);
    edgeGain.connect(master);

    src.connect(iceScrapeFilter);
    iceScrapeFilter.connect(iceScrapeResFilter);
    iceScrapeResFilter.connect(iceScrapeGain);
    iceScrapeGain.connect(master);

    src.connect(roarFilter);
    roarFilter.connect(resonanceFilter);
    resonanceFilter.connect(roarGain);
    roarGain.connect(master);

    master.connect(this.masterGain);
    src.start(0);

    this.carveDynSource = src;
    this.carveShearFilter = shearFilter;
    this.carveShearGain = shearGain;
    this.carveEdgeFilter = edgeFilter;
    this.carveEdgeGain = edgeGain;
    this.iceScrapeFilter = iceScrapeFilter;
    this.iceScrapeResFilter = iceScrapeResFilter;
    this.iceScrapeGain = iceScrapeGain;
    this.slideRoarFilter = roarFilter;
    this.slideResonanceFilter = resonanceFilter;
    this.slideRoarGain = roarGain;
    this.carveDynMaster = master;
  }

  /**
   * Procedural rescue helicopter rotor blade thump + subtle turbine whine loop.
   */
  private startHeliLoop(): void {
    if (!this.ctx || !this.masterGain || this.heliRotorSource) return;
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 1.6);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);

    // Blade-pass rhythmic chop (~13.5 Hz main rotor whop-whop-whop)
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const white = Math.random() * 2 - 1;
      lp = lp * 0.86 + white * 0.14;
      const bladePhase = t * 2 * Math.PI * 13.5;
      const chop = Math.pow(0.5 + 0.5 * Math.sin(bladePhase), 2.4);
      const slap = Math.sin(bladePhase * 2.0) * 0.18 * chop;
      data[i] = Math.max(-1, Math.min(1, (lp * 2.2 * (0.22 + 0.78 * chop) + slap) * 0.8));
    }

    const fade = Math.min(1600, Math.floor(len * 0.05));
    for (let i = 0; i < fade; i++) {
      const u = i / fade;
      data[len - fade + i] = data[len - fade + i] * (1 - u) + data[i] * u;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 240;
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    const turbineOsc = this.ctx.createOscillator();
    turbineOsc.type = 'sine';
    turbineOsc.frequency.value = 460;
    const turbineGain = this.ctx.createGain();
    turbineGain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    turbineOsc.connect(turbineGain);
    turbineGain.connect(this.masterGain);

    src.start(0);
    turbineOsc.start(0);

    this.heliRotorSource = src;
    this.heliRotorFilter = filter;
    this.heliRotorGain = gain;
    this.heliTurbineOsc = turbineOsc;
    this.heliTurbineGain = turbineGain;
  }

  /**
   * Procedural Web Audio metallic rail-scraping synthesizer:
   * combines gritty high-frequency steel friction noise, dual resonant metallic bandpass
   * formants, and subtle inharmonic steel-pipe modal ringing.
   */
  private startGrindLoop(): void {
    if (!this.ctx || !this.masterGain || this.grindSource) return;
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 1.5);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);

    // Generate gritty metallic scrape texture with micro-chatter and inharmonic steel partials
    let prevNoise = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const white = Math.random() * 2 - 1;
      // Differentiated high-frequency steel edge hiss + raw grit
      const highGrit = white - prevNoise * 0.65;
      prevNoise = white;

      // Subtle micro-chatter envelope (board edge biting along metal rail seams)
      const chatter = 0.78 + 0.22 * Math.sin(t * 2 * Math.PI * 23.5) * Math.sin(t * 2 * Math.PI * 7.2);

      // Inharmonic hollow steel pipe partials
      const partials =
        Math.sin(t * 2 * Math.PI * 1090) * 0.14 +
        Math.sin(t * 2 * Math.PI * 1840) * 0.16 +
        Math.sin(t * 2 * Math.PI * 2960) * 0.12 +
        Math.sin(t * 2 * Math.PI * 4320) * 0.08;

      data[i] = Math.max(-1, Math.min(1, (highGrit * 0.62 + partials * 0.58) * chatter * 0.72));
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    // Dual parallel resonant bandpass filters for distinct steel-on-steel scrape character
    const bandLow = this.ctx.createBiquadFilter();
    bandLow.type = 'bandpass';
    bandLow.frequency.value = 1680;
    bandLow.Q.value = 3.8;

    const bandHigh = this.ctx.createBiquadFilter();
    bandHigh.type = 'bandpass';
    bandHigh.frequency.value = 3850;
    bandHigh.Q.value = 4.6;

    const highEdge = this.ctx.createBiquadFilter();
    highEdge.type = 'highpass';
    highEdge.frequency.value = 900;

    // Subtle metallic harmonic resonator oscillator modulated while grinding
    const ringOsc = this.ctx.createOscillator();
    ringOsc.type = 'sawtooth';
    ringOsc.frequency.value = 1480;
    const ringFilter = this.ctx.createBiquadFilter();
    ringFilter.type = 'bandpass';
    ringFilter.frequency.value = 2250;
    ringFilter.Q.value = 9.0;
    const ringGain = this.ctx.createGain();
    ringGain.gain.value = 0.0;

    // Crisp resonant rail friction screech & high-frequency metallic sparkle layer
    const sparkleFilter = this.ctx.createBiquadFilter();
    sparkleFilter.type = 'bandpass';
    sparkleFilter.frequency.value = 6200;
    sparkleFilter.Q.value = 3.2;
    const sparkleGain = this.ctx.createGain();
    sparkleGain.gain.value = 0.0;

    const screechOsc = this.ctx.createOscillator();
    screechOsc.type = 'triangle';
    screechOsc.frequency.value = 3180;
    const screechFilter = this.ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.value = 3450;
    screechFilter.Q.value = 12.0;
    const screechGain = this.ctx.createGain();
    screechGain.gain.value = 0.0;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    src.connect(highEdge);
    highEdge.connect(bandLow);
    highEdge.connect(bandHigh);
    highEdge.connect(sparkleFilter);
    bandLow.connect(gain);
    bandHigh.connect(gain);
    sparkleFilter.connect(sparkleGain);
    sparkleGain.connect(gain);

    ringOsc.connect(ringFilter);
    ringFilter.connect(ringGain);
    ringGain.connect(gain);

    screechOsc.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(gain);

    gain.connect(this.masterGain);
    src.start(0);
    ringOsc.start(0);
    screechOsc.start(0);

    this.grindSource = src;
    this.grindBandLow = bandLow;
    this.grindBandHigh = bandHigh;
    this.grindSparkleFilter = sparkleFilter;
    this.grindSparkleGain = sparkleGain;
    this.grindRingOsc = ringOsc;
    this.grindRingGain = ringGain;
    this.grindScreechOsc = screechOsc;
    this.grindScreechFilter = screechFilter;
    this.grindScreechGain = screechGain;
    this.grindGain = gain;
  }

  public setCarveIntensity(intensity: number): void {
    this.setCarveState(intensity, intensity * 0.5, 1.0, this.lastSnowDensity, false, 0.25);
  }

  /**
   * Dynamically modulates continuous snow-sliding roar (filtered noise + low-mid resonance),
   * powder shear, and steel edge-friction based on downhill speed, descent steepness,
   * carving angle / turning speed, and snow density.
   */
  public setCarveState(
    intensity: number,
    turnSpeedNorm: number,
    speedRatio: number,
    snowDensity: number,
    onIce = false,
    descentSteepness = 0.25,
    wallSteepness = 0
  ): void {
    const clampedInt = Math.max(0, Math.min(1, intensity));
    const turn = Math.max(0, Math.min(1, turnSpeedNorm));
    const spd = Math.max(0.5, Math.min(1.85, speedRatio));
    const steep = Math.max(0, Math.min(1, descentSteepness));
    const wall = Math.max(0, Math.min(1, wallSteepness));
    const density = onIce ? 0.0 : Math.max(0, Math.min(1, snowDensity));

    // Pitch shifts upward with downhill speed, steepness of descent, and carving angle; lowers slightly in deep powder
    const pitch = Math.max(
      0.72,
      Math.min(1.68, 0.8 + turn * 0.4 + (spd - 0.78) * 0.26 + steep * 0.22 - density * 0.13 + (onIce ? 0.16 : wall * 0.12))
    );
    this.lastCarvePitch = pitch;
    this.lastSnowDensity = density;

    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Modulate optional decoded wav layer subtly alongside procedural synth
    if (this.carveGain && this.carveSource) {
      const wavTarget = this.isEffectivelyMuted() ? 0 : clampedInt * 0.14;
      this.carveGain.gain.setTargetAtTime(wavTarget, now, 0.05);
      this.carveSource.playbackRate.setTargetAtTime(pitch, now, 0.05);
    }

    if (
      !this.carveDynMaster ||
      !this.carveDynSource ||
      !this.carveShearFilter ||
      !this.carveShearGain ||
      !this.carveEdgeFilter ||
      !this.carveEdgeGain
    ) {
      return;
    }

    const active = clampedInt > 0.02 && !this.isEffectivelyMuted();
    const masterVol = active
      ? (0.1 + clampedInt * 0.36) * (0.84 + turn * 0.32 + steep * 0.22 + (onIce ? 0.14 : wall * 0.1))
      : 0;
    this.carveDynMaster.gain.setTargetAtTime(masterVol, now, active ? 0.045 : 0.075);
    this.carveDynSource.playbackRate.setTargetAtTime(pitch, now, 0.05);

    // Deeper powder lowers cutoff for a plush deep shush; packed snow / steep speed raises cutoff for crisp bite
    const shearFreq = Math.max(
      360,
      Math.min(2400, (560 + turn * 960 + (spd - 0.7) * 380 + steep * 280) * (1.12 - density * 0.4) + (onIce ? 340 : wall * 240))
    );
    this.carveShearFilter.frequency.setTargetAtTime(shearFreq, now, 0.05);
    this.carveShearFilter.Q.setTargetAtTime(0.95 + turn * 0.85 + (onIce ? 0.7 : wall * 0.45 - density * 0.25), now, 0.06);
    this.carveShearGain.gain.setTargetAtTime(0.55 + density * 0.42, now, 0.05);

    // Edge-friction bite surges sharply during aggressive carves and on packed snow / glacier ice
    const edgeFreq = Math.max(
      1400,
      Math.min(5000, 1750 + turn * 1850 + (spd - 0.7) * 520 + steep * 260 - density * 500 + (onIce ? 650 : wall * 480))
    );
    const edgePresence = Math.pow(turn, 1.2) * (1.05 - density * 0.42) + (onIce ? 0.55 : wall * 0.35);
    this.carveEdgeFilter.frequency.setTargetAtTime(edgeFreq, now, 0.045);
    this.carveEdgeFilter.Q.setTargetAtTime(1.8 + turn * 1.4 + (onIce ? 1.2 : wall * 0.7), now, 0.05);
    this.carveEdgeGain.gain.setTargetAtTime(Math.min(1.18, 0.14 + edgePresence * 0.74), now, 0.045);

    // Crisp icy board edge-scrape layer: glassy high-frequency bite on glacier ice & hard halfpipe wall carves
    if (this.iceScrapeFilter && this.iceScrapeResFilter && this.iceScrapeGain) {
      const iceDrive = onIce
        ? Math.min(1.0, 0.32 + turn * 0.72 + (spd - 0.7) * 0.22)
        : wall > 0.32
          ? Math.min(0.88, (wall - 0.32) * 0.95 * (0.4 + turn * 0.8))
          : 0;
      const iceTarget = active && iceDrive > 0.04 ? Math.min(1.15, iceDrive * 0.95) : 0;
      const iceCut = Math.max(2900, Math.min(6200, 3300 + turn * 1600 + (spd - 0.7) * 650 + (onIce ? 420 : wall * 340)));
      const iceRes = Math.max(3600, Math.min(7200, 4200 + turn * 1850 + (spd - 0.7) * 700));
      this.iceScrapeFilter.frequency.setTargetAtTime(iceCut, now, 0.035);
      this.iceScrapeResFilter.frequency.setTargetAtTime(iceRes, now, 0.035);
      this.iceScrapeResFilter.Q.setTargetAtTime(onIce ? 6.2 + turn * 2.4 : 4.6 + wall * 2.2, now, 0.04);
      this.iceScrapeGain.gain.setTargetAtTime(iceTarget, now, active ? 0.03 : 0.05);
    }

    // Continuous snow-sliding roar: lowpass rumble + low-mid body resonance scaling with speed, steepness & carve
    if (this.slideRoarFilter && this.slideResonanceFilter && this.slideRoarGain) {
      const roarCutoff = Math.max(
        210,
        Math.min(920, 240 + (spd - 0.5) * 290 + steep * 260 + turn * 190 - density * 60)
      );
      const resFreq = Math.max(
        130,
        Math.min(430, 148 + (spd - 0.5) * 115 + steep * 105 + turn * 75)
      );
      const roarPresence = active
        ? Math.min(1.35, 0.36 + (spd - 0.5) * 0.38 + steep * 0.38 + turn * 0.35 + density * 0.16)
        : 0;
      this.slideRoarFilter.frequency.setTargetAtTime(roarCutoff, now, 0.055);
      this.slideRoarFilter.Q.setTargetAtTime(1.0 + steep * 0.75 + turn * 0.5, now, 0.06);
      this.slideResonanceFilter.frequency.setTargetAtTime(resFreq, now, 0.055);
      this.slideResonanceFilter.gain.setTargetAtTime(5.5 + steep * 4.5 + turn * 3.0, now, 0.06);
      this.slideRoarGain.gain.setTargetAtTime(roarPresence, now, active ? 0.05 : 0.08);
    }
  }

  public getCarvePitch(): number {
    return this.lastCarvePitch;
  }

  public getSnowDensity(): number {
    return this.lastSnowDensity;
  }

  public setHeliProximity(proximity: number, isRescue = false): void {
    if (!this.ctx || !this.heliRotorGain || !this.heliRotorFilter || !this.heliRotorSource || !this.heliTurbineGain || !this.heliTurbineOsc) {
      return;
    }
    const now = this.ctx.currentTime;
    const p = this.isEffectivelyMuted() ? 0 : Math.max(0, Math.min(1, proximity));
    const rotorVol = p > 0.02 ? p * (isRescue ? 0.42 : 0.26) : 0;
    this.heliRotorGain.gain.setTargetAtTime(rotorVol, now, 0.08);
    this.heliRotorFilter.frequency.setTargetAtTime(175 + p * (isRescue ? 290 : 185), now, 0.08);
    this.heliRotorSource.playbackRate.setTargetAtTime(isRescue ? 1.18 : 0.96 + p * 0.14, now, 0.08);
    this.heliTurbineGain.gain.setTargetAtTime(p > 0.05 ? p * (isRescue ? 0.045 : 0.025) : 0, now, 0.09);
    this.heliTurbineOsc.frequency.setTargetAtTime(isRescue ? 560 : 440 + p * 75, now, 0.1);
  }

  public playNitroBoost(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // 1. Afterburner ignition punch + rising harmonic jet sweep
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.56);

    osc2.frequency.setValueAtTime(280, now);
    osc2.frequency.exponentialRampToValueAtTime(1180, now + 0.26);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(2600, now + 0.3);
    filter.Q.value = 1.8;

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.64);
    osc2.stop(now + 0.64);

    // 2. Crisp jet noise burst
    const noiseBuf = this.ensurePopNoiseBuffer();
    if (noiseBuf) {
      const nsrc = this.ctx.createBufferSource();
      nsrc.buffer = noiseBuf;
      nsrc.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, now);
      bp.frequency.exponentialRampToValueAtTime(3400, now + 0.24);
      bp.frequency.exponentialRampToValueAtTime(1400, now + 0.55);
      bp.Q.value = 1.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.24, now + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      nsrc.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      nsrc.start(now);
      nsrc.stop(now + 0.6);
    }
  }

  public playHeliRescue(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Heroic two-tone alpine rescue beacon chime + upward winch lift whoosh
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    }

    // Air-lift winch rising swell
    const liftOsc = this.ctx.createOscillator();
    const liftGain = this.ctx.createGain();
    liftOsc.type = 'sine';
    liftOsc.frequency.setValueAtTime(180, now);
    liftOsc.frequency.exponentialRampToValueAtTime(540, now + 0.65);
    liftGain.gain.setValueAtTime(0.001, now);
    liftGain.gain.linearRampToValueAtTime(0.18, now + 0.12);
    liftGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    liftOsc.connect(liftGain);
    liftGain.connect(this.masterGain);
    liftOsc.start(now);
    liftOsc.stop(now + 0.75);
  }

  public setGrindIntensity(
    intensity: number,
    speedRatio = 1.0,
    variation: GrindVariation | boolean = '50-50'
  ): void {
    if (!this.ctx || !this.grindGain) return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, intensity));
    const active = clamped > 0.02 && !this.isEffectivelyMuted();
    this.grindActive = active;

    const kind: GrindVariation =
      typeof variation === 'boolean' ? (variation ? 'boardslide' : '50-50') : variation;
    const isBoardslide = kind === 'boardslide';
    const isTailpress = kind === 'tailpress';

    const targetGain = active ? clamped * (isBoardslide ? 0.42 : isTailpress ? 0.38 : 0.34) : 0;
    const timeConst = active ? 0.022 : 0.026;
    this.grindGain.gain.setTargetAtTime(targetGain, now, timeConst);

    if (this.grindSource && this.grindBandLow && this.grindBandHigh && this.grindRingOsc && this.grindRingGain) {
      const spd = Math.max(0.75, Math.min(1.5, speedRatio));
      const rateBase = isTailpress ? 1.04 : isBoardslide ? 0.94 : 0.88;
      const lowBase = isBoardslide ? 1960 : isTailpress ? 2150 : 1620;
      const highBase = isBoardslide ? 4350 : isTailpress ? 4650 : 3750;
      const ringBase = isBoardslide ? 1680 : isTailpress ? 1920 : 1420;

      this.grindSource.playbackRate.setTargetAtTime(rateBase + spd * 0.24, now, 0.05);
      this.grindBandLow.frequency.setTargetAtTime(lowBase * (0.9 + spd * 0.14), now, 0.05);
      this.grindBandHigh.frequency.setTargetAtTime(highBase * (0.9 + spd * 0.14), now, 0.05);
      this.grindRingOsc.frequency.setTargetAtTime(ringBase * (0.92 + spd * 0.12), now, 0.05);
      this.grindRingGain.gain.setTargetAtTime(active ? (isBoardslide ? 0.14 : isTailpress ? 0.12 : 0.1) : 0, now, 0.03);

      // Modulate crisp metallic rail friction screech & high-frequency sparkle
      if (this.grindSparkleFilter && this.grindSparkleGain && this.grindScreechOsc && this.grindScreechFilter && this.grindScreechGain) {
        const flutter = 1.0 + Math.sin(now * 37.0) * 0.035;
        const screechBase = isBoardslide ? 3480 : isTailpress ? 3720 : 3020;
        this.grindSparkleFilter.frequency.setTargetAtTime((5600 + spd * 1150) * flutter, now, 0.04);
        this.grindSparkleGain.gain.setTargetAtTime(
          active ? clamped * (isBoardslide ? 0.42 : isTailpress ? 0.36 : 0.28) : 0,
          now,
          0.025
        );
        this.grindScreechOsc.frequency.setTargetAtTime(screechBase * (0.92 + spd * 0.14) * flutter, now, 0.035);
        this.grindScreechFilter.frequency.setTargetAtTime((screechBase + 320) * (0.92 + spd * 0.14), now, 0.04);
        this.grindScreechGain.gain.setTargetAtTime(
          active ? clamped * (isBoardslide ? 0.16 : isTailpress ? 0.14 : 0.1) : 0,
          now,
          0.025
        );
      }
    }
  }

  /**
   * Short crisp glassy edge-scrape burst when biting hard onto glacier ice or a steep halfpipe wall.
   */
  public playIceScrapeBurst(intensity = 0.85): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastIceScrapeTime < 0.24) return;
    this.lastIceScrapeTime = now;

    const noiseBuf = this.ensurePopNoiseBuffer();
    if (!noiseBuf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(3400, now);
    hp.frequency.exponentialRampToValueAtTime(5600, now + 0.14);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(4200, now);
    bp.frequency.exponentialRampToValueAtTime(6400, now + 0.16);
    bp.Q.value = 6.5;

    const g = this.ctx.createGain();
    const peak = Math.max(0.08, Math.min(0.32, intensity * 0.28));
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

    src.connect(hp);
    hp.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.2);
  }

  private ensureCrowdNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (this.crowdNoiseBuffer) return this.crowdNoiseBuffer;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 2.4);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.05;
      b1 = 0.975 * b1 + white * 0.14;
      b2 = 0.89 * b2 + white * 0.3;
      const t = i / sr;
      // Organic crowd ripple modulation (overlapping voices & clapping bursts)
      const ripple = 0.78 + 0.14 * Math.sin(t * 2 * Math.PI * 6.4) + 0.08 * Math.cos(t * 2 * Math.PI * 11.7);
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.22) * 0.45 * ripple));
    }
    this.crowdNoiseBuffer = buf;
    return buf;
  }

  /**
   * Dynamic alpine stadium crowd cheer / roar SFX (multi-band vocal formants + applause shimmer + whoop)
   * triggered when clearing neon trick gates or stomping massive Halfpipe Jam airs.
   */
  public playCrowdCheer(intensity = 0.85, duration = 1.65): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCrowdCheerTime < 0.32) return;
    this.lastCrowdCheerTime = now;

    const crowdBuf = this.ensureCrowdNoiseBuffer();
    if (!crowdBuf) return;

    const clamped = Math.max(0.25, Math.min(1.25, intensity));
    const dur = Math.max(0.75, Math.min(2.3, duration));

    const src = this.ctx.createBufferSource();
    src.buffer = crowdBuf;
    src.loop = true;

    // 1. Warm crowd roar body formant (~680 Hz)
    const fLow = this.ctx.createBiquadFilter();
    fLow.type = 'bandpass';
    fLow.frequency.setValueAtTime(560, now);
    fLow.frequency.linearRampToValueAtTime(760, now + dur * 0.32);
    fLow.frequency.linearRampToValueAtTime(610, now + dur);
    fLow.Q.value = 1.8;

    // 2. Excited cheering vocal formant (~1480 Hz)
    const fMid = this.ctx.createBiquadFilter();
    fMid.type = 'bandpass';
    fMid.frequency.setValueAtTime(1250, now);
    fMid.frequency.linearRampToValueAtTime(1680, now + dur * 0.28);
    fMid.frequency.linearRampToValueAtTime(1320, now + dur);
    fMid.Q.value = 2.4;

    // 3. Crisp applause & airy stadium hiss (~3400 Hz)
    const fHigh = this.ctx.createBiquadFilter();
    fHigh.type = 'bandpass';
    fHigh.frequency.setValueAtTime(3200, now);
    fHigh.Q.value = 1.5;

    const gLow = this.ctx.createGain();
    gLow.gain.value = 0.58;
    const gMid = this.ctx.createGain();
    gMid.gain.value = 0.52;
    const gHigh = this.ctx.createGain();
    gHigh.gain.value = 0.28;

    const env = this.ctx.createGain();
    const peak = 0.26 * clamped;
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.14);
    env.gain.setValueAtTime(peak * 0.92, now + dur * 0.45);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(fLow);
    src.connect(fMid);
    src.connect(fHigh);
    fLow.connect(gLow);
    fMid.connect(gMid);
    fHigh.connect(gHigh);
    gLow.connect(env);
    gMid.connect(env);
    gHigh.connect(env);
    env.connect(this.masterGain);

    src.start(now, Math.random() * 0.6);
    src.stop(now + dur + 0.05);

    // Subtle celebratory crowd "whoo!" rising whistle harmonic on huge cheers
    if (clamped >= 0.8) {
      const whoop = this.ctx.createOscillator();
      const wg = this.ctx.createGain();
      whoop.type = 'sine';
      const wStart = now + 0.09;
      whoop.frequency.setValueAtTime(640, wStart);
      whoop.frequency.exponentialRampToValueAtTime(1180, wStart + 0.18);
      whoop.frequency.exponentialRampToValueAtTime(860, wStart + 0.42);
      wg.gain.setValueAtTime(0.001, wStart);
      wg.gain.linearRampToValueAtTime(0.055 * clamped, wStart + 0.06);
      wg.gain.exponentialRampToValueAtTime(0.001, wStart + 0.46);
      whoop.connect(wg);
      wg.connect(this.masterGain);
      whoop.start(wStart);
      whoop.stop(wStart + 0.48);
    }
  }

  /**
   * Celebratory alpine broadcast chime when a Halfpipe Jam Judge Score pops up.
   */
  public playJudgeScoreFanfare(judgeScore: number): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const isPerfect = judgeScore >= 9.7;
    const notes = isPerfect
      ? [587.33, 739.99, 880.0, 1174.66, 1760.0]
      : judgeScore >= 8.5
        ? [523.25, 659.25, 783.99, 1046.5]
        : [440.0, 554.37, 659.25];
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.048;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(notes[i], t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(isPerfect ? 0.18 : 0.14, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    }
  }

  public isGrindAudioActive(): boolean {
    return this.grindActive;
  }

  public playRailClink(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const osc3 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc2.type = 'sine';
    osc3.type = 'square';
    osc.frequency.setValueAtTime(1260, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.12);
    osc2.frequency.setValueAtTime(2420, now);
    osc2.frequency.exponentialRampToValueAtTime(1580, now + 0.1);
    osc3.frequency.setValueAtTime(3650, now);
    osc3.frequency.exponentialRampToValueAtTime(2100, now + 0.06);

    const g3 = this.ctx.createGain();
    g3.gain.setValueAtTime(0.08, now);
    g3.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(g);
    osc2.connect(g);
    osc3.connect(g3);
    g3.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc2.start(now);
    osc3.start(now);
    osc.stop(now + 0.15);
    osc2.stop(now + 0.15);
    osc3.stop(now + 0.075);
  }

  public playRailRelease(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(2550, now + 0.075);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /**
   * Crisp neon slalom trick gate chime & turbo boost whoosh.
   */
  public playSlalomGateSfx(isTrick: boolean, streak = 1): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const pitchBoost = Math.pow(2, Math.min(7, Math.max(0, streak - 1)) / 12);
    const notes = isTrick ? [587.33, 880, 1174.66, 1567.98] : [523.25, 783.99];
    const spacing = isTrick ? 0.045 : 0.055;

    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * spacing;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = isTrick ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(notes[i] * pitchBoost, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(isTrick ? 0.22 : 0.15, t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + (isTrick ? 0.28 : 0.19));
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + (isTrick ? 0.3 : 0.21));
    }

    if (isTrick) {
      const boostOsc = this.ctx.createOscillator();
      const boostFilter = this.ctx.createBiquadFilter();
      const boostGain = this.ctx.createGain();
      boostOsc.type = 'sawtooth';
      boostOsc.frequency.setValueAtTime(220, now);
      boostOsc.frequency.exponentialRampToValueAtTime(760, now + 0.24);
      boostFilter.type = 'bandpass';
      boostFilter.frequency.setValueAtTime(640, now);
      boostFilter.frequency.exponentialRampToValueAtTime(2400, now + 0.24);
      boostFilter.Q.value = 1.6;
      boostGain.gain.setValueAtTime(0.001, now);
      boostGain.gain.linearRampToValueAtTime(0.18, now + 0.03);
      boostGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      boostOsc.connect(boostFilter);
      boostFilter.connect(boostGain);
      boostGain.connect(this.masterGain);
      boostOsc.start(now);
      boostOsc.stop(now + 0.34);
    }
  }

  /**
   * Shimmering holographic fanfare when overtaking your personal best ghost.
   */
  public playGhostRecordSfx(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.06;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.2, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.36);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    }
  }

  public playSlowMoSwell(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.42);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.42);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.09);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  /**
   * Procedural dynamic wind whoosh synthesizer:
   * Continuous seamless pink/white noise routed through parallel bandpass (crisp alpine breeze /
   * high-altitude whistle) and lowpass (rushing big-air roar) filters that scale smoothly with
   * rider speed, airborne height, and slow-mo apexes.
   */
  private startWindLoop(): void {
    if (!this.ctx || !this.masterGain || this.windSource) return;
    const sampleRate = this.ctx.sampleRate;
    const dur = 2.5;
    const len = Math.floor(sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);

    // Paul Kellet pink-noise approximation for natural airy wind texture
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;

      // Subtle natural alpine gust swell baked smoothly into the loop period
      const phase = (i / len) * Math.PI * 2;
      const gust = 0.86 + 0.14 * Math.sin(phase * 2.0) * Math.cos(phase);
      data[i] = Math.max(-1, Math.min(1, (pink * 0.78 + white * 0.14) * gust));
    }

    // Crossfade loop seam (last 2000 samples) for completely seamless looping
    const fade = Math.min(2000, Math.floor(len * 0.05));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[len - fade + i] = data[len - fade + i] * (1 - t) + data[i] * t;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const bandFilter = this.ctx.createBiquadFilter();
    bandFilter.type = 'bandpass';
    bandFilter.frequency.value = 340;
    bandFilter.Q.value = 1.6;

    const bandGain = this.ctx.createGain();
    bandGain.gain.value = 0.7;

    const roarFilter = this.ctx.createBiquadFilter();
    roarFilter.type = 'lowpass';
    roarFilter.frequency.value = 240;
    roarFilter.Q.value = 1.15;

    const roarGain = this.ctx.createGain();
    roarGain.gain.value = 0.35;

    // High-speed wind rush / alpine slipstream whistle layer (pitches up on steep descents & big air)
    const highRushFilter = this.ctx.createBiquadFilter();
    highRushFilter.type = 'bandpass';
    highRushFilter.frequency.value = 920;
    highRushFilter.Q.value = 2.6;

    const highRushGain = this.ctx.createGain();
    highRushGain.gain.value = 0.0;

    const masterWindGain = this.ctx.createGain();
    masterWindGain.gain.value = 0.0;

    src.connect(bandFilter);
    bandFilter.connect(bandGain);
    bandGain.connect(masterWindGain);

    src.connect(roarFilter);
    roarFilter.connect(roarGain);
    roarGain.connect(masterWindGain);

    src.connect(highRushFilter);
    highRushFilter.connect(highRushGain);
    highRushGain.connect(masterWindGain);

    masterWindGain.connect(this.masterGain);
    src.start(0);

    this.windSource = src;
    this.windBandFilter = bandFilter;
    this.windRoarFilter = roarFilter;
    this.windHighRushFilter = highRushFilter;
    this.windBandGain = bandGain;
    this.windRoarGain = roarGain;
    this.windHighRushGain = highRushGain;
    this.windMasterGain = masterWindGain;
  }

  /**
   * Procedural deep rolling avalanche rumble synthesizer:
   * Brown noise through resonant lowpass + sub-bass tremor oscillator.
   */
  private startAvalancheLoop(): void {
    if (!this.ctx || !this.masterGain || this.avalancheSource) return;
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * 2.0);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.035 * white) / 1.035;
      const phase = (i / len) * Math.PI * 2;
      const tumble = 0.8 + 0.2 * Math.sin(phase * 5.0);
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.8 * tumble));
    }

    const fade = Math.min(2000, Math.floor(len * 0.05));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[len - fade + i] = data[len - fade + i] * (1 - t) + data[i] * t;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 95;
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    const subOsc = this.ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.value = 42;
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    subOsc.connect(subGain);
    subGain.connect(this.masterGain);

    src.start(0);
    subOsc.start(0);

    this.avalancheSource = src;
    this.avalancheFilter = filter;
    this.avalancheGain = gain;
    this.avalancheSubOsc = subOsc;
    this.avalancheSubGain = subGain;
  }

  /**
   * Dynamically scales wind whoosh & high-speed wind rush volume and filter pitch with
   * rider speed, steepness of descent, airborne height (big air), and slow-mo intensity.
   */
  public setWindState(
    speedRatio: number,
    airHeight: number,
    slowMoIntensity: number,
    active = true,
    descentSteepness = 0.25,
    airborne = false
  ): void {
    const clampedSpeed = Math.max(0, Math.min(1.85, speedRatio));
    const heightNorm = Math.max(0, Math.min(1, airHeight / 9.5));
    const slowMo = Math.max(0, Math.min(1, slowMoIntensity));
    const steepNorm = Math.max(0, Math.min(1, descentSteepness));
    const rushDrive = Math.min(
      1,
      Math.max(0, (clampedSpeed - 0.72) * 0.85) * 0.45 +
        steepNorm * 0.42 +
        (airborne ? 0.24 + heightNorm * 0.65 : heightNorm * 0.5)
    );

    const combined = active
      ? Math.min(1, clampedSpeed * 0.34 + heightNorm * 0.48 + steepNorm * 0.24 + slowMo * 0.2)
      : 0;
    this.windIntensity = combined;

    if (
      !this.ctx ||
      !this.windMasterGain ||
      !this.windBandFilter ||
      !this.windRoarFilter ||
      !this.windBandGain ||
      !this.windRoarGain ||
      !this.windSource
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const isSurging = active && (airborne || steepNorm > 0.45 || clampedSpeed > 1.15);
    // Smooth swell on ascent/steep drops, gentle fade when landing or slowing down
    const gainTau = isSurging ? 0.075 : 0.16;
    const freqTau = isSurging ? 0.07 : 0.15;

    const targetMaster = !active || this.isEffectivelyMuted() ? 0 : 0.04 + combined * 0.38;
    this.windMasterGain.gain.setTargetAtTime(targetMaster, now, gainTau);

    // Bandpass frequency pitches up noticeably during steep descents and big air jumps
    const baseFreq = 260 + clampedSpeed * 460 + steepNorm * 380 + heightNorm * 720 + (airborne ? 140 : 0);
    const slowMoSweep = baseFreq * (1 - slowMo * 0.34);
    this.windBandFilter.frequency.setTargetAtTime(Math.max(190, Math.min(2200, slowMoSweep)), now, freqTau);
    this.windBandFilter.Q.setTargetAtTime(1.5 + heightNorm * 1.5 + steepNorm * 0.65 + slowMo * 1.7, now, 0.1);

    // High-speed wind rush whistle layer pitches up sharply on steep descents & big air, fades smoothly on landing/slowdown
    if (this.windHighRushFilter && this.windHighRushGain) {
      const rushFreq = (760 + clampedSpeed * 620 + steepNorm * 680 + heightNorm * 980) * (1 - slowMo * 0.26);
      const rushLevel = !active || this.isEffectivelyMuted() ? 0 : Math.pow(rushDrive, 1.35) * 0.72;
      this.windHighRushFilter.frequency.setTargetAtTime(Math.max(580, Math.min(3400, rushFreq)), now, freqTau);
      this.windHighRushFilter.Q.setTargetAtTime(2.2 + heightNorm * 1.8 + steepNorm * 0.9, now, 0.1);
      this.windHighRushGain.gain.setTargetAtTime(rushLevel, now, isSurging ? 0.065 : 0.19);
    }

    // High-altitude roaring air bed swells during big air & steep drops
    const roarFreq = 190 + clampedSpeed * 200 + steepNorm * 140 + heightNorm * 360 - slowMo * 85;
    this.windRoarFilter.frequency.setTargetAtTime(Math.max(120, Math.min(820, roarFreq)), now, 0.09);
    this.windBandGain.gain.setTargetAtTime(0.55 + heightNorm * 0.45 + steepNorm * 0.18, now, gainTau);
    this.windRoarGain.gain.setTargetAtTime(0.25 + heightNorm * 0.62 + steepNorm * 0.22 + slowMo * 0.26, now, gainTau);

    const targetRate = Math.max(
      0.58,
      Math.min(1.75, (0.85 + clampedSpeed * 0.28 + steepNorm * 0.22 + heightNorm * 0.34) * (1 - slowMo * 0.26))
    );
    this.windSource.playbackRate.setTargetAtTime(targetRate, now, freqTau);
  }

  public getWindIntensity(): number {
    return this.windIntensity;
  }

  public setAvalancheProximity(danger: number): void {
    if (!this.ctx || !this.avalancheGain || !this.avalancheFilter || !this.avalancheSubGain || !this.avalancheSubOsc) return;
    const now = this.ctx.currentTime;
    const d = this.isEffectivelyMuted() ? 0 : Math.max(0, Math.min(1, danger));
    const rumbleVol = d > 0.02 ? Math.pow(d, 1.35) * 0.46 : 0;
    this.avalancheGain.gain.setTargetAtTime(rumbleVol, now, 0.1);
    this.avalancheFilter.frequency.setTargetAtTime(75 + d * 195, now, 0.12);
    this.avalancheSubGain.gain.setTargetAtTime(d > 0.15 ? Math.pow(d, 1.8) * 0.16 : 0, now, 0.1);
    this.avalancheSubOsc.frequency.setTargetAtTime(36 + d * 20, now, 0.12);
  }

  public playObstacleHit(kind: 'log' | 'mound' | 'stump'): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (kind === 'log' || kind === 'stump') {
      // Woody timber crunch + hollow knock (snappier higher bark crack for hidden tree stumps)
      const isStump = kind === 'stump';
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc2.type = 'sawtooth';
      osc.frequency.setValueAtTime(isStump ? 275 : 220, now);
      osc.frequency.exponentialRampToValueAtTime(isStump ? 92 : 78, now + 0.15);
      osc2.frequency.setValueAtTime(isStump ? 620 : 480, now);
      osc2.frequency.exponentialRampToValueAtTime(isStump ? 185 : 140, now + 0.085);
      g.gain.setValueAtTime(isStump ? 0.28 : 0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(g);
      osc2.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc2.start(now);
      osc.stop(now + 0.18);
      osc2.stop(now + 0.095);
    } else {
      // Heavy muffled snow mound impact thud
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(135, now);
      osc.frequency.exponentialRampToValueAtTime(46, now + 0.22);
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      g.gain.setValueAtTime(0.38, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  }

  public playWindLipLaunch(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const noiseBuf = this.ensurePopNoiseBuffer();
    if (noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(620, now);
      bp.frequency.exponentialRampToValueAtTime(2400, now + 0.14);
      bp.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.24, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.16);
    }
  }

  private ensurePopNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (this.popNoiseBuffer) return this.popNoiseBuffer;
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * 0.14);
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    this.popNoiseBuffer = buf;
    return buf;
  }

  /**
   * Procedural punchy synth chime + airy whoosh-pop whenever a trick name popup appears.
   * Escalates musically in pitch with comboCount and streak multiplier.
   */
  public playTrickPopupSfx(tier: TrickPopupTier, comboCount: number, multiplier: number): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTrickPopupSfxTime < 0.042) return;
    this.lastTrickPopupSfxTime = now;

    // Musical pitch ladder that rises with both in-air combo chain and streak multiplier
    const stepIdx = Math.max(
      0,
      Math.min(
        COMBO_SCALE_SEMITONES.length - 1,
        Math.max(0, comboCount - 1) + Math.floor(Math.max(0, multiplier - 1) * 0.65)
      )
    );
    const semitones = COMBO_SCALE_SEMITONES[stepIdx];
    const isHighTier = tier === 'epic' || tier === 'combo' || tier === 'flip';
    const basePitch = (isHighTier ? 587.33 : tier === 'spin' ? 523.25 : tier === 'rail' ? 659.25 : 493.88) * Math.pow(2, semitones / 12);

    // 1. Crisp upward air whoosh-pop transient
    const noiseBuf = this.ensurePopNoiseBuffer();
    if (noiseBuf) {
      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.6;
      bp.frequency.setValueAtTime(isHighTier ? 1100 : 880, now);
      bp.frequency.exponentialRampToValueAtTime(isHighTier ? 3600 : 2650, now + 0.085);

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(isHighTier ? 0.16 : 0.11, now + 0.014);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.095);

      noiseSrc.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      noiseSrc.start(now);
      noiseSrc.stop(now + 0.11);
    }

    // 2. Punchy synth pop + harmonic chime tailored to trick tier
    const notes =
      tier === 'combo'
        ? [1.0, 1.25, 1.5, 1.875, 2.0] // Shimmering signature pro combo fanfare
        : tier === 'flip'
          ? [1.0, 1.334, 1.668, 2.0] // Inverted soaring chord
          : tier === 'epic'
            ? [1.0, 1.25, 1.5, 2.0] // Bright major 7/octave power arpeggio
            : tier === 'grab'
              ? [1.0, 1.5]          // Snappy fifth pop-chime
              : tier === 'spin'
                ? [1.0, 1.334, 1.5] // Energetic rising chirp
                : tier === 'rail'
                  ? [1.0, 1.498]    // Crisp metallic bell fifth
                  : [1.0, 1.25];    // Airy uplifting third

    const noteSpacing = isHighTier ? 0.036 : 0.032;
    const oscType: OscillatorType = tier === 'rail' ? 'triangle' : isHighTier ? 'triangle' : 'sine';

    for (let i = 0; i < notes.length; i++) {
      const start = now + i * noteSpacing;
      const freq = Math.min(3200, basePitch * notes[i]);
      const dur = isHighTier ? 0.24 : 0.16;

      const osc = this.ctx.createOscillator();
      osc.type = oscType;
      // Subtle pitch snap on attack for tactile arcade "pop"
      osc.frequency.setValueAtTime(freq * 0.86, start);
      osc.frequency.exponentialRampToValueAtTime(freq, start + 0.022);

      const g = this.ctx.createGain();
      const peak = (isHighTier ? 0.2 : 0.16) * (1 - i * 0.11);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(peak, start + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + dur + 0.015);
    }
  }

  /**
   * Procedural rising synth chime that triggers when combo multipliers appear or increment
   * during big air, pitching higher as the combo multiplier climbs.
   */
  public playComboMultiplierSfx(multiplier: number, comboCount: number, delaySec = 0): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + Math.max(0, delaySec);
    if (now - this.lastComboMultSfxTime < 0.055) return;
    this.lastComboMultSfxTime = now;

    const climb = Math.max(0, Math.min(12, (multiplier - 1) + Math.max(0, comboCount - 1)));
    const scaleIdx = Math.min(COMBO_SCALE_SEMITONES.length - 1, climb);
    const rootFreq = 523.25 * Math.pow(2, COMBO_SCALE_SEMITONES[scaleIdx] / 12);

    // Bright resonant filter sweep for an arcade multiplier sparkle
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5400, rootFreq * 3.8), now);
    filter.frequency.exponentialRampToValueAtTime(Math.min(2600, rootFreq * 1.9), now + 0.26);
    filter.Q.value = 1.8;
    filter.connect(this.masterGain);

    const ratios = climb >= 4 ? [1.0, 1.5, 2.0] : [1.0, 1.5];
    for (let i = 0; i < ratios.length; i++) {
      const t0 = now + i * 0.042;
      const freq = Math.min(3520, rootFreq * ratios[i]);

      const osc = this.ctx.createOscillator();
      osc.type = i === ratios.length - 1 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * 0.94, t0);
      osc.frequency.exponentialRampToValueAtTime(freq, t0 + 0.02);

      const gain = this.ctx.createGain();
      const peak = 0.15 - i * 0.025;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(peak, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    }
  }

  public playFlareIgnite(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // Warm fizzing ignition hiss
    if (this.popNoiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.popNoiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(3400, now + 0.16);
      bp.Q.value = 1.6;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.24, now + 0.02);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.28);
    }

    // Bright ascending warm fifth chime
    const freqs = [587.33, 880.0];
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.14, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    }
  }

  public playNeonGateLaunch(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [523.25, 659.25, 1046.5];
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.04;
      const osc = this.ctx.createOscillator();
      osc.type = i === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freqs[i] * 0.96, t0);
      osc.frequency.exponentialRampToValueAtTime(freqs[i], t0 + 0.025);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.13 - i * 0.018, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.26);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.28);
    }
  }

  public playChallengeLockIn(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [659.25, 987.77]; // E5 -> B5 crisp neon lock-in fifth
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.048;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    }
  }

  public playChallengeComplete(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Celebratory neon synthwave fanfare arpeggio with stereo echo tail
    const freqs = [587.33, 739.99, 880.0, 1174.66, 1479.98]; // D major 9 sparkle
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.045;
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc2.type = 'sawtooth';
      osc.frequency.setValueAtTime(freqs[i], t0);
      osc2.frequency.setValueAtTime(freqs[i], t0);
      osc2.detune.setValueAtTime(7, t0);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3400, t0);
      lp.frequency.exponentialRampToValueAtTime(1200, t0 + 0.42);

      const g = this.ctx.createGain();
      const peak = 0.2 - i * 0.018;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.46);

      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);

      osc.start(t0);
      osc2.start(t0);
      osc.stop(t0 + 0.48);
      osc2.stop(t0 + 0.48);
    }
  }

  public playChallengeFailed(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = [311.13, 233.08]; // Eb4 -> Bb3 subtle muted miss
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.18);
    }
  }

  public setSlowMoFactor(intensity: number): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    if (this.synthwave) {
      this.synthwave.setSlowMo(clamped);
    }
    const targetRate = 1.0 - clamped * 0.14;
    for (const el of this.radioTracks.values()) {
      if (Math.abs(el.playbackRate - targetRate) > 0.005) {
        try {
          el.playbackRate = targetRate;
        } catch {
          // Ignore if browser restricts playbackRate
        }
      }
    }
  }

  public playSfx(key: SfxKey, volume = 0.7, rate = 1.0): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const buf = this.sfxBuffers.get(key);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.masterGain);
    src.start(0);
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyMuteAndPowerState();
    return this.isEffectivelyMuted();
  }

  public playCameraShutter(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // Crisp two-stage mechanical SLR shutter click (curtain open + close)
    const clicks = [0, 0.055];
    for (let i = 0; i < clicks.length; i++) {
      const t0 = now + clicks[i];
      const len = Math.floor(this.ctx.sampleRate * 0.032);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let s = 0; s < len; s++) {
        const env = Math.exp(-s / (len * 0.22));
        data[s] = (Math.random() * 2 - 1) * env;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = i === 0 ? 3400 : 2600;
      bp.Q.value = 1.8;
      const g = this.ctx.createGain();
      g.gain.value = i === 0 ? 0.55 : 0.42;
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(t0);
    }
  }

  public playGarageUnlock(): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.065;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], t0);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    }
  }

  /**
   * Procedural Web Audio snowboard slap SFX:
   * - 'stomp': crisp fiberglass deck slap + packed-snow snap scaled by landing heaviness
   * - 'bail': heavy low-end snow impact thud + crunchy board-edge clatter
   */
  public playBoardSlap(kind: 'stomp' | 'bail', intensity = 1.0): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const amp = Math.max(0.45, Math.min(1.5, intensity));

    if (kind === 'stomp') {
      // 1. Crisp fiberglass deck-on-snow transient slap (sharp bandpass burst)
      const len = Math.floor(this.ctx.sampleRate * 0.095);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.exp(-t * 14.0);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.075);
      bp.Q.value = 1.4;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.48 * amp, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.092);

      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterGain);
      src.start(now);

      // 2. Flexing snowboard core punch (320 Hz -> 95 Hz rapid pitch-drop thump)
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(320 * (0.92 + amp * 0.12), now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.068);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.32 * amp, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.078);
      osc.connect(og);
      og.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.085);

      // 3. Crisp packed-snow spray hiss tail
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2600;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.18 * amp, now + 0.01);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      const src2 = this.ctx.createBufferSource();
      src2.buffer = buf;
      src2.connect(hp);
      hp.connect(sg);
      sg.connect(this.masterGain);
      src2.start(now + 0.008);
    } else {
      // Heavy bail: deep body/snow thud + crunchy board-edge clatter
      const subOsc = this.ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(125, now);
      subOsc.frequency.exponentialRampToValueAtTime(36, now + 0.24);
      const subG = this.ctx.createGain();
      subG.gain.setValueAtTime(0.5 * amp, now);
      subG.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      subOsc.connect(subG);
      subG.connect(this.masterGain);
      subOsc.start(now);
      subOsc.stop(now + 0.28);

      // Crunchy packed-snow skid & fiberglass clatter
      const len = Math.floor(this.ctx.sampleRate * 0.26);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.exp(-t * 5.2);
        const w = Math.random() * 2 - 1;
        prev = prev * 0.65 + w * 0.35;
        const clatter = 0.72 + 0.28 * Math.sin(t * Math.PI * 18);
        data[i] = prev * env * clatter;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1150, now);
      lp.frequency.exponentialRampToValueAtTime(340, now + 0.24);
      lp.Q.value = 1.9;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.46 * amp, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
    }
  }

  /**
   * Plays an energetic rider voice callout ("Yeehaw!", "Massive!", "Stomped it!", "Whoa!", "Oof!", "Wipeout!")
   * with smart cooldowns and non-overlapping playback. Respects mute/volume settings.
   */
  public playRiderVoice(category: 'big_air' | 'stomp' | 'bail'): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const minGap = category === 'bail' ? 1.05 : 2.1;

    // Allow a bail reaction to interrupt a hype line, otherwise enforce cooldown
    if (now - this.lastVoiceTime < minGap) {
      if (!(category === 'bail' && this.lastVoiceCategory !== 'bail' && now - this.lastVoiceTime > 0.35)) {
        return;
      }
    }

    const pool: VoiceKey[] =
      category === 'big_air'
        ? ['yeehaw', 'massive', 'whoa']
        : category === 'stomp'
          ? ['stomped', 'yeehaw', 'massive']
          : ['oof', 'wipeout'];

    const key = pool[this.voiceCycleIdx % pool.length];
    this.voiceCycleIdx++;
    this.lastVoiceTime = now;
    this.lastVoiceCategory = category;

    // Stop any currently playing voice line so callouts never overlap awkwardly
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
      } catch {
        // Already ended
      }
      this.activeVoiceSource = null;
    }

    const buf = this.voiceBuffers.get(key);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.97 + Math.random() * 0.07;
      const g = this.ctx.createGain();
      g.gain.value = category === 'bail' ? 0.78 : 0.72;
      src.connect(g);
      g.connect(this.masterGain);
      src.onended = () => {
        if (this.activeVoiceSource === src) {
          this.activeVoiceSource = null;
        }
      };
      this.activeVoiceSource = src;
      src.start(now);
      return;
    }

    // Crisp vocal-formant synth fallback if mp3 buffers are still loading
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const f0 = category === 'bail' ? 165 : 230;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(category === 'bail' ? 105 : 340, now + 0.16);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(category === 'bail' ? 620 : 1280, now);
    formant.Q.value = 4.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(formant);
    formant.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playPodiumFanfare(placement: 1 | 2 | 3): void {
    if (this.isEffectivelyMuted() || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes =
      placement === 1
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5] // Bright C major 9 champion fanfare
        : placement === 2
          ? [440.0, 554.37, 659.25, 880.0]
          : [392.0, 493.88, 587.33, 783.99];

    for (let i = 0; i < notes.length; i++) {
      const t0 = now + i * 0.075;
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc2.type = 'sawtooth';
      osc.frequency.setValueAtTime(notes[i], t0);
      osc2.frequency.setValueAtTime(notes[i], t0);
      osc2.detune.setValueAtTime(6, t0);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2800, t0);
      lp.frequency.exponentialRampToValueAtTime(1100, t0 + 0.55);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.62);

      osc.connect(lp);
      osc2.connect(lp);
      lp.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc2.start(t0);
      osc.stop(t0 + 0.65);
      osc2.stop(t0 + 0.65);
    }
  }

  public isMuted(): boolean {
    return this.isEffectivelyMuted();
  }
}
