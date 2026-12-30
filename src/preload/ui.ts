import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('manwe', {
  platform: process.platform,
  call: (name: string, ...args: unknown[]) => ipcRenderer.invoke('ui', name, args),
  on: (f: (name: string, data: unknown) => void) => { ipcRenderer.on('ui', (_e, name: string, data: unknown) => { f(name, data); }); },
});
