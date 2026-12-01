import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useMatch, useNavigate } from 'react-router';
import { Palette } from './ui/Palette.tsx';
import { Loading, Problem } from './ui/states.tsx';
import { useReports } from './lib/api.ts';
import { applyTheme, savedTheme } from './lib/theme.ts';
import type { Theme } from './lib/theme.ts';
import { ThemeContext } from './ui/theme-context.ts';

const Landing = lazy(() => import('./views/Landing.tsx'));
const Findings = lazy(() => import('./views/Findings.tsx'));
const Incident = lazy(() => import('./views/Incident.tsx'));
const City = lazy(() => import('./views/City.tsx'));
const Risks = lazy(() => import('./views/Risks.tsx'));
const Merge = lazy(() => import('./views/Merge.tsx'));
const Requests = lazy(() => import('./views/Requests.tsx'));
const Evaluation = lazy(() => import('./views/Evaluation.tsx'));

const SECTIONS = [
  ['', 'Findings'],
  ['/city', 'City'],
  ['/risk', 'Risk'],
  ['/merge', 'Merge check'],
  ['/requests', 'Requests'],
] as const;

export function App() {
  const [theme, setTheme] = useState<Theme>(savedTheme);
  const [palette, setPalette] = useState(false);
  const reports = useReports();
  const location = useLocation();
  const navigate = useNavigate();
  const match = useMatch('/i/:id/*');
  const list = reports.state === 'ready' ? reports.data.reports : [];
  const id = match?.params.id ?? list[0]?.id ?? null;
  const section = match?.params['*'] ? `/${match.params['*'].split('/')[0]}` : '';

  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement;
      if ((event.key === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !typing)) {
        event.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (!location.hash) window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  const flip = (): void => {
    const next = theme === 'dusk' ? 'day' : 'dusk';
    applyTheme(next, true);
    setTheme(next);
  };

  return (
    <ThemeContext value={theme}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 btn">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-ground">
        <div className="mx-auto flex max-w-[96rem] flex-wrap items-center gap-x-6 gap-y-2 px-[clamp(1rem,3vw,2.5rem)] py-2">
          <Link to="/" className="flex items-center gap-2 text-base font-semibold text-ink no-underline">
            <svg width="24" height="22" viewBox="0 0 28 24" aria-hidden="true"><path d="M1 23h26M3 23V11h6v12M10 23V2h8v21M19 23V14h6v9" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12.5 7h3M12.5 12h3M12.5 17h3" stroke="var(--window)" strokeWidth="2" /></svg>
            Codebase City
          </Link>
          {list.length > 0 && (
            <label className="flex min-w-0 items-center gap-2 text-sm max-sm:order-3 max-sm:w-full" >
              <span className="text-ink2">Incident</span>
              <select className="field min-w-0 max-w-full flex-1 sm:w-52 lg:w-[26rem]" value={id ?? ''} onChange={(event) => void navigate(`/i/${event.target.value}${section === '/finding' ? '' : section}`)}>
                {list.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                {reports.state === 'ready' && reports.data.live && <option value="live">Live: spans received here</option>}
              </select>
            </label>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button type="button" className="btn" onClick={() => setPalette(true)}>Search <kbd className="font-mono text-xs text-ink2 max-sm:hidden">Ctrl K</kbd></button>
            <button type="button" className="btn" onClick={flip} aria-label={theme === 'dusk' ? 'Use the day theme' : 'Use the dusk theme'}>{theme === 'dusk' ? 'Day' : 'Dusk'}</button>
          </div>
        </div>
        {id && (
          <nav aria-label="Sections" className="scroll-x mx-auto flex max-w-[96rem] gap-5 px-[clamp(1rem,3vw,2.5rem)]">
            {SECTIONS.map(([path, name]) => (
              <NavLink key={path} to={`/i/${id}${path}`} end className={({ isActive }) => `shrink-0 whitespace-nowrap border-b-2 py-1.5 text-sm font-medium no-underline ${isActive || (path === '' && section === '/finding') ? 'border-ink text-ink' : 'border-transparent text-ink2 hover:text-ink'}`}>{name}</NavLink>
            ))}
            <NavLink to="/evaluation" className={({ isActive }) => `shrink-0 whitespace-nowrap border-b-2 py-1.5 text-sm font-medium no-underline ${isActive ? 'border-ink text-ink' : 'border-transparent text-ink2 hover:text-ink'}`}>Evaluation</NavLink>
          </nav>
        )}
      </header>
      <main id="main" tabIndex={-1} className="outline-none">
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/i/:id" element={<Findings />} />
            <Route path="/i/:id/finding/:finding" element={<Incident />} />
            <Route path="/i/:id/city" element={<City />} />
            <Route path="/i/:id/risk" element={<Risks />} />
            <Route path="/i/:id/merge" element={<Merge />} />
            <Route path="/i/:id/requests" element={<Requests />} />
            <Route path="/evaluation" element={<Evaluation />} />
            <Route path="*" element={<Problem title="There is no page at this address" detail="The link may be old. The findings are one click away." action={<Link to="/" className="btn main">Go to the start</Link>} />} />
          </Routes>
        </Suspense>
      </main>
      <Palette open={palette} onClose={() => setPalette(false)} reports={list} id={id} />
    </ThemeContext>
  );
}
