import { Link, useLocation } from 'wouter';
import { Menu, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from './LanguageSwitcher';

/*
 * Üst şerit mürdüm renginde ve iki temada da aynı. Ana sayfanın ve Ton
 * Maskesi'nin spektrum bandı bu şeridin hemen altından devam eder.
 */
export default function Navigation() {
  const [location] = useLocation();
  const { t } = useTranslation('navigation');
  // Initialize from DOM to avoid setState in useEffect
  const [isDark, setIsDark] = useState(() =>
    document.documentElement.classList.contains('dark')
  );
  const [isOpen, setIsOpen] = useState(false);

  const toggleTheme = () => {
    const newIsDark = !isDark;
    setIsDark(newIsDark);
    document.documentElement.classList.toggle('dark', newIsDark);
    localStorage.setItem('theme', newIsDark ? 'dark' : 'light');
  };

  const navItems = [
    { path: '/', label: t('home') },
    { path: '/frequency-finder', label: t('frequencyFinder') },
    { path: '/audiometer', label: t('audiometer') },
    { path: '/tonal-masker', label: t('tonalMasker') },
    { path: '/noise-generator', label: t('noiseGenerator') },
    { path: '/notched-noise', label: t('notchedNoise') },
    { path: '/learn', label: t('learn') },
    { path: '/about', label: t('about') },
    { path: '/feedback', label: t('feedback') },
  ];

  const testId = (label: string) => label.toLowerCase().replace(/\s+/g, '-');

  return (
    <nav className="sticky top-0 z-50 bg-[#4b2536] text-[#fbeee3]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 gap-6">
          <Link
            href="/"
            className="font-display font-bold text-lg tracking-tight text-[#fff4ea]"
          >
            HearWell
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex items-center gap-5 text-[13.5px]">
            {navItems.slice(1).map(item => {
              const active = location === item.path;
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  data-testid={`link-${testId(item.label)}`}
                  aria-current={active ? 'page' : undefined}
                  className={`py-1 transition-colors ${
                    active
                      ? 'text-white shadow-[inset_0_-2px_0_#e27b5c]'
                      : 'text-[#fbeee3]/70 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>

          <div className="flex items-center gap-1">
            <LanguageSwitcher triggerClassName="border-[#fbeee3]/25 bg-transparent text-[#fbeee3] w-auto gap-2" />
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              className="text-[#fbeee3] hover:bg-white/10 hover:text-white"
              aria-label={isDark ? 'Light theme' : 'Dark theme'}
              data-testid="button-theme-toggle"
            >
              {isDark ? (
                <Sun className="h-5 w-5" />
              ) : (
                <Moon className="h-5 w-5" />
              )}
            </Button>

            {/* Mobile Menu */}
            <Sheet open={isOpen} onOpenChange={setIsOpen}>
              <SheetTrigger asChild className="lg:hidden">
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-[#fbeee3] hover:bg-white/10 hover:text-white"
                  aria-label="Menu"
                  data-testid="button-menu"
                >
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-64">
                <div className="flex flex-col mt-8">
                  {navItems.map(item => {
                    const active = location === item.path;
                    return (
                      <Link
                        key={item.path}
                        href={item.path}
                        onClick={() => setIsOpen(false)}
                        data-testid={`link-mobile-${testId(item.label)}`}
                        aria-current={active ? 'page' : undefined}
                        className={`py-3 border-b text-[15px] ${
                          active
                            ? 'text-primary font-semibold'
                            : 'text-foreground'
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </nav>
  );
}
