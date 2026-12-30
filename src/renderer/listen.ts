import { api, closed, get } from './api.ts';
/** Takes the sound and the picture of a call. The sound goes to the transcription of this computer and is not kept. */
let stopNow: (() => void) | undefined;
export const stopListening = (): void => { stopNow?.(); stopNow = undefined; };
export async function listen(source: { kind: 'tab'; id: number } | { kind: 'screen' }, title: string, project?: string): Promise<{ far: boolean; mic: boolean }> {
  const s = get().settings, open: MediaStream[] = []; let timer: ReturnType<typeof setInterval> | undefined, ctx: AudioContext | undefined;
  const over = () => { stopListening(); void api('call:stop'); };
  const clean = () => { if (source.kind === 'tab') closed.delete(source.id); clearInterval(timer); for (const m of open) for (const t of m.getTracks()) t.stop(); void ctx?.close().catch(() => {}); ctx = undefined; };
  try {
    await api('call:source', source);
    const far = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); open.push(far);
    let mine: MediaStream | undefined; if (s.callMic) { try { mine = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); open.push(mine); } catch { /* without microphone it only hears the others */ } }
    ctx = new AudioContext({ sampleRate: 16000 }); await ctx.audioWorklet.addModule('/pcm.js');
    await api('call:start', title, project);
    const pipe = (m: MediaStream | undefined, who: string) => { if (!m?.getAudioTracks().length) return false; const n = new AudioWorkletNode(ctx!, 'pcm', { numberOfOutputs: 0 }); n.port.onmessage = e => { void window.manwe.call('call:hear', who, e.data); }; ctx!.createMediaStreamSource(new MediaStream(m.getAudioTracks())).connect(n); return true; };
    const has = { far: pipe(far, 'them'), mic: pipe(mine, 'me') }; await ctx.resume();
    const track = far.getVideoTracks()[0];
    if (track) {
      const v = document.createElement('video'), c = document.createElement('canvas'); v.muted = true; v.srcObject = new MediaStream([track]); void v.play().catch(() => {});
      const look = () => { if (!get().settings.callVideo || !v.videoWidth) return; const k = Math.min(1, 1280 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k; c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height); void window.manwe.call('call:see', c.toDataURL('image/jpeg', 0.7).slice(23)); };
      v.onloadeddata = look; timer = setInterval(look, 4000);
      track.onended = over;
    }
    if (source.kind === 'tab') closed.set(source.id, over);
    stopNow = clean; return has;
  } catch (e) { clean(); void api('call:stop').catch(() => {}); throw e; }
}
