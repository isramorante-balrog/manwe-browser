import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/jetbrains-mono/400.css';
import './style.css';
import { createRoot } from 'react-dom/client';
import { api, look, set, type State } from './api.ts';
import { App } from './App.tsx';
void api<Partial<State>>('boot').then(v => { set({ ...v, up: true }); look(); createRoot(document.getElementById('app')!).render(<App />); });
