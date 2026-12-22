import { createRoot } from 'react-dom/client';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/ibm-plex-sans-arabic/700.css';
import './app.css';
import { App } from './App.tsx';
import { inApk } from './lib/data.ts';
createRoot(document.getElementById('app')!).render(<App />);
if ('serviceWorker' in navigator && !inApk && import.meta.env.PROD) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((e) => console.warn('offline mode is off', e));
