/** Cuts sound into phrases by its volume, so that each one can be recognised on its own. 16 kHz, one channel. */
export class Phrases {
  private parts: Float32Array[] = [];
  private length = 0; private voiced = 0; private quiet = 0; private floor = 0.004;
  constructor(private out: (pcm: Float32Array) => void, private max = 14, private pause = 0.6) {}

  push(pcm: Float32Array): void {
    let sum = 0;
    for (const x of pcm) sum += x * x;
    const loud = Math.sqrt(sum / (pcm.length || 1)), s = pcm.length / 16000, speech = loud > Math.max(0.006, this.floor * 2.5);
    // The background of each room is learnt quickly when it goes down and slowly when it goes up.
    this.floor = Math.min(0.05, loud < this.floor ? this.floor * 0.7 + loud * 0.3 : this.floor * (speech ? 0.999 : 0.98) + loud * (speech ? 0.001 : 0.02));
    if (speech) { this.voiced += s; this.quiet = 0; } else this.quiet += s;
    this.parts.push(pcm); this.length += s;
    // Before anyone talks only the last bit is kept, so that the first syllable is not lost.
    if (!this.voiced) { while (this.length > 0.3 && this.parts.length > 1) this.length -= this.parts.shift()!.length / 16000; return; }
    if (this.quiet >= this.pause || this.length >= this.max || (this.length > this.max * 0.7 && this.quiet > 0.2)) this.flush();
  }
  flush(): void {
    const { parts, voiced } = this;
    this.parts = []; this.length = this.voiced = this.quiet = 0;
    if (voiced < 0.25) return;
    const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    this.out(all);
  }
}
