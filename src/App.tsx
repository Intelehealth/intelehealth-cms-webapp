import { useCallback, useState } from 'react';
import mainLogo from './assets/logo/intelehealth-logo-white.png';
import logoBg from './assets/logo/logo-bg.svg';
import { getLaunchSource } from './config';
import { t } from './i18n';
import { LoginPage, type VerifiedSession } from './pages/LoginPage';
import { RequestForm } from './pages/RequestForm';
import { SuccessPage } from './pages/SuccessPage';

const launchSource = getLaunchSource();

type Stage =
  | { name: 'login'; error?: string }
  | { name: 'form'; session?: VerifiedSession }
  | { name: 'success'; requestRef: string };

const startStage = (): Stage => (launchSource === 'APP' ? { name: 'form' } : { name: 'login' });

export default function App() {
  const [stage, setStage] = useState<Stage>(startStage);
  const handleVerified = useCallback((session: VerifiedSession) => setStage({ name: 'form', session }), []);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="relative overflow-hidden bg-primary px-4 pt-5 pb-6 text-white sm:px-6 sm:pt-7 sm:pb-8">
        <img src={logoBg} alt="" aria-hidden="true" className="absolute top-3 right-3 w-20 sm:w-24" />
        <div className="relative mx-auto w-full max-w-2xl">
          <img src={mainLogo} alt={t.org} className="h-16 w-auto object-contain sm:h-[74px]" />
          <h1 className="mt-3 text-base leading-tight font-semibold sm:text-lg">{t.appTitle}</h1>
          <p className="mt-1 text-xs opacity-90 sm:text-sm">{t.appSubtitle}</p>
        </div>
      </header>

      <main className="mx-auto -mt-2 w-full max-w-2xl flex-1 p-4 sm:p-6">
        {stage.name === 'login' && (
          <LoginPage onVerified={handleVerified} initialError={stage.error} />
        )}
        {stage.name === 'form' && (
          <RequestForm
            launchSource={launchSource}
            initialFullName={stage.session?.fullName}
            onSuccess={(requestRef) => setStage({ name: 'success', requestRef })}
            onSessionExpired={(error) => setStage({ name: 'login', error })}
          />
        )}
        {stage.name === 'success' && (
          <SuccessPage requestId={stage.requestRef} onDone={() => setStage(startStage())} />
        )}
      </main>
    </div>
  );
}
