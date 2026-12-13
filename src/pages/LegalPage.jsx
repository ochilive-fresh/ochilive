import { useNavigate, useSearchParams } from 'react-router-dom';
import TermsReader from '../components/TermsReader';

export default function LegalPage({ tab }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialTab = params.get('tab') === 'privacy' ? 'privacy' : tab;
  return (
    <div className="h-[100dvh]">
      <TermsReader embedded initialTab={initialTab} onBack={() => navigate(-1)} />
    </div>
  );
}
