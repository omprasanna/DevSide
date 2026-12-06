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
  type LucideIcon,
} from 'lucide-react';
import type { ToolId } from '../utils/detect';

export interface ToolMeta {
  id: ToolId;
  shortLabel: string;
  title: string;
  shortcut: string;
  keywords: string;
  icon: LucideIcon;
}

export const TOOLS: ToolMeta[] = [
  {
    id: 'json',
    shortLabel: 'JSON',
    title: 'JSON Formatter & Tree',
    shortcut: 'Alt+1',
    keywords: 'json format minify validate tree search lint',
    icon: Braces,
  },
  {
    id: 'jwt',
    shortLabel: 'JWT',
    title: 'JWT Decoder',
    shortcut: 'Alt+2',
    keywords: 'jwt token bearer claims exp iat nbf auth',
    icon: KeyRound,
  },
  {
    id: 'regex',
    shortLabel: 'Regex',
    title: 'Regex Tester',
    shortcut: 'Alt+3',
    keywords: 'regex regexp pattern match capture group preset',
    icon: Regex,
  },
  {
    id: 'color',
    shortLabel: 'Color',
    title: 'Color & Font Inspector',
    shortcut: 'Alt+4',
    keywords: 'color eyedropper hex rgb hsl wcag contrast font inspect css',
    icon: Pipette,
  },
  {
    id: 'encoders',
    shortLabel: 'Encode',
    title: 'Encoders & Hashing',
    shortcut: 'Alt+5',
    keywords: 'base64 url html entity sha256 sha512 sha1 hash encode decode',
    icon: Binary,
  },
  {
    id: 'timestamp',
    shortLabel: 'Time',
    title: 'Timestamp & Cron',
    shortcut: 'Alt+6',
    keywords: 'unix epoch timestamp iso utc date cron schedule',
    icon: Clock,
  },
  {
    id: 'url',
    shortLabel: 'URL',
    title: 'URL & Query Inspector',
    shortcut: 'Alt+7',
    keywords: 'url query params search string parse tab',
    icon: Link2,
  },
  {
    id: 'generators',
    shortLabel: 'IDs',
    title: 'ID & Secret Generator',
    shortcut: 'Alt+8',
    keywords: 'uuid ulid nanoid password secret hex token crypto',
    icon: Fingerprint,
  },
  {
    id: 'diff',
    shortLabel: 'Diff',
    title: 'Text & JSON Diff',
    shortcut: 'Alt+9',
    keywords: 'diff compare text json changes patch',
    icon: GitCompare,
  },
];

interface ToolNavProps {
  activeTool: ToolId;
  onSelect: (id: ToolId) => void;
}

export function ToolNav({ activeTool, onSelect }: ToolNavProps) {
  return (
    <nav
      aria-label="Developer tools"
      className="tool-nav-grid border-b border-slate-200 bg-slate-100/80 px-2 py-1.5 dark:border-slate-800 dark:bg-slate-900/80"
    >
      {TOOLS.map((tool) => {
        const Icon = tool.icon;
        const isActive = tool.id === activeTool;
        return (
          <button
            key={tool.id}
            type="button"
            onClick={() => onSelect(tool.id)}
            title={`${tool.title} (${tool.shortcut})`}
            aria-current={isActive ? 'page' : undefined}
            className={`flex min-w-0 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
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
    </nav>
  );
}
