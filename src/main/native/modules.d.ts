declare module 'sherpa-onnx' {
  export interface Stream { acceptWaveform(rate: number, samples: Float32Array): void; free(): void }
  export interface OfflineRecognizer { createStream(): Stream; decode(s: Stream): void; getResult(s: Stream): { text: string }; free(): void }
  export function createOfflineRecognizer(config: object): OfflineRecognizer;
}
declare module 'unbzip2-stream' { export default function unbzip2(): NodeJS.ReadWriteStream }
