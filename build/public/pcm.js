// Hands over the sound in pieces of a tenth of a second.
registerProcessor('pcm', class extends AudioWorkletProcessor {
  buf = new Float32Array(1600); at = 0;
  process([input]) {
    const n = input[0]?.length ?? 0;
    for (let i = 0; i < n; i++) {
      let v = 0; for (const c of input) v += c[i];
      this.buf[this.at++] = v / input.length;
      if (this.at === 1600) { this.port.postMessage(this.buf); this.buf = new Float32Array(1600); this.at = 0; }
    }
    return true;
  }
});
