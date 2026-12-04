import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles/global.css';
import { AppStoreProvider } from './store/AppStore';
import { App } from './App';

// Offline app shell (production builds only).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => undefined); });
}
// Android Chrome offers a one-tap install; keep the event so the install card can use it.
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); (window as unknown as { __installPrompt?: Event }).__installPrompt = e; });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <AppStoreProvider>
        <App />
      </AppStoreProvider>
    </HashRouter>
  </StrictMode>,
);
// 시작 화면(index.html)은 첫 화면이 그려진 다음 프레임에 걷어요.
requestAnimationFrame(() => requestAnimationFrame(() => (window as unknown as { __hideSplash?: () => void }).__hideSplash?.()));
