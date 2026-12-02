class EewAudioEngine {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playAlertChime(isWarning: boolean, volume: number) {
    if (volume <= 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gainMaster = ctx.createGain();
    gainMaster.gain.value = Math.min(0.45, Math.max(0.02, volume * 0.35));
    gainMaster.connect(ctx.destination);

    // Clean two-tone meteorological alert cadence (higher urgency for Warning)
    const freqs = isWarning ? [880, 1174.66, 880, 1174.66] : [659.25, 880];
    const step = isWarning ? 0.16 : 0.18;

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isWarning ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * step);

      g.gain.setValueAtTime(0.001, now + idx * step);
      g.gain.exponentialRampToValueAtTime(0.8, now + idx * step + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * step + step * 0.92);

      osc.connect(g);
      g.connect(gainMaster);
      osc.start(now + idx * step);
      osc.stop(now + idx * step + step);
    });
  }
}

export const eewAudio = new EewAudioEngine();
