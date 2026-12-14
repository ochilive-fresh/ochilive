import AppRoutes from './routes/AppRoutes';
import TermsGate from './components/TermsGate';
import WinnerPopup from './components/WinnerPopup';
import { ACCENT_THEME } from './config/features';

function App() {
  return (
    <div className={ACCENT_THEME !== 'classic-blue' ? `accent-theme-${ACCENT_THEME} contents` : 'contents'}>
      <AppRoutes />
      <TermsGate />
      <WinnerPopup />
    </div>
  );
}

export default App;
