import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Square,
  Pen,
  EyeOff,
  Type,
  Crop,
  Undo2,
  Redo2,
  Download,
  Copy,
  Check,
  Upload,
  ZoomIn,
  ZoomOut,
  Trash2,
} from 'lucide-react';
import { loadScreenshotFromDb } from '../utils/screenshotStore';

type EditorTool = 'arrow' | 'rect' | 'pen' | 'blur' | 'text' | 'crop';

type Annotation =
  | { kind: 'arrow'; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string; width: number }
  | { kind: 'pen'; points: Array<{ x: number; y: number }>; color: string; width: number }
  | { kind: 'blur'; x: number; y: number; w: number; h: number; blockSize: number }
  | { kind: 'text'; x: number; y: number; text: string; color: string; size: number };

const COLORS = ['#f43f5e', '#06b6d4', '#f59e0b', '#10b981', '#a855f7', '#ffffff', '#0f172a'];

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width: number,
): void {
  const headLen = Math.max(12, width * 4);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

/**
 * Irreversible mosaic pixelation baked directly onto canvas pixels for redacting
 * API keys, emails, and secrets before exporting.
 */
function applyPixelateBlur(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  blockSize: number,
): void {
  const rx = Math.max(0, Math.floor(w < 0 ? x + w : x));
  const ry = Math.max(0, Math.floor(h < 0 ? y + h : y));
  const rw = Math.min(ctx.canvas.width - rx, Math.ceil(Math.abs(w)));
  const rh = Math.min(ctx.canvas.height - ry, Math.ceil(Math.abs(h)));
  if (rw < 2 || rh < 2) return;

  const size = Math.max(6, Math.round(blockSize));
  const imgData = ctx.getImageData(rx, ry, rw, rh);
  const data = imgData.data;

  for (let by = 0; by < rh; by += size) {
    for (let bx = 0; bx < rw; bx += size) {
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      const maxY = Math.min(rh, by + size);
      const maxX = Math.min(rw, bx + size);

      for (let py = by; py < maxY; py++) {
        for (let px = bx; px < maxX; px++) {
          const idx = (py * rw + px) * 4;
          r += data[idx];
          g += data[idx + 1];
          b += data[idx + 2];
          count++;
        }
      }
      if (count === 0) continue;
      const ar = Math.round(r / count);
      const ag = Math.round(g / count);
      const ab = Math.round(b / count);

      for (let py = by; py < maxY; py++) {
        for (let px = bx; px < maxX; px++) {
          const idx = (py * rw + px) * 4;
          data[idx] = ar;
          data[idx + 1] = ag;
          data[idx + 2] = ab;
          data[idx + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(imgData, rx, ry);
}

function paintAnnotations(ctx: CanvasRenderingContext2D, list: Annotation[]): void {
  for (const ann of list) {
    if (ann.kind === 'blur') {
      applyPixelateBlur(ctx, ann.x, ann.y, ann.w, ann.h, ann.blockSize);
    } else if (ann.kind === 'rect') {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.width;
      ctx.strokeRect(ann.x, ann.y, ann.w, ann.h);
    } else if (ann.kind === 'arrow') {
      drawArrow(ctx, ann.x1, ann.y1, ann.x2, ann.y2, ann.color, ann.width);
    } else if (ann.kind === 'pen' && ann.points.length > 1) {
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = ann.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(ann.points[0].x, ann.points[0].y);
      for (let i = 1; i < ann.points.length; i++) {
        ctx.lineTo(ann.points[i].x, ann.points[i].y);
      }
      ctx.stroke();
    } else if (ann.kind === 'text') {
      ctx.font = `700 ${ann.size}px ui-sans-serif, system-ui, sans-serif`;
      const metrics = ctx.measureText(ann.text);
      const pad = 6;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(ann.x - pad, ann.y - ann.size, metrics.width + pad * 2, ann.size + pad * 1.4);
      ctx.fillStyle = ann.color;
      ctx.fillText(ann.text, ann.x, ann.y);
    }
  }
}

export function EditorApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseImageRef = useRef<HTMLImageElement | null>(null);

  const [title, setTitle] = useState('Screenshot');
  const [imgSize, setImgSize] = useState<{ width: number; height: number } | null>(null);
  const [tool, setTool] = useState<EditorTool>('arrow');
  const [color, setColor] = useState('#f43f5e');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [zoomMode, setZoomMode] = useState<'fit' | 'actual'>('fit');
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [redoStack, setRedoStack] = useState<Annotation[]>([]);
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [cropRect, setCropRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const draggingRef = useRef(false);
  const startPtRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const loadBlobIntoCanvas = useCallback((blob: Blob, label: string) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      baseImageRef.current = img;
      setTitle(label);
      setImgSize({ width: img.naturalWidth, height: img.naturalHeight });
      setAnnotations([]);
      setRedoStack([]);
      setCropRect(null);
    };
    img.src = url;
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const stored = await loadScreenshotFromDb('latest');
        if (stored?.blob) {
          loadBlobIntoCanvas(stored.blob, stored.title || 'Screenshot');
        }
      } catch {
        setStatus('Open a screenshot from DevSide or upload an image file below.');
      }
    })();
  }, [loadBlobIntoCanvas]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const img = baseImageRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const list = draft ? [...annotations, draft] : annotations;
    paintAnnotations(ctx, list);

    if (cropRect && Math.abs(cropRect.w) > 4 && Math.abs(cropRect.h) > 4) {
      const rx = cropRect.w < 0 ? cropRect.x + cropRect.w : cropRect.x;
      const ry = cropRect.h < 0 ? cropRect.y + cropRect.h : cropRect.y;
      const rw = Math.abs(cropRect.w);
      const rh = Math.abs(cropRect.h);
      ctx.save();
      ctx.fillStyle = 'rgba(2, 6, 23, 0.5)';
      ctx.fillRect(0, 0, canvas.width, ry);
      ctx.fillRect(0, ry + rh, canvas.width, canvas.height - (ry + rh));
      ctx.fillRect(0, ry, rx, rh);
      ctx.fillRect(rx + rw, ry, canvas.width - (rx + rw), rh);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.restore();
    }
  }, [annotations, draft, cropRect]);

  useEffect(() => {
    redraw();
  }, [redraw, imgSize]);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / Math.max(1, rect.width);
    const sy = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * sx,
      y: (e.clientY - rect.top) * sy,
    };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || e.button !== 0) return;
    const pt = toCanvasCoords(e);

    if (tool === 'text') {
      const text = window.prompt('Enter annotation label:');
      if (text && text.trim()) {
        setAnnotations((prev) => [
          ...prev,
          { kind: 'text', x: pt.x, y: pt.y, text: text.trim(), color, size: Math.max(18, strokeWidth * 5) },
        ]);
        setRedoStack([]);
      }
      return;
    }

    canvasRef.current.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    startPtRef.current = pt;

    if (tool === 'crop') {
      setCropRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
    } else if (tool === 'pen') {
      setDraft({ kind: 'pen', points: [pt], color, width: strokeWidth });
    } else if (tool === 'arrow') {
      setDraft({ kind: 'arrow', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, color, width: strokeWidth });
    } else if (tool === 'rect') {
      setDraft({ kind: 'rect', x: pt.x, y: pt.y, w: 0, h: 0, color, width: strokeWidth });
    } else if (tool === 'blur') {
      setDraft({ kind: 'blur', x: pt.x, y: pt.y, w: 0, h: 0, blockSize: Math.max(10, strokeWidth * 3) });
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draggingRef.current) return;
    const pt = toCanvasCoords(e);
    const s = startPtRef.current;

    if (tool === 'crop') {
      setCropRect({ x: s.x, y: s.y, w: pt.x - s.x, h: pt.y - s.y });
      return;
    }

    setDraft((prev) => {
      if (!prev) return null;
      if (prev.kind === 'pen') return { ...prev, points: [...prev.points, pt] };
      if (prev.kind === 'arrow') return { ...prev, x2: pt.x, y2: pt.y };
      if (prev.kind === 'rect') return { ...prev, w: pt.x - s.x, h: pt.y - s.y };
      if (prev.kind === 'blur') return { ...prev, w: pt.x - s.x, h: pt.y - s.y };
      return prev;
    });
  };

  const onPointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (draft) {
      setAnnotations((prev) => [...prev, draft]);
      setRedoStack([]);
      setDraft(null);
    }
  };

  const applyCrop = () => {
    const canvas = canvasRef.current;
    const img = baseImageRef.current;
    if (!canvas || !img || !cropRect) return;
    // Clamp both drag endpoints independently, so a selection that starts or
    // ends outside the canvas cannot produce a crop larger than the image.
    const x1 = Math.max(0, Math.min(canvas.width, Math.round(cropRect.x)));
    const x2 = Math.max(0, Math.min(canvas.width, Math.round(cropRect.x + cropRect.w)));
    const y1 = Math.max(0, Math.min(canvas.height, Math.round(cropRect.y)));
    const y2 = Math.max(0, Math.min(canvas.height, Math.round(cropRect.y + cropRect.h)));
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);
    if (rw < 10 || rh < 10) return;

    // Flatten the un-cropped scene (base image + annotations, no crop shading)
    // into an off-screen canvas, then crop that. This avoids racing the canvas
    // redraw and accidentally baking the crop overlay into the output.
    const scene = document.createElement('canvas');
    scene.width = canvas.width;
    scene.height = canvas.height;
    const sceneCtx = scene.getContext('2d', { willReadFrequently: true });
    if (!sceneCtx) return;
    sceneCtx.drawImage(img, 0, 0);
    paintAnnotations(sceneCtx, annotations);

    const temp = document.createElement('canvas');
    temp.width = rw;
    temp.height = rh;
    temp.getContext('2d')?.drawImage(scene, rx, ry, rw, rh, 0, 0, rw, rh);
    temp.toBlob((blob) => {
      if (blob) loadBlobIntoCanvas(blob, title);
    }, 'image/png');
  };

  const exportBlob = (mime: 'image/png' | 'image/webp'): Promise<Blob> =>
    new Promise((resolve, reject) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        reject(new Error('No image loaded'));
        return;
      }
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Export failed'))),
        mime,
        mime === 'image/webp' ? 0.92 : undefined,
      );
    });

  const handleCopy = async () => {
    try {
      const blob = await exportBlob('image/png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true);
      setStatus('Copied annotated PNG to clipboard!');
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setStatus('Clipboard image copy unavailable — use Download PNG instead.');
    }
  };

  const handleDownload = async (ext: 'png' | 'webp') => {
    const blob = await exportBlob(ext === 'png' ? 'image/png' : 'image/webp');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `devside-annotated.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Downloaded devside-annotated.${ext}`);
  };

  const handleUndo = () => {
    if (annotations.length === 0) return;
    const last = annotations[annotations.length - 1];
    setAnnotations(annotations.slice(0, -1));
    setRedoStack((r) => [...r, last]);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const last = redoStack[redoStack.length - 1];
    setRedoStack(redoStack.slice(0, -1));
    setAnnotations((a) => [...a, last]);
  };

  return (
    <div className="flex h-screen flex-col bg-slate-950 text-slate-100">
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-cyan-500 to-indigo-600 font-mono text-xs font-bold text-white">
            &gt;_
          </div>
          <div>
            <h1 className="text-sm font-bold leading-tight">DevSide Screenshot Studio</h1>
            <p className="text-[11px] text-slate-400">
              {title} {imgSize ? `· ${imgSize.width} × ${imgSize.height}px` : ''}
            </p>
          </div>
        </div>

        {/* Drawing Tools */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1">
          {(
            [
              ['arrow', 'Arrow', ArrowUpRight],
              ['rect', 'Box', Square],
              ['pen', 'Pen', Pen],
              ['blur', 'Blur / Redact', EyeOff],
              ['text', 'Text', Type],
              ['crop', 'Crop', Crop],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTool(id);
                if (id !== 'crop') setCropRect(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                tool === id
                  ? 'bg-cyan-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Colors, Stroke, Undo/Redo, Export */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                aria-label={`Color ${c}`}
                className={`h-5 w-5 rounded-full border ${
                  color === c ? 'scale-110 border-white ring-2 ring-cyan-400' : 'border-slate-600'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <span>Size</span>
            <input
              type="range"
              min={2}
              max={12}
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              className="w-16 accent-cyan-500"
            />
          </label>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={annotations.length === 0}
              title="Undo"
              className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo"
              className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              <Redo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setAnnotations([]);
                setRedoStack([]);
              }}
              disabled={annotations.length === 0}
              title="Clear annotations"
              className="rounded-md border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-rose-400 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setZoomMode((z) => (z === 'fit' ? 'actual' : 'fit'))}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
          >
            {zoomMode === 'fit' ? <ZoomIn className="h-3.5 w-3.5" /> : <ZoomOut className="h-3.5 w-3.5" />}
            {zoomMode === 'fit' ? '100%' : 'Fit'}
          </button>

          {cropRect && Math.abs(cropRect.w) > 10 && Math.abs(cropRect.h) > 10 && (
            <button
              type="button"
              onClick={applyCrop}
              className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Apply Crop
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!imgSize}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700 disabled:opacity-40"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied!' : 'Copy PNG'}
          </button>

          <button
            type="button"
            onClick={() => void handleDownload('png')}
            disabled={!imgSize}
            className="inline-flex items-center gap-1 rounded-md bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            PNG
          </button>

          <button
            type="button"
            onClick={() => void handleDownload('webp')}
            disabled={!imgSize}
            className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25 disabled:opacity-40"
          >
            WebP
          </button>
        </div>
      </header>

      {status && (
        <div className="border-b border-slate-800 bg-slate-900/80 px-4 py-1.5 text-xs text-cyan-300">
          {status}
        </div>
      )}

      {/* Canvas Workspace */}
      <main className="dev-scroll flex flex-1 items-start justify-center overflow-auto p-6">
        {imgSize ? (
          <canvas
            ref={canvasRef}
            width={imgSize.width}
            height={imgSize.height}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            className={`cursor-crosshair rounded-lg border border-slate-700 shadow-2xl ${
              zoomMode === 'fit' ? 'max-h-[calc(100vh-130px)] max-w-full object-contain' : ''
            }`}
          />
        ) : (
          <div className="mt-16 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-700 bg-slate-900/60 p-8 text-center">
            <p className="text-sm text-slate-300">No screenshot loaded yet.</p>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-cyan-600 px-4 py-2 text-xs font-semibold text-white hover:bg-cyan-500">
              <Upload className="h-4 w-4" />
              Open Image File
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) loadBlobIntoCanvas(file, file.name);
                }}
              />
            </label>
          </div>
        )}
      </main>
    </div>
  );
}
