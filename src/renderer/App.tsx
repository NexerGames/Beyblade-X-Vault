import React, { useEffect, useMemo, useState } from 'react';
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Boxes,
  FlaskConical,
  History as HistoryIcon,
  LayoutDashboard,
  Library,
  Package,
  PlusCircle,
  RefreshCw,
  ScanSearch,
  Search,
  Settings as SettingsIcon,
  Trophy,
  Download,
  Layers3,
} from 'lucide-react';
import { call } from './lib/api';
import { useData } from './lib/hooks';
import { ConfirmProvider, Spinner, ToastProvider, useToast } from './components/ui';
import { CommandPalette } from './components/CommandPalette';
import { LanguagePicker, LegalModal, SidebarFooter } from './components/Legal';
import { getLanguage, setLanguage, type Lang } from './i18n';
import { Dashboard } from './pages/Dashboard';
import { CollectionPage } from './pages/Collection';
import { BeybladeDetail } from './pages/BeybladeDetail';
import { PackDetail } from './pages/PackDetail';
import { AddPack } from './pages/AddPack';
import { InventoryPage, PieceDetailPage } from './pages/Inventory';
import { BuildLab, BuildDetail } from './pages/BuildLab';
import { CatalogPage, CatalogProductPage, CatalogPartPage, CatalogBeybladePage } from './pages/Catalog';
import { IdentifyPage } from './pages/Identify';
import { UpdatesPage } from './pages/Updates';
import { HistoryPage } from './pages/History';
import { SearchPage } from './pages/SearchPage';
import { StatsPage } from './pages/Stats';
import { SettingsPage } from './pages/Settings';
import { CompetitivePage } from './pages/Competitive';
import { MyBuildsPage } from './pages/MyBuilds';

import { t as tr } from './i18n';

const NAV = [
  { to: '/', label: tr("Panel principal"), icon: LayoutDashboard, key: '1', end: true },
  { to: '/coleccion', label: tr("Mi colección"), icon: Package, key: '2' },
  { to: '/inventario', label: tr("Inventario de piezas"), icon: Boxes, key: '3' },
  { to: '/mis-builds', label: tr("Mis builds"), icon: Layers3, key: '4' },
  { to: '/builds', label: tr("Build Lab"), icon: FlaskConical, key: 'l' },
  { to: '/competitivo', label: tr("Competitivo"), icon: Trophy, key: '0' },
  { section: tr("Catálogo") },
  { to: '/catalogo', label: tr("Catálogo global"), icon: Library, key: '5' },
  { to: '/identificar', label: tr("Identificar piezas"), icon: ScanSearch, key: '6' },
  { to: '/actualizaciones', label: tr("Actualizar datos"), icon: RefreshCw, key: '7', badge: true },
  { section: tr("Registro") },
  { to: '/historial', label: tr("Historial"), icon: HistoryIcon, key: '8' },
  { to: '/estadisticas', label: tr("Estadísticas"), icon: BarChart3, key: '9' },
  { to: '/ajustes', label: tr("Ajustes"), icon: SettingsIcon, key: ',' },
] as const;

function applyTheme(theme: string) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  localStorage.setItem('bxv:theme', t);
  call('window.setTheme', t).catch(() => {});
}

function Shell() {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [palette, setPalette] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const { data: settings } = useData(() => call('settings.get'), []);
  const { data: staging } = useData(() => call('sync.stagingCounts'), []);
  const { data: info } = useData(() => call('app.info'), []);

  const [needLanguage, setNeedLanguage] = useState(() => !localStorage.getItem('bxv:language'));
  const [legalFirstRun, setLegalFirstRun] = useState(() => !localStorage.getItem('bxv:legalSeen'));
  const [update, setUpdate] = useState<Awaited<ReturnType<typeof call<'app.checkUpdate'>>> | null>(null);

  useEffect(() => {
    if (settings) applyTheme(settings.theme);
  }, [settings?.theme]);

  // Tamaño de la interfaz, animaciones e idioma guardados en los ajustes
  useEffect(() => {
    if (!settings) return;
    (document.documentElement.style as any).zoom = String((Number(settings.uiScale) || 100) / 100);
    document.documentElement.dataset.motion = settings.animations === 'off' ? 'off' : 'on';
    localStorage.setItem('bxv:currency', settings.currency || 'EUR');
    const chosen = localStorage.getItem('bxv:language');
    if (chosen && !settings.language) call('settings.set', { language: chosen }).catch(() => {}); // sincroniza el núcleo
    else if (settings.language && chosen && settings.language !== getLanguage()) setLanguage(settings.language as Lang);
  }, [settings?.uiScale, settings?.animations, settings?.language]);

  // Aviso de nueva versión (como mucho una vez al día)
  useEffect(() => {
    if (!settings || settings.checkUpdates === 'off') return;
    const last = Number(localStorage.getItem('bxv:lastUpdateCheck') || 0);
    if (Date.now() - last < 20 * 3600e3) return;
    localStorage.setItem('bxv:lastUpdateCheck', String(Date.now()));
    call('app.checkUpdate').then(setUpdate).catch(() => {});
  }, [settings?.checkUpdates]);

  useEffect(() => {
    if (!window.vault) return;
    let t: any;
    const off1 = window.vault.onProgress((m) => {
      setProgress(m);
      clearTimeout(t);
      t = setTimeout(() => setProgress(null), 4000);
    });
    const off2 = window.vault.onEvent((ev) => {
      if (ev?.type === 'sync-finished') {
        const s = ev.summary;
        const n = s.staged.new + s.staged.modified + s.staged.conflict;
        toast(s.status === 'offline' ? 'info' : 'ok', s.status === 'offline' ? tr("Actualización automática: sin conexión a Internet.") : tr("Actualización automática del catálogo: {0} cambio(s) pendientes de revisar.", n));
      }
    });
    return () => (off1(), off2());
  }, [toast]);

  useEffect(() => {
    if (info?.startup?.errors?.length) info.startup.errors.forEach((e: string) => toast('error', e));
  }, [info]);

  // Atajos de teclado globales
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(target?.tagName) || target?.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(true);
        return;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey) {
        const item = NAV.find((n) => 'key' in n && n.key === e.key);
        if (item && 'to' in item) {
          e.preventDefault();
          navigate(item.to);
          return;
        }
        if (e.key.toLowerCase() === 'n') {
          e.preventDefault();
          navigate('/anadir');
        } else if (e.key.toLowerCase() === 'b') {
          e.preventDefault();
          navigate('/builds?nueva=1');
        } else if (e.key.toLowerCase() === 'f' && !typing) {
          e.preventDefault();
          setPalette(true);
        }
      }
      if (e.key === '/' && !typing) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [navigate]);

  useEffect(() => {
    document.querySelector('.main')?.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="app">
      <header className="titlebar">
        <div className="brand">
          <div className="brand-mark">{tr("X")}</div>
          <span>
            {tr("Beyblade")} <span className="x">{tr("X")}</span> {tr("Vault")}
          </span>
        </div>
        <button className="search-trigger" onClick={() => setPalette(true)}>
          <Search size={14} /> {tr("Buscar piezas, Beyblades, packs, builds…")}
          <kbd>{tr("Ctrl K")}</kbd>
        </button>
        {progress && (
          <div className="progress-pill" title={progress}>
            <Spinner size={12} /> {progress}
          </div>
        )}
        <button className="gear-btn" onClick={() => navigate('/ajustes')} title={tr("Ajustes")}>
          <SettingsIcon size={16} />
        </button>
      </header>
      <nav className="sidebar">
        <button className="btn primary" style={{ marginBottom: 10 }} onClick={() => navigate('/anadir')} title={tr("Ctrl+N")}>
          <PlusCircle size={16} /> {tr("Añadir pack")}
        </button>
        {NAV.map((n, i) =>
          'section' in n ? (
            <div className="nav-section" key={i}>
              {n.section}
            </div>
          ) : (
            <NavLink key={n.to} to={n.to} end={'end' in n && n.end} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <n.icon size={17} />
              {n.label}
              {'badge' in n && n.badge && staging?.total ? <span className="count">{staging.total}</span> : <span className="shortcut">{tr("Ctrl")} {n.key}</span>}
            </NavLink>
          ),
        )}
        <SidebarFooter version={info?.version ?? '1.0.0'} portable={!!info?.portable} />
      </nav>
      <main className="main">
        {update?.newer && (
          <div className="update-banner">
            <Download size={16} color="var(--accent)" />
            <div style={{ flex: 1 }}>{tr("Hay una nueva versión disponible: v{0} (tienes la v{1}).", update.latest, update.current)}</div>
            <button className="btn primary sm" onClick={() => update.url && call('shell.openExternal', update.url)}>
              {tr("Descargar")}
            </button>
            <button className="btn ghost sm" onClick={() => setUpdate(null)}>
              {tr("Más tarde")}
            </button>
          </div>
        )}
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/coleccion" element={<CollectionPage />} />
          <Route path="/coleccion/beyblade/:id" element={<BeybladeDetail />} />
          <Route path="/coleccion/pack/:id" element={<PackDetail />} />
          <Route path="/anadir" element={<AddPack />} />
          <Route path="/inventario" element={<InventoryPage />} />
          <Route path="/inventario/pieza/:id" element={<PieceDetailPage />} />
          <Route path="/builds" element={<BuildLab />} />
          <Route path="/builds/:id" element={<BuildDetail />} />
          <Route path="/catalogo" element={<CatalogPage />} />
          <Route path="/catalogo/producto/:id" element={<CatalogProductPage />} />
          <Route path="/catalogo/pieza/:id" element={<CatalogPartPage />} />
          <Route path="/catalogo/beyblade/:id" element={<CatalogBeybladePage />} />
          <Route path="/identificar" element={<IdentifyPage />} />
          <Route path="/actualizaciones" element={<UpdatesPage />} />
          <Route path="/historial" element={<HistoryPage />} />
          <Route path="/buscar" element={<SearchPage />} />
          <Route path="/estadisticas" element={<StatsPage />} />
          <Route path="/ajustes" element={<SettingsPage />} />
          <Route path="/competitivo" element={<CompetitivePage />} />
          <Route path="/mis-builds" element={<MyBuildsPage />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
      {palette && <CommandPalette onClose={() => setPalette(false)} />}
      {needLanguage && <LanguagePicker onDone={() => setNeedLanguage(false)} />}
      {!needLanguage && legalFirstRun && <LegalModal firstRun onClose={() => (localStorage.setItem('bxv:legalSeen', '1'), setLegalFirstRun(false))} />}
    </div>
  );
}

export default function App() {
  useMemo(() => {
    const saved = localStorage.getItem('bxv:theme');
    if (saved) document.documentElement.dataset.theme = saved;
  }, []);
  return (
    <ToastProvider>
      <ConfirmProvider>
        <HashRouter>
          <Shell />
        </HashRouter>
      </ConfirmProvider>
    </ToastProvider>
  );
}
