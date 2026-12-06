import {
  Braces,
  KeyRound,
  Regex,
  Pipette,
  Binary,
  Clock,
  Link2,
  Fingerprint,
  GitCompare,
  Camera,
  Gauge,
  Send,
  Database,
  Grid,
  Share2,
  StickyNote,
  type LucideIcon,
} from 'lucide-react';
import type { ToolCategory, ToolId } from '../utils/detect';

export interface ToolMeta {
  id: ToolId;
  category: ToolCategory;
  shortLabel: string;
  title: string;
  shortcut?: string;
  keywords: string;
  icon: LucideIcon;
}

export const CATEGORIES: Array<{ id: ToolCategory; label: string }> = [
  { id: 'data', label: 'Data' },
  { id: 'web', label: 'Web' },
  { id: 'inspect', label: 'Inspect' },
  { id: 'utils', label: 'Utils' },
];

export const TOOLS: ToolMeta[] = [
  // DATA (4)
  {
    id: 'json',
    category: 'data',
    shortLabel: 'JSON',
    title: 'JSON Formatter & Tree',
    shortcut: 'Alt+1',
    keywords: 'json format minify validate tree search lint',
    icon: Braces,
  },
  {
    id: 'jwt',
    category: 'data',
    shortLabel: 'JWT',
    title: 'JWT Decoder',
    shortcut: 'Alt+2',
    keywords: 'jwt token bearer claims exp iat nbf auth',
    icon: KeyRound,
  },
  {
    id: 'regex',
    category: 'data',
    shortLabel: 'Regex',
    title: 'Regex Tester',
    shortcut: 'Alt+3',
    keywords: 'regex regexp pattern match capture group preset worker',
    icon: Regex,
  },
  {
    id: 'diff',
    category: 'data',
    shortLabel: 'Diff',
    title: 'Text & JSON Diff',
    keywords: 'diff compare text json changes patch unified',
    icon: GitCompare,
  },

  // WEB (3)
  {
    id: 'api',
    category: 'web',
    shortLabel: 'API',
    title: 'API Tester',
    shortcut: 'Alt+7',
    keywords: 'api rest http fetch postman curl headers auth json request',
    icon: Send,
  },
  {
    id: 'storage',
    category: 'web',
    shortLabel: 'Storage',
    title: 'Page Storage & Cookies',
    shortcut: 'Alt+8',
    keywords: 'localstorage sessionstorage cookies storage inspect edit clear',
    icon: Database,
  },
  {
    id: 'url',
    category: 'web',
    shortLabel: 'URL',
    title: 'URL & Query Inspector',
    shortcut: 'Alt+9',
    keywords: 'url query params search string parse tab',
    icon: Link2,
  },

  // INSPECT (5)
  {
    id: 'color',
    category: 'inspect',
    shortLabel: 'Color',
    title: 'Color & Font Inspector',
    shortcut: 'Alt+4',
    keywords: 'color eyedropper hex rgb hsl wcag contrast font inspect css',
    icon: Pipette,
  },
  {
    id: 'screenshot',
    category: 'inspect',
    shortLabel: 'Shot',
    title: 'Screenshot Studio',
    shortcut: 'Alt+5',
    keywords: 'screenshot full page capture region blur redact annotate png webp',
    icon: Camera,
  },
  {
    id: 'audit',
    category: 'inspect',
    shortLabel: 'Audit',
    title: 'Lighthouse Page Audit',
    shortcut: 'Alt+6',
    keywords: 'lighthouse audit performance cwv lcp cls accessibility seo best practices',
    icon: Gauge,
  },
  {
    id: 'layout',
    category: 'inspect',
    shortLabel: 'Layout',
    title: 'CSS Layout & Spacing',
    keywords: 'css outlines pesticide overflow ruler spacing breakpoint tailwind viewport',
    icon: Grid,
  },
  {
    id: 'meta',
    category: 'inspect',
    shortLabel: 'Meta',
    title: 'Meta & Social Preview',
    keywords: 'meta og opengraph twitter card google serp linkedin slack seo preview',
    icon: Share2,
  },

  // UTILS (4)
  {
    id: 'encoders',
    category: 'utils',
    shortLabel: 'Encode',
    title: 'Encoders & Hashing',
    keywords: 'base64 url html entity sha256 sha512 sha1 hash encode decode',
    icon: Binary,
  },
  {
    id: 'timestamp',
    category: 'utils',
    shortLabel: 'Time',
    title: 'Timestamp & Cron',
    keywords: 'unix epoch timestamp iso utc date cron schedule',
    icon: Clock,
  },
  {
    id: 'generators',
    category: 'utils',
    shortLabel: 'IDs',
    title: 'ID & Secret Generator',
    keywords: 'uuid ulid nanoid password secret hex token crypto',
    icon: Fingerprint,
  },
  {
    id: 'notes',
    category: 'utils',
    shortLabel: 'Notes',
    title: 'Dev Scratchpad',
    keywords: 'notes markdown scratchpad snippets todo code memo',
    icon: StickyNote,
  },
];

export const SHORTCUT_TOOLS: ToolId[] = [
  'json',
  'jwt',
  'regex',
  'color',
  'screenshot',
  'audit',
  'api',
  'storage',
  'url',
];

interface ToolNavProps {
  activeTool: ToolId;
  onSelect: (id: ToolId) => void;
}

export function ToolNav({ activeTool, onSelect }: ToolNavProps) {
  const activeMeta = TOOLS.find((t) => t.id === activeTool) ?? TOOLS[0];
  const activeCategory = activeMeta.category;
  const categoryTools = TOOLS.filter((t) => t.category === activeCategory);

  const handleSelectCategory = (catId: ToolCategory) => {
    if (catId === activeCategory) return;
    const first = TOOLS.find((t) => t.category === catId);
    if (first) onSelect(first.id);
  };

  return (
    <nav
      aria-label="Developer tools"
      className="flex flex-col gap-1 border-b border-slate-200 bg-slate-100/90 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900/90"
    >
      {/* Row 1: 4 Categories */}
      <div className="grid grid-cols-4 gap-1 rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-950/70">
        {CATEGORIES.map((cat) => {
          const isCurrent = cat.id === activeCategory;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleSelectCategory(cat.id)}
              className={`rounded-md py-1 text-[11px] font-semibold transition-colors ${
                isCurrent
                  ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Row 2: Tools inside the active category (3 to 5 items — always 1 clean row!) */}
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `repeat(${categoryTools.length}, minmax(0, 1fr))` }}
      >
        {categoryTools.map((tool) => {
          const Icon = tool.icon;
          const isActive = tool.id === activeTool;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => onSelect(tool.id)}
              title={tool.shortcut ? `${tool.title} (${tool.shortcut})` : tool.title}
              aria-current={isActive ? 'page' : undefined}
              className={`flex min-w-0 items-center justify-center gap-1 rounded-md px-1 py-1.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? 'bg-cyan-600 text-white shadow-sm dark:bg-cyan-500/20 dark:text-cyan-300 dark:ring-1 dark:ring-cyan-500/40'
                  : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{tool.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
