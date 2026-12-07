import { useEffect, useMemo, useRef, useState } from 'react';
import { Pipette, Crosshair, X, AlertTriangle, Palette } from 'lucide-react';
import { getColorFormats, parseCssColorToHex } from '../utils/color';
import {
  getActiveTab,
  getExtensionApi,
  isExtensionContext,
  isRestrictedUrl,
  requestAllUrlsPermissionSync,
  supportsNativeEyeDropper,
} from '../extension/browserApi';
import { startElementInspection } from '../extension/inspection';
import type { InspectedElementData, RuntimeMessage } from '../extension/types';
import { CopyButton } from '../components/CopyButton';

interface ColorInspectorToolProps {
  colorHex: string;
  history: string[];
  onSelectColor: (hex: string, pushHistory?: boolean) => void;
  inspectingExternalTrigger: number;
  /** Clears the one-shot external trigger so remounting the tool does not restart inspection. */
  onConsumeExternalTrigger: () => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function ColorInspectorTool({
  colorHex,
  history,
  onSelectColor,
  inspectingExternalTrigger,
  onConsumeExternalTrigger,
  onToast,
}: ColorInspectorToolProps) {
  const [inspecting, setInspecting] = useState(false);
  const [pixelPicking, setPixelPicking] = useState(false);
  const [inspected, setInspected] = useState<InspectedElementData | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [hexInput, setHexInput] = useState(colorHex);

  // Tracks the tab that currently has an injected overlay so we can stop it later,
  // even if the user has since switched to a different tab.
  const overlayTabIdRef = useRef<number | null>(null);
  const inspectingRef = useRef(false);
  const pixelPickingRef = useRef(false);

  const hasEyeDropper = supportsNativeEyeDropper();
  const formats = useMemo(() => getColorFormats(colorHex) ?? getColorFormats('#0ea5e9')!, [colorHex]);

  useEffect(() => {
    setHexInput(colorHex);
  }, [colorHex]);

  useEffect(() => {
    inspectingRef.current = inspecting;
  }, [inspecting]);

  useEffect(() => {
    pixelPickingRef.current = pixelPicking;
  }, [pixelPicking]);

  // Reflect when inspect mode was triggered externally (e.g., right-click context menu)
  useEffect(() => {
    if (inspectingExternalTrigger > 0) {
      setInspecting(true);
      setStatusError(null);
      // content.js was already injected (context menu or command palette).
      // Remember the owning tab so switching tools can still tear the overlay down.
      void (async () => {
        const tab = await getActiveTab();
        if (tab?.id !== undefined) overlayTabIdRef.current = tab.id;
      })();
      // One-shot: without this, remounting the tool later would fake an active
      // inspection session even though the page overlay is gone.
      onConsumeExternalTrigger();
    }
  }, [inspectingExternalTrigger, onConsumeExternalTrigger]);

  // Switching tools unmounts this component. If an overlay is still active on the
  // page it keeps swallowing clicks, so stop it here instead of waiting for Esc.
  useEffect(() => {
    return () => {
      const wasInspecting = inspectingRef.current;
      const wasPicking = pixelPickingRef.current;
      if (!wasInspecting && !wasPicking) return;
      void (async () => {
        const api = getExtensionApi();
        if (!api) return;
        // Fall back to the active tab when the overlay was started externally
        // before we managed to record its tab id.
        const tabId = overlayTabIdRef.current ?? (await getActiveTab())?.id;
        overlayTabIdRef.current = null;
        if (tabId === undefined) return;
        if (wasInspecting) {
          try {
            await api.tabs.sendMessage(tabId, {
              type: 'DEVSIDE_STOP_INSPECT',
            } satisfies RuntimeMessage);
          } catch {
            // Content script may already be detached
          }
        }
        if (wasPicking) {
          try {
            await api.tabs.sendMessage(tabId, {
              type: 'DEVSIDE_STOP_PIXEL_PICKER',
            } satisfies RuntimeMessage);
          } catch {
            // Pixel picker may already be detached
          }
        }
      })();
    };
  }, []);

  // Listen for messages coming back from injected content.js & pixel-picker.js
  useEffect(() => {
    const api = getExtensionApi();
    if (!api?.runtime?.onMessage) return;

    const listener = (message: RuntimeMessage) => {
      if (message?.type === 'DEVSIDE_ELEMENT_PICKED') {
        setInspected(message.payload);
        setInspecting(false);
        setStatusError(null);
        overlayTabIdRef.current = null;
        const parsedTextColor = parseCssColorToHex(message.payload.color);
        if (parsedTextColor) {
          onSelectColor(parsedTextColor, true);
        }
        onToast(`Inspected <${message.payload.tagName}>`, 'info');
      } else if (message?.type === 'DEVSIDE_INSPECT_CANCELLED') {
        setInspecting(false);
        overlayTabIdRef.current = null;
      } else if (message?.type === 'DEVSIDE_PIXEL_PICKED') {
        setPixelPicking(false);
        overlayTabIdRef.current = null;
        onSelectColor(message.hex, true);
        onToast(`Picked ${message.hex.toUpperCase()}`);
      } else if (message?.type === 'DEVSIDE_PIXEL_CANCELLED') {
        setPixelPicking(false);
        overlayTabIdRef.current = null;
      }
    };

    api.runtime.onMessage.addListener(listener);
    return () => api.runtime.onMessage.removeListener(listener);
  }, [onSelectColor, onToast]);

  const handleNativeEyeDropper = async () => {
    setStatusError(null);
    if (!window.EyeDropper) return;
    try {
      const dropper = new window.EyeDropper();
      const result = await dropper.open();
      onSelectColor(result.sRGBHex, true);
      onToast(`Picked ${result.sRGBHex.toUpperCase()}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setStatusError('Color picker was cancelled or unavailable.');
    }
  };

  /**
   * Firefox fallback: requests optional host permission synchronously in the click handler,
   * injects pixel-picker.js, captures visible tab via background script, and starts loupe.
   */
  const handleFirefoxPixelMagnifier = () => {
    setStatusError(null);

    if (pixelPicking) {
      setPixelPicking(false);
      void (async () => {
        const api = getExtensionApi();
        const tabId = overlayTabIdRef.current ?? (await getActiveTab())?.id;
        overlayTabIdRef.current = null;
        if (api && tabId !== undefined) {
          try {
            await api.tabs.sendMessage(tabId, {
              type: 'DEVSIDE_STOP_PIXEL_PICKER',
            } satisfies RuntimeMessage);
          } catch {
            // Content script may already be detached
          }
        }
      })();
      return;
    }

    if (!isExtensionContext()) {
      setStatusError('Page Pixel Magnifier requires running inside the browser extension.');
      return;
    }

    // Call permissions.request BEFORE any await to preserve the user gesture!
    const permPromise = requestAllUrlsPermissionSync();

    void (async () => {
      const granted = await permPromise;
      if (!granted) {
        setStatusError('Site access permission was declined. Grant access to sample page pixels.');
        return;
      }

      const api = getExtensionApi();
      const tab = await getActiveTab();
      if (!api || !tab?.id) {
        setStatusError('No active webpage tab found.');
        return;
      }
      if (isRestrictedUrl(tab.url)) {
        setStatusError('Cannot sample pixels on restricted browser pages (about:, chrome:, addons).');
        return;
      }

      try {
        const cap = (await api.runtime.sendMessage({
          type: 'DEVSIDE_CAPTURE_TAB',
          tabId: tab.id,
          windowId: tab.windowId,
        } satisfies RuntimeMessage)) as { ok: boolean; dataUrl?: string; error?: string };

        if (!cap?.ok || !cap.dataUrl) {
          setStatusError(cap?.error ?? 'Failed to capture visible tab.');
          return;
        }

        await api.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['pixel-picker.js'],
        });
        overlayTabIdRef.current = tab.id;
        await api.tabs.sendMessage(tab.id, {
          type: 'DEVSIDE_INIT_PIXEL_PICKER',
          dataUrl: cap.dataUrl,
        } satisfies RuntimeMessage);
        setPixelPicking(true);
      } catch (err) {
        // The overlay may already be injected and blocking the page, so tear it down.
        if (overlayTabIdRef.current === tab.id) {
          try {
            await api.tabs.sendMessage(tab.id, {
              type: 'DEVSIDE_STOP_PIXEL_PICKER',
            } satisfies RuntimeMessage);
          } catch {
            // Overlay may already be detached
          }
          overlayTabIdRef.current = null;
        }
        setStatusError(err instanceof Error ? err.message : 'Unable to start pixel picker.');
      }
    })();
  };

  const handleToggleInspect = () => {
    setStatusError(null);

    if (inspecting) {
      setInspecting(false);
      void (async () => {
        const api = getExtensionApi();
        const tabId = overlayTabIdRef.current ?? (await getActiveTab())?.id;
        overlayTabIdRef.current = null;
        if (api && tabId !== undefined) {
          try {
            await api.tabs.sendMessage(tabId, {
              type: 'DEVSIDE_STOP_INSPECT',
            } satisfies RuntimeMessage);
          } catch {
            // Content script may already be detached
          }
        }
      })();
      return;
    }

    // Preserve user gesture by requesting optional host permission synchronously first
    const permPromise = requestAllUrlsPermissionSync();

    void (async () => {
      const result = await startElementInspection(permPromise);
      if (!result.ok) {
        setStatusError(result.error);
        return;
      }
      overlayTabIdRef.current = result.tabId;
      setInspecting(true);
    })();
  };

  const gradeBadge = (grade: string) =>
    grade === 'AAA' || grade === 'AA'
      ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
      : grade === 'AA Large'
        ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
        : 'bg-rose-500/20 text-rose-700 dark:text-rose-300';

  return (
    <div className="flex flex-col gap-3">
      {/* Primary Actions */}
      <div className="grid grid-cols-2 gap-2">
        {hasEyeDropper ? (
          <button
            type="button"
            onClick={() => void handleNativeEyeDropper()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500"
          >
            <Pipette className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Pick Screen Color</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleFirefoxPixelMagnifier}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-white ${
              pixelPicking ? 'bg-amber-600 hover:bg-amber-500' : 'bg-cyan-600 hover:bg-cyan-500'
            }`}
          >
            <Pipette className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{pixelPicking ? 'Click Page…' : 'Page Pixel Picker'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleToggleInspect}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition-colors ${
            inspecting
              ? 'border-rose-500/50 bg-rose-600 text-white hover:bg-rose-500'
              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
          }`}
        >
          {inspecting ? (
            <>
              <X className="h-3.5 w-3.5 shrink-0" /> Cancel Inspect
            </>
          ) : (
            <>
              <Crosshair className="h-3.5 w-3.5 shrink-0" /> Inspect Element
            </>
          )}
        </button>
      </div>

      {inspecting && (
        <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-2 text-[11px] text-cyan-800 dark:text-cyan-200">
          Hover over any element on the active page and click to capture typography &amp; colors.
          Press <kbd className="rounded bg-slate-800 px-1 text-white">Esc</kbd> to cancel.
        </div>
      )}

      {statusError && (
        <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{statusError}</span>
        </div>
      )}

      {/* Swatch + Color Input + Formats */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <label
            title="Adjust color manually"
            className="relative h-12 w-12 shrink-0 cursor-pointer overflow-hidden rounded-lg border border-slate-300 shadow-inner dark:border-slate-700"
            style={{ backgroundColor: formats.hex }}
          >
            <input
              type="color"
              value={formats.hex}
              onChange={(e) => onSelectColor(e.target.value, false)}
              onBlur={(e) => onSelectColor(e.target.value, true)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              aria-label="Manual color picker"
            />
          </label>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <Palette className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={hexInput}
                onChange={(e) => {
                  setHexInput(e.target.value);
                  const parsed = parseCssColorToHex(e.target.value);
                  if (parsed) onSelectColor(parsed, false);
                }}
                onBlur={() => {
                  const parsed = parseCssColorToHex(hexInput);
                  if (parsed) onSelectColor(parsed, true);
                  else setHexInput(formats.hex);
                }}
                className="w-full min-w-0 rounded border border-slate-300 bg-slate-50 px-2 py-0.5 font-mono text-xs uppercase text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                aria-label="Hex or RGB color value"
              />
            </div>
            <span className="text-[10px] text-slate-500">
              {hasEyeDropper
                ? 'Click swatch to fine-tune or use Screen Picker'
                : 'Firefox mode: use Page Pixel Picker or color swatch'}
            </span>
          </div>
        </div>

        {/* HEX / RGB / HSL copy rows */}
        <div className="mt-2.5 flex flex-col gap-1.5">
          {[
            { label: 'HEX', val: formats.hex.toUpperCase() },
            { label: 'RGB', val: formats.rgbString },
            { label: 'HSL', val: formats.hslString },
          ].map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-800 dark:bg-slate-950/70"
            >
              <span className="text-[10px] font-semibold text-slate-500">{row.label}</span>
              <span className="min-w-0 flex-1 truncate text-right font-mono text-xs text-slate-900 dark:text-slate-100">
                {row.val}
              </span>
              <CopyButton text={row.val} compact onCopied={onToast} />
            </div>
          ))}
        </div>

        {/* WCAG Contrast Ratios */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5">
          <div className="flex flex-col gap-1 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <span>vs White</span>
              <span
                className={`rounded px-1.5 py-0.5 font-semibold ${gradeBadge(formats.contrastWhite.grade)}`}
              >
                {formats.contrastWhite.grade}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {formats.contrastWhite.formatted}
              </span>
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                style={{ backgroundColor: formats.hex }}
              >
                Aa
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-950">
            <div className="flex items-center justify-between text-[10px] text-slate-500">
              <span>vs Black</span>
              <span
                className={`rounded px-1.5 py-0.5 font-semibold ${gradeBadge(formats.contrastBlack.grade)}`}
              >
                {formats.contrastBlack.grade}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                {formats.contrastBlack.formatted}
              </span>
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-bold text-black"
                style={{ backgroundColor: formats.hex }}
              >
                Aa
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Persisted 12-Color History */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Recent Colors ({history.length}/12)
          </span>
        </div>
        {history.length === 0 ? (
          <p className="text-[11px] text-slate-500">Picked colors will be saved here locally.</p>
        ) : (
          <div className="grid grid-cols-6 gap-1.5">
            {history.map((hex) => (
              <button
                key={hex}
                type="button"
                title={hex.toUpperCase()}
                onClick={() => onSelectColor(hex, false)}
                className={`h-7 w-full rounded-md border transition-transform hover:scale-105 ${
                  hex.toLowerCase() === formats.hex.toLowerCase()
                    ? 'border-cyan-400 ring-2 ring-cyan-500/60'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
                style={{ backgroundColor: hex }}
                aria-label={`Select color ${hex}`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Inspected Page Element Result */}
      {inspected && (
        <div className="rounded-xl border border-cyan-500/40 bg-white p-2.5 dark:bg-slate-900">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="truncate font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">
              &lt;{inspected.tagName}
              {inspected.id ? `#${inspected.id}` : ''}
              {inspected.classList.length ? `.${inspected.classList.slice(0, 2).join('.')}` : ''}&gt;
            </span>
            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {inspected.width} × {inspected.height}px
            </span>
          </div>

          <dl className="flex flex-col gap-1.5 text-[11px]">
            {[
              { label: 'font-family', value: inspected.fontFamily },
              { label: 'font-size', value: inspected.fontSize },
              { label: 'font-weight', value: inspected.fontWeight },
              { label: 'line-height', value: inspected.lineHeight },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1 last:border-none dark:border-slate-800"
              >
                <dt className="shrink-0 font-mono text-slate-500">{item.label}</dt>
                <dd className="min-w-0 truncate font-mono text-slate-900 dark:text-slate-100" title={item.value}>
                  {item.value}
                </dd>
                <CopyButton text={`${item.label}: ${item.value};`} compact onCopied={onToast} />
              </div>
            ))}

            {[
              { label: 'color', value: inspected.color },
              { label: 'background', value: inspected.backgroundColor },
            ].map((item) => {
              const hexVal = parseCssColorToHex(item.value);
              const isTransparent = !hexVal && /rgba\([^)]*,\s*0(?:\.0+)?\s*\)|transparent/i.test(item.value);
              const displayValue = hexVal
                ? hexVal.toUpperCase()
                : isTransparent
                  ? 'transparent'
                  : item.value;
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1 last:border-none dark:border-slate-800"
                >
                  <dt className="shrink-0 font-mono text-slate-500">{item.label}</dt>
                  <dd className="flex min-w-0 items-center gap-1.5 truncate font-mono text-slate-900 dark:text-slate-100">
                    {hexVal && (
                      <button
                        type="button"
                        onClick={() => onSelectColor(hexVal, true)}
                        title="Load into color inspector"
                        className="h-3.5 w-3.5 shrink-0 rounded border border-slate-400"
                        style={{ backgroundColor: hexVal }}
                      />
                    )}
                    <span className={`truncate ${isTransparent ? 'italic text-slate-400' : ''}`}>
                      {displayValue}
                    </span>
                  </dd>
                  <CopyButton text={hexVal ?? displayValue} compact onCopied={onToast} />
                </div>
              );
            })}
          </dl>
        </div>
      )}
    </div>
  );
}
