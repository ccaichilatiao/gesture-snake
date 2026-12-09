type ToneType = OscillatorType;

export class AudioFeedback {
  private context: AudioContext | null = null;
  private muted = false;

  async unlock(): Promise<void> {
    if (this.muted) {
      return;
    }
    if (!this.context) {
      this.context = new AudioContext();
    }
    if (this.context.state === "suspended") {
      await this.context.resume();
    }
  }

  turn(direction: "up" | "down" | "left" | "right"): void {
    const frequencies = {
      up: 520,
      right: 620,
      down: 440,
      left: 560,
    };
    this.playTone(frequencies[direction], 0.045, "sine", 0.035, 60);
  }

  eat(): void {
    this.playTone(660, 0.08, "sine", 0.06, 260);
  }

  wrap(): void {
    this.playTone(430, 0.09, "sine", 0.035, 300);
  }

  start(): void {
    this.playTone(380, 0.09, "triangle", 0.045, 340);
  }

  pause(): void {
    this.playTone(360, 0.1, "sine", 0.045, -120);
  }

  gameOver(): void {
    this.playTone(240, 0.24, "sawtooth", 0.055, -120);
  }

  private playTone(
    frequency: number,
    duration: number,
    type: ToneType,
    gain: number,
    endFrequencyOffset: number,
  ): void {
    if (!this.context || this.context.state !== "running" || this.muted) {
      return;
    }

    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const volume = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(
      Math.max(40, frequency + endFrequencyOffset),
      now + duration,
    );
    volume.gain.setValueAtTime(gain, now);
    volume.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(volume);
    volume.connect(this.context.destination);
    oscillator.start(now);
    oscillator.stop(now + duration);
  }
}
