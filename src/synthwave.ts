/**
 * Atmospheric procedural Web Audio Synthwave soundtrack for Starry Night runs.
 * Features a rolling analog bassline, lush LFO-swept detuned chord pads,
 * shimmering arpeggiated synth lead, subtle retro pulse percussion, and
 * a true stereo cross-feedback echo delay bus.
 */

const BPM = 104;
const STEP_SEC = 60 / BPM / 4; // 16th-note duration (~0.14423s)
const LOOKAHEAD_MS = 45;
const SCHEDULE_AHEAD_SEC = 0.16;

interface ChordBar {
  bassRoot: number;
  padNotes: number[];
  arpNotes: number[];
}

// Classic nostalgic D-minor synthwave 4-bar progression: Dm9 -> Bbmaj7 -> Fmaj7 -> Csus4/Am7
const PROGRESSION: ChordBar[] = [
  {
    bassRoot: 73.42, // D2
    padNotes: [293.66, 349.23, 440.0, 523.25, 659.25], // D4, F4, A4, C5, E5
    arpNotes: [293.66, 440.0, 523.25, 659.25, 587.33, 523.25, 440.0, 349.23],
  },
  {
    bassRoot: 58.27, // Bb1
    padNotes: [233.08, 349.23, 440.0, 523.25, 587.33], // Bb3, F4, A4, C5, D5
    arpNotes: [233.08, 349.23, 440.0, 587.33, 523.25, 440.0, 349.23, 293.66],
  },
  {
    bassRoot: 87.31, // F2
    padNotes: [261.63, 349.23, 440.0, 523.25, 659.25], // C4, F4, A4, C5, E5
    arpNotes: [349.23, 440.0, 523.25, 659.25, 698.46, 659.25, 523.25, 440.0],
  },
  {
    bassRoot: 65.41, // C2
    padNotes: [261.63, 329.63, 392.0, 493.88, 587.33], // C4, E4, G4, B4, D5
    arpNotes: [261.63, 392.0, 523.25, 587.33, 659.25, 587.33, 523.25, 392.0],
  },
];

// Melodic lead motif played on alternating bars (step index within 64-step cycle -> Hz)
const LEAD_MOTIF: Record<number, { freq: number; durSteps: number }> = {
  0: { freq: 587.33, durSteps: 3 },  // D5
  4: { freq: 659.25, durSteps: 2 },  // E5
  6: { freq: 698.46, durSteps: 4 },  // F5
  12: { freq: 523.25, durSteps: 4 }, // C5
  16: { freq: 587.33, durSteps: 6 }, // D5
  24: { freq: 440.0, durSteps: 4 },  // A4
  32: { freq: 659.25, durSteps: 3 }, // E5
  36: { freq: 698.46, durSteps: 3 }, // F5
  40: { freq: 880.0, durSteps: 4 },  // A5
  46: { freq: 659.25, durSteps: 2 }, // E5
  48: { freq: 587.33, durSteps: 4 }, // D5
  54: { freq: 523.25, durSteps: 4 }, // C5
  60: { freq: 440.0, durSteps: 4 },  // A4
};

export class StarryNightSynthwave {
  private ctx: AudioContext;
  private masterGain: GainNode;
  private masterFilter: BiquadFilterNode;
  private dryBus: GainNode;
  private echoInput: GainNode;
  private echoReturn: GainNode;
  private padFilter: BiquadFilterNode;
  private padLfo: OscillatorNode;
  private padLfoGain: GainNode;
  private snareNoiseBuffer: AudioBuffer;

  private active = false;
  private timerId: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;

    // Master output bus with slow-mo filter sweep capability
    this.masterFilter = ctx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = 14000;
    this.masterFilter.Q.value = 0.7;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0.0001;

    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 0.92;
    this.dryBus.connect(this.masterFilter);

    this.masterFilter.connect(this.masterGain);
    this.masterGain.connect(destination);

    // Stereo cross-feedback ping-pong echo delay bus
    this.echoInput = ctx.createGain();
    this.echoInput.gain.value = 1.0;

    const echoHighpass = ctx.createBiquadFilter();
    echoHighpass.type = 'highpass';
    echoHighpass.frequency.value = 240;

    const delayL = ctx.createDelay(1.5);
    delayL.delayTime.value = STEP_SEC * 3; // Dotted 8th (~0.433s)

    const delayR = ctx.createDelay(1.5);
    delayR.delayTime.value = STEP_SEC * 4; // Quarter note (~0.577s)

    const dampL = ctx.createBiquadFilter();
    dampL.type = 'lowpass';
    dampL.frequency.value = 2350;

    const dampR = ctx.createBiquadFilter();
    dampR.type = 'lowpass';
    dampR.frequency.value = 1950;

    const fbLtoR = ctx.createGain();
    fbLtoR.gain.value = 0.42;

    const fbRtoL = ctx.createGain();
    fbRtoL.gain.value = 0.36;

    const merger = ctx.createChannelMerger(2);

    this.echoReturn = ctx.createGain();
    this.echoReturn.gain.value = 0.52;

    this.echoInput.connect(echoHighpass);
    echoHighpass.connect(delayL);
    echoHighpass.connect(delayR);

    delayL.connect(dampL);
    delayR.connect(dampR);

    // Cross-feed left <-> right for lush atmospheric stereo echo tails
    dampL.connect(fbLtoR);
    fbLtoR.connect(delayR);

    dampR.connect(fbRtoL);
    fbRtoL.connect(delayL);

    dampL.connect(merger, 0, 0);
    dampR.connect(merger, 0, 1);
    merger.connect(this.echoReturn);
    this.echoReturn.connect(this.masterFilter);

    // Shared lush pad filter modulated gently by a slow analog LFO
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = 980;
    this.padFilter.Q.value = 1.1;
    this.padFilter.connect(this.dryBus);

    const padEchoSend = ctx.createGain();
    padEchoSend.gain.value = 0.28;
    this.padFilter.connect(padEchoSend);
    padEchoSend.connect(this.echoInput);

    this.padLfo = ctx.createOscillator();
    this.padLfo.type = 'sine';
    this.padLfo.frequency.value = 0.16;
    this.padLfoGain = ctx.createGain();
    this.padLfoGain.gain.value = 340;
    this.padLfo.connect(this.padLfoGain);
    this.padLfoGain.connect(this.padFilter.frequency);
    this.padLfo.start();

    // Short filtered noise buffer for gated retro snare pulse
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * 0.22);
    this.snareNoiseBuffer = ctx.createBuffer(1, len, sr);
    const data = this.snareNoiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, 1.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }
  }

  public start(): void {
    if (this.active) return;
    this.active = true;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.linearRampToValueAtTime(0.32, now + 0.65);

    this.currentStep = 0;
    this.nextStepTime = now + 0.06;
    this.schedulerTick();
    this.timerId = window.setInterval(() => this.schedulerTick(), LOOKAHEAD_MS);
  }

  public stop(): void {
    if (!this.active) return;
    this.active = false;
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
    this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
  }

  public setSlowMo(intensity: number): void {
    const clamped = Math.max(0, Math.min(1, intensity));
    const cutoff = 14000 - clamped * 12400;
    this.masterFilter.frequency.setTargetAtTime(Math.max(1200, cutoff), this.ctx.currentTime, 0.08);
  }

  public isActive(): boolean {
    return this.active;
  }

  public dispose(): void {
    this.stop();
    try {
      this.padLfo.stop();
    } catch {
      // Ignore if already stopped
    }
  }

  private schedulerTick(): void {
    if (!this.active) return;
    const now = this.ctx.currentTime;
    // Catch up cleanly if tab was backgrounded
    if (this.nextStepTime < now - 0.35) {
      this.nextStepTime = now + 0.04;
    }
    while (this.nextStepTime < now + SCHEDULE_AHEAD_SEC) {
      this.scheduleStep(this.currentStep, this.nextStepTime);
      this.nextStepTime += STEP_SEC;
      this.currentStep = (this.currentStep + 1) % 64;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const barIdx = Math.floor(step / 16) % PROGRESSION.length;
    const stepInBar = step % 16;
    const chord = PROGRESSION[barIdx];

    // 1. Lush detuned pad chord at the start of each bar
    if (stepInBar === 0) {
      this.triggerPadChord(chord.padNotes, time, STEP_SEC * 16.5);
    }

    // 2. Driving 8th-note retro octave bassline
    if (stepInBar % 2 === 0) {
      const octaveBoost = stepInBar % 4 === 2 ? 2.0 : 1.0;
      const accent = stepInBar % 4 === 0 ? 1.0 : 0.78;
      this.triggerBassNote(chord.bassRoot * octaveBoost, time, STEP_SEC * 1.75, accent);
    }

    // 3. Shimmering 16th-note arpeggiated synth lead routed into stereo echo
    const arpFreq = chord.arpNotes[stepInBar % chord.arpNotes.length];
    const arpAccent = stepInBar % 4 === 0 ? 0.92 : stepInBar % 2 === 0 ? 0.68 : 0.48;
    this.triggerArpNote(arpFreq, time, STEP_SEC * 1.1, arpAccent);

    // 4. Expressive atmospheric synth lead melody with heavy echo tail
    const lead = LEAD_MOTIF[step];
    if (lead) {
      this.triggerLeadNote(lead.freq, time, STEP_SEC * lead.durSteps);
    }

    // 5. Subtle retro synthwave drum pulse (kick on 0, 4, 8, 12; gated snare on 4, 12)
    if (stepInBar % 4 === 0) {
      this.triggerKick(time);
    }
    if (stepInBar === 4 || stepInBar === 12) {
      this.triggerSnare(time);
    }
  }

  private triggerBassNote(freq: number, time: number, dur: number, accent: number): void {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 0.5, time); // Sub weight

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(760 * accent + 180, time);
    filter.frequency.exponentialRampToValueAtTime(165, time + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.24 * accent, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(this.dryBus);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  private triggerPadChord(notes: number[], time: number, dur: number): void {
    const chordGain = this.ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, time);
    chordGain.gain.linearRampToValueAtTime(0.055, time + 0.45);
    chordGain.gain.setValueAtTime(0.052, time + dur - 0.55);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    chordGain.connect(this.padFilter);

    for (let i = 0; i < notes.length; i++) {
      const f = notes[i];
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      oscA.type = 'sawtooth';
      oscB.type = 'triangle';
      oscA.frequency.setValueAtTime(f, time);
      oscB.frequency.setValueAtTime(f, time);
      oscA.detune.setValueAtTime(-7 + i * 1.5, time);
      oscB.detune.setValueAtTime(7 - i * 1.2, time);

      oscA.connect(chordGain);
      oscB.connect(chordGain);
      oscA.start(time);
      oscB.start(time);
      oscA.stop(time + dur + 0.03);
      oscB.stop(time + dur + 0.03);
    }
  }

  private triggerArpNote(freq: number, time: number, dur: number, accent: number): void {
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(2800 * accent + 600, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + dur);

    const dryG = this.ctx.createGain();
    dryG.gain.setValueAtTime(0.0001, time);
    dryG.gain.linearRampToValueAtTime(0.085 * accent, time + 0.008);
    dryG.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const echoSend = this.ctx.createGain();
    echoSend.gain.value = 0.72;

    osc.connect(filter);
    filter.connect(dryG);
    dryG.connect(this.dryBus);
    dryG.connect(echoSend);
    echoSend.connect(this.echoInput);

    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerLeadNote(freq: number, time: number, dur: number): void {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-6, time);
    osc2.detune.setValueAtTime(6, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(2200, time);
    filter.frequency.exponentialRampToValueAtTime(1050, time + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.095, time + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const echoSend = this.ctx.createGain();
    echoSend.gain.value = 0.85;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(g);
    g.connect(this.dryBus);
    g.connect(echoSend);
    echoSend.connect(this.echoInput);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.03);
    osc2.stop(time + dur + 0.03);
  }

  private triggerKick(time: number): void {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.11);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.26, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);

    osc.connect(g);
    g.connect(this.dryBus);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  private triggerSnare(time: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.snareNoiseBuffer;

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1650;
    bp.Q.value = 0.85;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(0.11, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);

    const echoSend = this.ctx.createGain();
    echoSend.gain.value = 0.32;

    src.connect(bp);
    bp.connect(g);
    g.connect(this.dryBus);
    g.connect(echoSend);
    echoSend.connect(this.echoInput);

    src.start(time);
    src.stop(time + 0.21);
  }
}
