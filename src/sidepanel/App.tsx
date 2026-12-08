import { useCallback, useEffect, useRef, useState } from 'react';
import { Moon, Sun, Command, Shield } from 'lucide-react';
import type { ToolId } from '../utils/detect';
import type { ExternalTrigger, PendingContextAction } from '../extension/types';
import {
  getActiveTab,
  getExtensionApi,
  isExtensionContext,
  isRestrictedUrl,
  requestAllUrlsPermissionSync,
  storageGet,
  storageRemove,
} from '../extension/browserApi';
import { startElementInspection } from '../extension/inspection';
import { usePersistentState } from '../hooks/usePersistentState';
import { ToolNav, TOOLS, SHORTCUT_TOOLS } from '../components/ToolNav';
import { CommandPalette } from '../components/CommandPalette';
import { Toast, type ToastState } from '../components/Toast';
import { JsonTool } from '../tools/JsonTool';
import { JwtTool } from '../tools/JwtTool';
import { RegexTool, type RegexState } from '../tools/RegexTool';
import { ColorInspectorTool } from '../tools/ColorInspectorTool';
import { EncodersTool } from '../tools/EncodersTool';
import { TimestampTool, type TimestampState } from '../tools/TimestampTool';
import { UrlTool } from '../tools/UrlTool';
import { GeneratorsTool } from '../tools/GeneratorsTool';
import { DiffTool, type DiffState } from '../tools/DiffTool';
import { ScreenshotTool } from '../tools/ScreenshotTool';
import { AuditTool } from '../tools/AuditTool';
import { ApiTesterTool } from '../tools/ApiTesterTool';
import { StorageTool } from '../tools/StorageTool';
import { LayoutTool } from '../tools/LayoutTool';
import { MetaPreviewTool } from '../tools/MetaPreviewTool';
import { ScratchpadTool } from '../tools/ScratchpadTool';
import { normalizeHex } from '../utils/color';

const DEFAULT_REGEX: RegexState = {
  pattern: '([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\\.[a-zA-Z]{2,})',
  flags: ['g', 'i'],
  text: 'Contact dev@example.com or ops@devside.local for offline help.',
};

const DEFAULT_TIME: TimestampState = {
  epochInput: '',
  cronInput: '*/15 * * * *',
};

const DEFAULT_DIFF: DiffState = {
  original: '',
  modified: '',
};

export function App() {
  const [activeTool, setActiveTool] = usePersistentState<ToolId>('activeTool', 'json', 50);
  const [theme, setTheme] = usePersistentState<'dark' | 'light'>('theme', 'dark', 50);

  // Persisted tool inputs
  const [jsonInput, setJsonInput] = usePersistentState<string>('jsonInput', '');
  const [jwtInput, setJwtInput] = usePersistentState<string>('jwtInput', '');
  const [regexState, setRegexState] = usePersistentState<RegexState>('regexState', DEFAULT_REGEX);
  const [colorHex, setColorHex] = usePersistentState<string>('colorHex', '#0ea5e9', 100);
  const [colorHistory, setColorHistory] = usePersistentState<string[]>(
    'colorHistory',
    ['#0ea5e9', '#6366f1', '#10b981', '#f59e0b', '#ef4444', '#0f172a'],
    100,
  );
  const [encoderInput, setEncoderInput] = usePersistentState<string>('encoderInput', '');
  const [timeState, setTimeState] = usePersistentState<TimestampState>('timeState', DEFAULT_TIME);
  const [urlInput, setUrlInput] = usePersistentState<string>('urlInput', '');
  const [diffState, setDiffState] = usePersistentState<DiffState>('diffState', DEFAULT_DIFF);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectTrigger, setInspectTrigger] = useState(0);
  const [shotTrigger, setShotTrigger] = useState<
    ExternalTrigger & { mode: 'visible' | 'fullpage' | null }
  >({
    mode: null,
    nonce: 0,
  });
  const [auditTrigger, setAuditTrigger] = useState<ExternalTrigger>({ nonce: 0 });
  const [outlineTrigger, setOutlineTrigger] = useState<ExternalTrigger>({ nonce: 0 });
  const [externalCurl, setExternalCurl] = useState<string | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'info' | 'error' = 'success') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Sync Tailwind dark class AND <meta name="color-scheme">
  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
    const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (meta) {
      meta.content = theme;
    }
  }, [theme]);

  const handleSelectColor = useCallback(
    (hex: string, pushHistory = false) => {
      const normalized = normalizeHex(hex);
      if (!normalized) return;
      setColorHex(normalized);
      if (pushHistory) {
        setColorHistory((prev) => {
          const filtered = prev.filter((c) => c.toLowerCase() !== normalized.toLowerCase());
          return [normalized, ...filtered].slice(0, 12);
        });
      }
    },
    [setColorHex, setColorHistory],
  );

  // Apply right-click context menu actions from background.ts
  const applyContextAction = useCallback(
    (action: PendingContextAction) => {
      setActiveTool(action.tool);
      if (action.type === 'inspect-element') {
        setInspectTrigger((n) => n + 1);
        showToast(action.reason, 'info');
        return;
      }
      if (action.type === 'inspect-error') {
        showToast(action.reason, 'error');
        return;
      }

      if (action.input) {
        switch (action.tool) {
          case 'api':
            setExternalCurl(action.input);
            break;
          case 'json':
            setJsonInput(action.input);
            break;
          case 'jwt':
            setJwtInput(action.input);
            break;
          case 'url':
            setUrlInput(action.input);
            break;
          case 'color':
            handleSelectColor(action.input, true);
            break;
          case 'timestamp':
            setTimeState((prev) => ({ ...prev, epochInput: action.input ?? '' }));
            break;
          case 'encoders':
            setEncoderInput(action.input);
            break;
          default:
            break;
        }
      }
      showToast(action.reason, 'info');
    },
    [
      handleSelectColor,
      setActiveTool,
      setEncoderInput,
      setJsonInput,
      setJwtInput,
      setTimeState,
      setUrlInput,
      showToast,
    ],
  );

  useEffect(() => {
    void (async () => {
      const pending = await storageGet<PendingContextAction | null>('pendingContextAction', null);
      if (pending) {
        applyContextAction(pending);
        await storageRemove('pendingContextAction');
      }
    })();

    const api = getExtensionApi();
    if (!api?.storage?.onChanged) return;
    const onChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      const next = changes.pendingContextAction?.newValue as PendingContextAction | undefined;
      if (next) {
        applyContextAction(next);
        void storageRemove('pendingContextAction');
      }
    };
    api.storage.onChanged.addListener(onChanged);
    return () => api.storage.onChanged.removeListener(onChanged);
  }, [applyContextAction]);

  // Global keyboard shortcuts: Alt+1..Alt+9 and Ctrl+K / Cmd+K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < SHORTCUT_TOOLS.length) {
          e.preventDefault();
          setActiveTool(SHORTCUT_TOOLS[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setActiveTool]);

  const consumeInspectTrigger = useCallback(() => setInspectTrigger(0), []);
  const consumeShotTrigger = useCallback(() => setShotTrigger({ mode: null, nonce: 0 }), []);
  const consumeAuditTrigger = useCallback(() => setAuditTrigger({ nonce: 0 }), []);
  const consumeOutlineTrigger = useCallback(() => setOutlineTrigger({ nonce: 0 }), []);
  const consumeExternalCurl = useCallback(() => setExternalCurl(null), []);

  const currentMeta = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0];

  const handleTriggerInspect = () => {
    setActiveTool('color');
    if (!isExtensionContext()) {
      showToast('Page inspection requires running inside the browser extension.', 'error');
      return;
    }
    const permission = requestAllUrlsPermissionSync();
    void (async () => {
      const result = await startElementInspection(permission);
      if (!result.ok) {
        showToast(result.error, 'error');
        return;
      }
      setInspectTrigger((n) => n + 1);
      showToast('Hover over the page and click an element to inspect', 'info');
    })();
  };

  const handleTriggerTakeScreenshot = () => {
    if (!isExtensionContext()) {
      showToast('Take Screenshot overlay requires running inside the browser extension.', 'error');
      return;
    }
    const permission = requestAllUrlsPermissionSync();
    void (async () => {
      try {
        const granted = await permission;
        if (!granted) {
          showToast('Site access permission is required to launch the screenshot overlay.', 'error');
          return;
        }
        const api = getExtensionApi();
        const tab = await getActiveTab();
        if (!api || tab?.id === undefined) {
          showToast('No active tab found.', 'error');
          return;
        }
        if (isRestrictedUrl(tab.url)) {
          showToast('Cannot launch screenshot overlay on restricted browser pages.', 'error');
          return;
        }
        await api.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['take-screenshot.js'],
        });
        showToast('Take Screenshot overlay active on page', 'info');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to launch Take Screenshot overlay.',
          'error',
        );
      }
    })();
  };

  const handleOpenInJson = useCallback(
    (jsonText: string) => {
      setJsonInput(jsonText);
      setActiveTool('json');
      showToast('Opened payload in JSON Formatter', 'info');
    },
    [setJsonInput, setActiveTool, showToast],
  );

  const handleOpenInJwt = useCallback(
    (token: string) => {
      setJwtInput(token);
      setActiveTool('jwt');
      showToast('Opened token in JWT Decoder', 'info');
    },
    [setJwtInput, setActiveTool, showToast],
  );

  return (
    <div className="devside-shell flex h-screen w-full flex-col overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Compact Header */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-2.5 py-2 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-cyan-500 to-indigo-600 font-mono text-xs font-bold text-white shadow-sm">
            &gt;_
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-xs font-bold tracking-tight text-slate-900 dark:text-slate-100">
              DevSide
            </h1>
            <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
              {currentMeta.title}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            title="Command Palette (Ctrl+K)"
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            <Command className="h-3 w-3" />
            <span className="font-mono text-[10px]">Ctrl+K</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="rounded-md border border-slate-300 bg-slate-50 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Categorized 2-Row Nav */}
      <ToolNav activeTool={activeTool} onSelect={setActiveTool} />

      {/* Main Tool Workspace */}
      <main className="dev-scroll min-w-0 flex-1 overflow-y-auto overflow-x-hidden p-2.5">
        {activeTool === 'json' && (
          <JsonTool value={jsonInput} onChange={setJsonInput} onToast={showToast} />
        )}
        {activeTool === 'jwt' && (
          <JwtTool value={jwtInput} onChange={setJwtInput} onToast={showToast} />
        )}
        {activeTool === 'regex' && (
          <RegexTool state={regexState} onChange={setRegexState} onToast={showToast} />
        )}
        {activeTool === 'diff' && <DiffTool state={diffState} onChange={setDiffState} />}
        {activeTool === 'api' && (
          <ApiTesterTool
            externalCurlText={externalCurl}
            onConsumeExternalCurl={consumeExternalCurl}
            onOpenInJson={handleOpenInJson}
            onOpenInJwt={handleOpenInJwt}
            onToast={showToast}
          />
        )}
        {activeTool === 'storage' && (
          <StorageTool onOpenInJson={handleOpenInJson} onToast={showToast} />
        )}
        {activeTool === 'url' && (
          <UrlTool value={urlInput} onChange={setUrlInput} onToast={showToast} />
        )}
        {activeTool === 'color' && (
          <ColorInspectorTool
            colorHex={colorHex}
            history={colorHistory}
            onSelectColor={handleSelectColor}
            inspectingExternalTrigger={inspectTrigger}
            onConsumeExternalTrigger={consumeInspectTrigger}
            onToast={showToast}
          />
        )}
        {activeTool === 'screenshot' && (
          <ScreenshotTool
            externalModeTrigger={shotTrigger}
            onConsumeExternalTrigger={consumeShotTrigger}
            onToast={showToast}
          />
        )}
        {activeTool === 'audit' && (
          <AuditTool
            externalRunTrigger={auditTrigger}
            onConsumeExternalRun={consumeAuditTrigger}
            onToast={showToast}
          />
        )}
        {activeTool === 'layout' && (
          <LayoutTool
            externalOutlineToggleTrigger={outlineTrigger}
            onConsumeExternalToggle={consumeOutlineTrigger}
            onToast={showToast}
          />
        )}
        {activeTool === 'meta' && <MetaPreviewTool onToast={showToast} />}
        {activeTool === 'encoders' && (
          <EncodersTool input={encoderInput} onChange={setEncoderInput} onToast={showToast} />
        )}
        {activeTool === 'timestamp' && (
          <TimestampTool state={timeState} onChange={setTimeState} onToast={showToast} />
        )}
        {activeTool === 'generators' && <GeneratorsTool onToast={showToast} />}
        {activeTool === 'notes' && <ScratchpadTool onToast={showToast} />}
      </main>

      {/* Minimal Privacy Footer */}
      <footer className="flex shrink-0 items-center justify-between border-t border-slate-200 bg-white px-2.5 py-1 text-[10px] text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <Shield className="h-3 w-3 text-emerald-500" /> Local-First · Zero Telemetry
        </span>
        <span className="font-mono">Ctrl+K · Alt+1–9</span>
      </footer>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelectTool={setActiveTool}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onTriggerInspect={handleTriggerInspect}
        onTriggerTakeScreenshot={handleTriggerTakeScreenshot}
        onTriggerVisibleShot={() => {
          // Request access while the palette click still counts as a user
          // gesture, then hand the promise to the screenshot tool.
          const permission = requestAllUrlsPermissionSync();
          setActiveTool('screenshot');
          setShotTrigger({ mode: 'visible', nonce: Date.now(), permission });
        }}
        onTriggerFullPageShot={() => {
          const permission = requestAllUrlsPermissionSync();
          setActiveTool('screenshot');
          setShotTrigger({ mode: 'fullpage', nonce: Date.now(), permission });
        }}
        onTriggerAudit={() => {
          const permission = requestAllUrlsPermissionSync();
          setActiveTool('audit');
          setAuditTrigger({ nonce: Date.now(), permission });
        }}
        onTriggerOutlines={() => {
          const permission = requestAllUrlsPermissionSync();
          setActiveTool('layout');
          setOutlineTrigger({ nonce: Date.now(), permission });
        }}
      />

      <Toast toast={toast} />
    </div>
  );
}
