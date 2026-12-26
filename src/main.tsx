import { createRoot } from 'react-dom/client';
import App from './App';
import './i18n';
import './styles.css';
import { initAnalytics } from './analytics';
import { PwaUpdatePrompt } from './components/PwaUpdatePrompt';

// Single local-first entry point.
initAnalytics();
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(registration => registration.update()).catch(error => console.warn('PWA service worker registration failed', error));
  });
}
createRoot(document.getElementById('root')!).render(<><App/><PwaUpdatePrompt/></>);
