import { useState } from 'react';
import { Switch, Route } from 'wouter';
import { HelmetProvider } from 'react-helmet-async';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import Navigation from '@/components/Navigation';
import Footer from '@/components/Footer';
import DisclaimerModal from '@/components/DisclaimerModal';
import Home from '@/pages/Home';
import FrequencyFinder from '@/pages/FrequencyFinder';
import Audiometer from '@/pages/Audiometer';
import NoiseGenerator from '@/pages/NoiseGenerator';
import NotchedNoise from '@/pages/NotchedNoise';
import TonalMasker from '@/pages/TonalMasker';
import Learn from '@/pages/Learn';
import Disclaimer from '@/pages/Disclaimer';
import About from '@/pages/About';
import Feedback from '@/pages/Feedback';
import NotFound from '@/pages/not-found';

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/frequency-finder" component={FrequencyFinder} />
      <Route path="/audiometer" component={Audiometer} />
      <Route path="/noise-generator" component={NoiseGenerator} />
      <Route path="/notched-noise" component={NotchedNoise} />
      <Route path="/tonal-masker" component={TonalMasker} />
      <Route path="/learn" component={Learn} />
      <Route path="/disclaimer" component={Disclaimer} />
      <Route path="/about" component={About} />
      <Route path="/feedback" component={Feedback} />
      <Route component={NotFound} />
    </Switch>
  );
}

interface AppProps {
  /**
   * Set while pages are prerendered to static HTML at build time. The page
   * is drawn as a visitor who has already accepted the disclaimer would see
   * it, without the dialogs: crawlers and agents that do not run JavaScript
   * read that HTML, and the dialogs open normally once the app starts.
   */
  prerender?: boolean;
  /** Receives the page title and meta tags during prerendering */
  helmetContext?: object;
}

function App({ prerender = false, helmetContext }: AppProps = {}) {
  // Headphone calibration is asked for by the Audiometer itself, the only
  // tool that uses it; the rest of the site opens straight after the
  // disclaimer.
  const [disclaimerAccepted, setDisclaimerAccepted] = useState(() => {
    if (prerender) return true;
    // Automatically accept in test mode
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (typeof window !== 'undefined' && (window as any).__TEST_MODE__) {
      return true;
    }
    return localStorage.getItem('hearwell-disclaimer-accepted') === 'true';
  });

  const handleDisclaimerAccept = () => {
    setDisclaimerAccepted(true);
  };

  // Block access if disclaimer not accepted
  if (!disclaimerAccepted) {
    return (
      <ErrorBoundary>
        <HelmetProvider context={helmetContext}>
          <TooltipProvider>
            <DisclaimerModal onAccept={handleDisclaimerAccept} />
            <div className="min-h-screen flex flex-col opacity-50 pointer-events-none select-none">
              <Navigation />
              <main className="flex-1">
                <Router />
              </main>
              <Footer />
            </div>
            <Toaster />
          </TooltipProvider>
        </HelmetProvider>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <HelmetProvider context={helmetContext}>
        <TooltipProvider>
          {!prerender && <DisclaimerModal onAccept={handleDisclaimerAccept} />}
          <div className="min-h-screen flex flex-col">
            <Navigation />
            <main className="flex-1">
              <Router />
            </main>
            <Footer />
          </div>
          <Toaster />
        </TooltipProvider>
      </HelmetProvider>
    </ErrorBoundary>
  );
}

export default App;
