import AppRoutes from './routes/AppRoutes';
import TermsGate from './components/TermsGate';
import WinnerPopup from './components/WinnerPopup';
import { ACCENT_THEME } from './config/features';

function App() {
  return (
    <div className={ACCENT_THEME === 'apple-music' ? 'accent-theme-apple-music contents' : 'contents'}>
      <AppRoutes />
      <TermsGate />
      <WinnerPopup />
    </div>
  );
}

export default App;
