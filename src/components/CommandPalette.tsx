import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Sun,
  Moon,
  Crosshair,
  Camera,
  Maximize2,
  Gauge,
  Grid,
  X,
} from 'lucide-react';
import { TOOLS } from './ToolNav';
import type { ToolId } from '../utils/detect';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectTool: (id: ToolId) => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onTriggerInspect: () => void;
  onTriggerTakeScreenshot: () => void;
  onTriggerVisibleShot: () => void;
  onTriggerFullPageShot: () => void;
  onTriggerAudit: () => void;
  onTriggerOutlines: () => void;
}

interface PaletteItem {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  run: () => void;
  icon: 'tool' | 'theme' | 'inspect' | 'shot-visible' | 'shot-full' | 'audit' | 'outlines';
  toolId?: ToolId;
}

export function CommandPalette({
  open,
  onClose,
  onSelectTool,
  theme,
  onToggleTheme,
  onTriggerInspect,
  onTriggerTakeScreenshot,
  onTriggerVisibleShot,
  onTriggerFullPageShot,
  onTriggerAudit,
  onTriggerOutlines,
}: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const items = useMemo<PaletteItem[]>(() => {
    const toolItems: PaletteItem[] = TOOLS.map((t) => ({
      id: `tool-${t.id}`,
      label: t.title,
      hint: t.shortcut ?? t.category,
      keywords: `${t.title} ${t.shortLabel} ${t.category} ${t.keywords}`,
      icon: 'tool',
      toolId: t.id,
      run: () => onSelectTool(t.id),
    }));

    return [
      {
        id: 'action-takescreenshot',
        label: 'Take Screenshot (Page Overlay)',
        hint: 'Alt+Shift+S',
        keywords: 'take screenshot firefox overlay full page visible region crop copy download',
        icon: 'shot-full',
        run: onTriggerTakeScreenshot,
      },
      {
        id: 'action-fullshot',
        label: 'Capture Full-Page Screenshot',
        hint: 'Action',
        keywords: 'screenshot full page capture scroll stitch save',
        icon: 'shot-full',
        run: onTriggerFullPageShot,
      },
      {
        id: 'action-visibleshot',
        label: 'Capture Visible Screenshot',
        hint: 'Action',
        keywords: 'screenshot visible screen capture png',
        icon: 'shot-visible',
        run: onTriggerVisibleShot,
      },
      {
        id: 'action-audit',
        label: 'Run Lighthouse Page Audit',
        hint: 'Action',
        keywords: 'lighthouse audit performance accessibility seo score',
        icon: 'audit',
        run: onTriggerAudit,
      },
      {
        id: 'action-inspect',
        label: 'Inspect Page Element',
        hint: 'Action',
        keywords: 'inspect element dom css font color page hover',
        icon: 'inspect',
        run: onTriggerInspect,
      },
      {
        id: 'action-outlines',
        label: 'Toggle CSS Layout Outlines',
        hint: 'Action',
        keywords: 'css outlines pesticide layout debug boxes',
        icon: 'outlines',
        run: onTriggerOutlines,
      },
      ...toolItems,
      {
        id: 'action-theme',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        hint: 'Theme',
        keywords: 'theme dark light mode appearance toggle',
        icon: 'theme',
        run: onToggleTheme,
      },
    ];
  }, [
    onSelectTool,
    onToggleTheme,
    onTriggerInspect,
    onTriggerTakeScreenshot,
    onTriggerVisibleShot,
    onTriggerFullPageShot,
    onTriggerAudit,
    onTriggerOutlines,
    theme,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setQuery('');
      dialog.showModal();
      window.requestAnimationFrame(() => inputRef.current?.focus());
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };

    const needsFallback = !('closedBy' in HTMLDialogElement.prototype);
    if (needsFallback) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (needsFallback) {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      }
    };
  }, [onClose]);

  const executeItem = (item: PaletteItem) => {
    dialogRef.current?.close();
    item.run();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="devside-cmd-title"
      className="devside-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <h1 id="devside-cmd-title" className="sr-only">
          DevSide Command Palette
        </h1>
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((i) =>
                  filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
                );
              } else if (e.key === 'Enter' && filtered[selectedIndex]) {
                e.preventDefault();
                executeItem(filtered[selectedIndex]);
              }
            }}
            placeholder="Jump to any of 16 tools or actions…"
            className="w-full min-w-0 bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close command palette"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <ul className="dev-scroll max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-xs text-slate-500">No matching commands</li>
          ) : (
            filtered.map((item, idx) => {
              const toolMeta = item.toolId ? TOOLS.find((t) => t.id === item.toolId) : null;
              const ToolIcon = toolMeta?.icon;
              const active = idx === selectedIndex;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => executeItem(item)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors ${
                      active
                        ? 'bg-cyan-600 text-white dark:bg-cyan-500/20 dark:text-cyan-200'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      {ToolIcon ? (
                        <ToolIcon className="h-3.5 w-3.5 shrink-0" />
                      ) : item.icon === 'inspect' ? (
                        <Crosshair className="h-3.5 w-3.5 shrink-0" />
                      ) : item.icon === 'shot-full' ? (
                        <Maximize2 className="h-3.5 w-3.5 shrink-0" />
                      ) : item.icon === 'shot-visible' ? (
                        <Camera className="h-3.5 w-3.5 shrink-0" />
                      ) : item.icon === 'audit' ? (
                        <Gauge className="h-3.5 w-3.5 shrink-0" />
                      ) : item.icon === 'outlines' ? (
                        <Grid className="h-3.5 w-3.5 shrink-0" />
                      ) : theme === 'dark' ? (
                        <Sun className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <Moon className="h-3.5 w-3.5 shrink-0" />
                      )}
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    <kbd
                      className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                        active
                          ? 'bg-white/20 text-white dark:bg-cyan-500/30 dark:text-cyan-100'
                          : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {item.hint}
                    </kbd>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </dialog>
  );
}
