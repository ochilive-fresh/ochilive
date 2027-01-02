import { useEffect } from 'react';
import AppRoutes from './routes/AppRoutes';
import TermsGate from './components/TermsGate';
import WinnerPopup from './components/WinnerPopup';
import AnnouncementPopup from './components/AnnouncementPopup';
import MonetagLoader from './components/MonetagLoader';
import { ACCENT_THEME } from './config/features';

function App() {
  // Prefetch the (heavy, lazy) upload page during idle time so tapping Post
  // doesn't wait on a chunk download.
  useEffect(() => {
    const run = () => { import('./pages/UploadPage').catch(() => {}); };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run);
      return () => window.cancelIdleCallback(id);
    }
    const timer = setTimeout(run, 3000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className={ACCENT_THEME !== 'classic-blue' ? `accent-theme-${ACCENT_THEME} contents` : 'contents'}>
      <AppRoutes />
      <TermsGate />
      <WinnerPopup />
      <AnnouncementPopup />
      <MonetagLoader />
    </div>
  );
}

export default App;
