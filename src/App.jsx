import AppRoutes from './routes/AppRoutes';
import TermsGate from './components/TermsGate';
import WinnerPopup from './components/WinnerPopup';
import AnnouncementPopup from './components/AnnouncementPopup';
import { ACCENT_THEME } from './config/features';

function App() {
  return (
    <div className={ACCENT_THEME !== 'classic-blue' ? `accent-theme-${ACCENT_THEME} contents` : 'contents'}>
      <AppRoutes />
      <TermsGate />
      <WinnerPopup />
      <AnnouncementPopup />
    </div>
  );
}

export default App;
