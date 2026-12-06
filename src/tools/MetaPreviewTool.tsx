import { useMemo, useState } from 'react';
import { Globe, AlertTriangle, Sparkles } from 'lucide-react';
import {
  EMPTY_META,
  generateMetaHtmlSnippet,
  resolveSocialCard,
  type PageMetaData,
} from '../utils/metaPreview';
import {
  getActiveTab,
  getExtensionApi,
  isExtensionContext,
  isRestrictedUrl,
  requestAllUrlsPermissionSync,
} from '../extension/browserApi';
import { CopyButton } from '../components/CopyButton';

interface MetaPreviewToolProps {
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

type PreviewPlatform = 'google' | 'twitter' | 'linkedin' | 'slack';

export function MetaPreviewTool({ onToast }: MetaPreviewToolProps) {
  const [meta, setMeta] = useState<PageMetaData>(EMPTY_META);
  const [platform, setPlatform] = useState<PreviewPlatform>('google');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const card = useMemo(() => resolveSocialCard(meta), [meta]);
  const snippet = useMemo(() => generateMetaHtmlSnippet(meta), [meta]);

  const handleReadPageMeta = () => {
    setError(null);
    if (!isExtensionContext()) {
      setError('Reading active tab meta tags requires Chrome, Edge, or Firefox.');
      return;
    }
    const permPromise = requestAllUrlsPermissionSync();
    setLoading(true);

    void (async () => {
      try {
        const granted = await permPromise;
        if (!granted) {
          setError('Site access permission is required to read meta tags from the active page.');
          return;
        }
        const api = getExtensionApi();
        const tab = await getActiveTab();
        if (!api || tab?.id === undefined) {
          setError('No active webpage tab found.');
          return;
        }
        if (isRestrictedUrl(tab.url)) {
          setError('Cannot read meta tags on restricted browser pages.');
          return;
        }

        const [{ result }] = await api.scripting.executeScript({
          target: { tabId: tab.id },
          func: (): PageMetaData => {
            const getMeta = (sel: string) =>
              document.querySelector(sel)?.getAttribute('content')?.trim() ?? '';
            const toAbs = (raw: string) => {
              if (!raw) return '';
              try {
                return new URL(raw, window.location.href).toString();
              } catch {
                return raw;
              }
            };
            const iconHref =
              document.querySelector('link[rel~="icon"]')?.getAttribute('href') ?? '';
            return {
              url: window.location.href,
              title: document.title || '',
              description: getMeta('meta[name="description" i]'),
              canonical: document.querySelector('link[rel="canonical" i]')?.getAttribute('href') ?? '',
              favicon: toAbs(iconHref),
              themeColor: getMeta('meta[name="theme-color" i]'),
              ogTitle: getMeta('meta[property="og:title"]'),
              ogDescription: getMeta('meta[property="og:description"]'),
              ogImage: toAbs(getMeta('meta[property="og:image"]')),
              ogSiteName: getMeta('meta[property="og:site_name"]'),
              twitterCard: getMeta('meta[name="twitter:card"]'),
              twitterTitle: getMeta('meta[name="twitter:title"]'),
              twitterDescription: getMeta('meta[name="twitter:description"]'),
              twitterImage: toAbs(getMeta('meta[name="twitter:image"]')),
            };
          },
        });

        if (result) {
          setMeta(result);
          onToast('Loaded page meta tags');
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to extract page metadata.');
      } finally {
        setLoading(false);
      }
    })();
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleReadPageMeta}
          disabled={loading}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
        >
          <Globe className="h-3.5 w-3.5" />
          {loading ? 'Reading Meta…' : 'Read Active Tab Meta'}
        </button>
        <CopyButton text={snippet} label="Copy HTML" onCopied={onToast} />
      </div>

      {error && (
        <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Platform Switcher */}
      <div className="grid grid-cols-4 gap-1 rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
        {(
          [
            ['google', 'Google'],
            ['twitter', 'X / Twitter'],
            ['linkedin', 'LinkedIn'],
            ['slack', 'Slack'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPlatform(id)}
            className={`rounded-md py-1 text-[11px] font-semibold ${
              platform === id
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Live Card Preview */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        {platform === 'google' && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {card.host[0]?.toUpperCase() ?? 'W'}
              </span>
              <div className="min-w-0">
                <div className="truncate font-medium text-slate-700 dark:text-slate-200">
                  {card.siteName}
                </div>
                <div className="truncate text-[10px] text-slate-500">{card.displayUrl}</div>
              </div>
            </div>
            <div className="line-clamp-2 text-sm font-medium text-blue-700 dark:text-blue-400">
              {card.googleTitle}
            </div>
            <div className="line-clamp-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {card.googleDescription}
            </div>
          </div>
        )}

        {platform === 'twitter' && (
          <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
            {card.socialImage ? (
              <img
                src={card.socialImage}
                alt="Social preview"
                className="h-36 w-full object-cover bg-slate-100 dark:bg-slate-950"
              />
            ) : (
              <div className="flex h-24 items-center justify-center bg-slate-100 text-[11px] text-slate-400 dark:bg-slate-950">
                No og:image / twitter:image
              </div>
            )}
            <div className="p-2.5">
              <div className="text-[10px] text-slate-500">{card.host}</div>
              <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                {card.socialTitle}
              </div>
              <div className="line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                {card.socialDescription}
              </div>
            </div>
          </div>
        )}

        {platform === 'linkedin' && (
          <div className="overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700">
            {card.socialImage ? (
              <img src={card.socialImage} alt="LinkedIn preview" className="h-36 w-full object-cover" />
            ) : (
              <div className="flex h-20 items-center justify-center bg-slate-100 text-[11px] text-slate-400 dark:bg-slate-950">
                Missing og:image (1200×627 recommended)
              </div>
            )}
            <div className="bg-slate-50 p-2.5 dark:bg-slate-800/80">
              <div className="line-clamp-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                {card.socialTitle}
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">{card.host}</div>
            </div>
          </div>
        )}

        {platform === 'slack' && (
          <div
            className="flex flex-col gap-1 border-l-4 pl-2.5"
            style={{ borderColor: meta.themeColor || '#06b6d4' }}
          >
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {card.siteName}
            </div>
            <div className="text-xs font-semibold text-cyan-700 dark:text-cyan-400">
              {card.socialTitle}
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-300">
              {card.socialDescription}
            </div>
            {card.socialImage && (
              <img
                src={card.socialImage}
                alt="Slack embed preview"
                className="mt-1 max-h-32 w-fit rounded border border-slate-200 object-cover dark:border-slate-700"
              />
            )}
          </div>
        )}
      </div>

      {/* Warnings */}
      {card.warnings.length > 0 && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-[11px] text-amber-800 dark:text-amber-200">
          <div className="mb-1 flex items-center gap-1 font-semibold">
            <Sparkles className="h-3.5 w-3.5" /> Recommendations
          </div>
          <ul className="list-disc space-y-0.5 pl-4">
            {card.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Live Override Editor */}
      <div className="flex flex-col gap-1.5 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          Live Tag Sandbox
        </div>
        <input
          type="text"
          value={meta.title}
          onChange={(e) => setMeta((m) => ({ ...m, title: e.target.value, ogTitle: e.target.value }))}
          placeholder="Page Title"
          className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
        />
        <textarea
          value={meta.description}
          onChange={(e) =>
            setMeta((m) => ({ ...m, description: e.target.value, ogDescription: e.target.value }))
          }
          rows={2}
          placeholder="Meta Description"
          className="rounded border border-slate-300 bg-slate-50 p-2 text-xs dark:border-slate-700 dark:bg-slate-950"
        />
        <input
          type="text"
          value={meta.ogImage}
          onChange={(e) => setMeta((m) => ({ ...m, ogImage: e.target.value }))}
          placeholder="https://example.com/og-image.png"
          className="rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
        />
      </div>
    </div>
  );
}
