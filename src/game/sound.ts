class StadiumSound {
  private ctx: AudioContext | null = null;
  private crowdGain: GainNode | null = null;
  public muted = false;

  private ensure(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.startCrowdLoop();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.ensure();
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(m ? 0 : 0.045, this.ctx.currentTime, 0.15);
    }
  }

  private startCrowdLoop() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 3;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.03 * white) / 1.03;
      data[i] = last * 2.5;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 540;
    filter.Q.value = 0.7;

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.045;
    this.crowdGain = gain;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  public setExcitement(level: number) {
    if (!this.ctx || !this.crowdGain || this.muted) return;
    const v = 0.038 + Math.min(1, Math.max(0, level)) * 0.065;
    this.crowdGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.25);
  }

  public kick(power = 0.6) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125 + power * 55, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.11);
    gain.gain.setValueAtTime(0.22 + power * 0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public whistle(kind: 'short' | 'long' | 'double' = 'short') {
    const ctx = this.ensure();
    if (!ctx) return;
    const playTone = (start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2860, start);
      lfo.frequency.value = 38;
      lfoGain.gain.value = 75;

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.025);
      gain.gain.setValueAtTime(0.13, start + dur - 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      lfo.start(start);
      osc.stop(start + dur);
      lfo.stop(start + dur);
    };

    const now = ctx.currentTime;
    if (kind === 'short') {
      playTone(now, 0.28);
    } else if (kind === 'double') {
      playTone(now, 0.2);
      playTone(now + 0.27, 0.42);
    } else {
      playTone(now, 0.68);
    }
  }

  public postHit() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(720, t);
    osc.frequency.exponentialRampToValueAtTime(290, t + 0.28);
    gain.gain.setValueAtTime(0.26, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.32);
  }

  public goalRoar() {
    const ctx = this.ensure();
    if (!ctx || !this.crowdGain) return;
    const t = ctx.currentTime;
    this.crowdGain.gain.cancelScheduledValues(t);
    this.crowdGain.gain.setValueAtTime(0.06, t);
    this.crowdGain.gain.linearRampToValueAtTime(0.28, t + 0.22);
    this.crowdGain.gain.exponentialRampToValueAtTime(0.055, t + 3.2);
  }
}

export const sound = new StadiumSound();
