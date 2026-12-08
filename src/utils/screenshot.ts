export interface FullPageSlice {
  scrollY: number;
  /** Destination Y coordinate on the stitched CSS-pixel canvas. */
  destY: number;
  /** Source Y offset inside the captured viewport frame (handles bottom overlap). */
  sourceY: number;
  /** Height of this slice in CSS pixels. */
  sliceHeight: number;
}

export interface FullPagePlan {
  slices: FullPageSlice[];
  totalHeight: number;
  truncated: boolean;
}

export const MAX_STITCH_CSS_HEIGHT = 16_000;

/**
 * Computes non-overlapping scroll positions and crop offsets for stitching a
 * full-page screenshot from sequential `captureVisibleTab` frames.
 */
export function computeFullPageSlices(
  scrollHeight: number,
  viewportHeight: number,
  maxHeight = MAX_STITCH_CSS_HEIGHT,
): FullPagePlan {
  const vh = Math.max(1, Math.floor(viewportHeight));
  const rawTotal = Math.max(vh, Math.ceil(scrollHeight));
  const truncated = rawTotal > maxHeight;
  const totalHeight = Math.min(rawTotal, maxHeight);

  if (totalHeight <= vh) {
    return {
      slices: [{ scrollY: 0, destY: 0, sourceY: 0, sliceHeight: totalHeight }],
      totalHeight,
      truncated,
    };
  }

  const slices: FullPageSlice[] = [];
  let y = 0;

  while (y < totalHeight) {
    const remaining = totalHeight - y;
    if (remaining >= vh) {
      slices.push({
        scrollY: y,
        destY: y,
        sourceY: 0,
        sliceHeight: vh,
      });
      y += vh;
    } else {
      // Browser clamps scrollY to maxScrollY = totalHeight - vh; crop bottom `remaining` px.
      const maxScrollY = Math.max(0, totalHeight - vh);
      const sourceY = vh - remaining;
      slices.push({
        scrollY: maxScrollY,
        destY: y,
        sourceY,
        sliceHeight: remaining,
      });
      break;
    }
  }

  return { slices, totalHeight, truncated };
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Converts a CSS-pixel viewport rect into clamped image-pixel crop bounds.
 */
export function clampCropRect(
  cssRect: PixelRect,
  viewport: { width: number; height: number },
  imageSize: { width: number; height: number },
): PixelRect {
  const scaleX = imageSize.width / Math.max(1, viewport.width);
  const scaleY = imageSize.height / Math.max(1, viewport.height);

  const rawX = Math.round(cssRect.x * scaleX);
  const rawY = Math.round(cssRect.y * scaleY);
  const rawW = Math.round(cssRect.width * scaleX);
  const rawH = Math.round(cssRect.height * scaleY);

  const x = Math.max(0, Math.min(imageSize.width - 1, rawX));
  const y = Math.max(0, Math.min(imageSize.height - 1, rawY));
  const width = Math.max(1, Math.min(imageSize.width - x, rawW));
  const height = Math.max(1, Math.min(imageSize.height - y, rawH));

  return { x, y, width, height };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type ResizeHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

/**
 * Applies a drag delta for moving or resizing a selection rectangle inside a
 * bounded viewport, enforcing a minimum 8x8 pixel size.
 */
export function applySelectionDrag(
  origin: PixelRect,
  handle: ResizeHandle,
  dx: number,
  dy: number,
  bounds: { width: number; height: number },
  minSize = 8,
): PixelRect {
  const maxW = Math.max(minSize, Math.floor(bounds.width));
  const maxH = Math.max(minSize, Math.floor(bounds.height));

  if (handle === 'move') {
    const w = Math.min(maxW, Math.max(minSize, origin.width));
    const h = Math.min(maxH, Math.max(minSize, origin.height));
    const x = Math.max(0, Math.min(maxW - w, origin.x + dx));
    const y = Math.max(0, Math.min(maxH - h, origin.y + dy));
    return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) };
  }

  let left = origin.x;
  let top = origin.y;
  let right = origin.x + origin.width;
  let bottom = origin.y + origin.height;

  if (handle.includes('w')) {
    left = Math.max(0, Math.min(right - minSize, origin.x + dx));
  }
  if (handle.includes('e')) {
    right = Math.min(maxW, Math.max(left + minSize, origin.x + origin.width + dx));
  }
  if (handle.includes('n')) {
    top = Math.max(0, Math.min(bottom - minSize, origin.y + dy));
  }
  if (handle.includes('s')) {
    bottom = Math.min(maxH, Math.max(top + minSize, origin.y + origin.height + dy));
  }

  return {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  };
}

/**
 * Decodes a base64 `data:<mime>;base64,...` URL into raw bytes + MIME type
 * without calling `fetch()` (safe inside MV3 background service workers).
 */
export function dataUrlToBlobBytes(dataUrl: string): { mime: string; bytes: Uint8Array } {
  const commaIdx = dataUrl.indexOf(',');
  if (!dataUrl.startsWith('data:') || commaIdx === -1) {
    throw new Error('Invalid data URL.');
  }
  const meta = dataUrl.slice(5, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  if (!/;base64$/i.test(meta)) {
    throw new Error('Data URL must be base64-encoded.');
  }
  const mime = meta.replace(/;base64$/i, '') || 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { mime, bytes };
}

/**
 * Computes scroll-and-crop slices for capturing an arbitrary vertical span of the
 * document (such as a manual multi-viewport drag selection).
 * Always clamps scroll positions to `[0, docHeight - viewportHeight]`.
 */
export function computeRegionSlices(
  regionY: number,
  regionHeight: number,
  viewportHeight: number,
  docHeight: number,
  maxHeight = MAX_STITCH_CSS_HEIGHT,
): FullPagePlan {
  const safeViewport = Math.max(1, Math.floor(viewportHeight));
  const safeDocHeight = Math.max(safeViewport, Math.floor(docHeight));
  const startY = Math.max(0, Math.min(Math.round(regionY), safeDocHeight - 1));
  const availableHeight = Math.max(1, safeDocHeight - startY);
  const requestedHeight = Math.max(1, Math.min(Math.round(regionHeight), availableHeight));
  const truncated = requestedHeight > maxHeight;
  const totalHeight = truncated ? maxHeight : requestedHeight;
  const maxScrollY = Math.max(0, safeDocHeight - safeViewport);

  const slices: FullPageSlice[] = [];
  let captured = 0;

  while (captured < totalHeight) {
    const docY = startY + captured;
    const rawScrollY = Math.min(docY, maxScrollY);
    const sourceY = docY - rawScrollY;
    const sliceHeight = Math.min(safeViewport - sourceY, totalHeight - captured);
    if (sliceHeight <= 0) break;
    slices.push({
      scrollY: rawScrollY,
      destY: captured,
      sourceY,
      sliceHeight,
    });
    captured += sliceHeight;
  }

  return { slices, totalHeight, truncated };
}

export interface ContainerSliceParams {
  regionY: number;
  regionHeight: number;
  viewportHeight: number;
  portTop: number;
  portBottom: number;
  maxScrollY: number;
  maxHeight?: number;
  /**
   * When true, `regionY` is measured from the scroller's content origin (0 =
   * top of the scrollable content) instead of viewport-anchored coordinates.
   */
  contentRelative?: boolean;
}

/**
 * Computes scroll-and-crop slices for either the root window (`portTop = 0`,
 * `portBottom = viewportHeight`) or an inner SPA scroll container whose visible
 * viewport band spans `[portTop, portBottom]` with `maxScrollY` scrollable pixels.
 */
export function computeContainerRegionSlices(params: ContainerSliceParams): FullPagePlan {
  const safeViewport = Math.max(1, Math.floor(params.viewportHeight));
  const safeMaxScroll = Math.max(0, Math.floor(params.maxScrollY));
  const totalContentHeight = safeViewport + safeMaxScroll;
  const maxHeight = params.maxHeight ?? MAX_STITCH_CSS_HEIGHT;

  const portTop = Math.max(0, Math.min(Math.floor(params.portTop), safeViewport - 1));
  const portBottom = Math.max(portTop + 1, Math.min(Math.floor(params.portBottom), safeViewport));

  const contentRelative = params.contentRelative === true;
  const startY = contentRelative
    ? Math.max(0, Math.round(params.regionY))
    : Math.max(0, Math.min(Math.round(params.regionY), totalContentHeight - 1));
  // Content-relative callers supply the real scrollable height, which can exceed
  // the viewport-derived content height, so don't clamp it against that bound.
  const availableHeight = contentRelative
    ? Math.max(1, Math.round(params.regionHeight))
    : Math.max(1, totalContentHeight - startY);
  const requestedHeight = Math.max(1, Math.min(Math.round(params.regionHeight), availableHeight));
  const truncated = requestedHeight > maxHeight;
  const totalHeight = truncated ? maxHeight : requestedHeight;

  const slices: FullPageSlice[] = [];
  let captured = 0;

  while (captured < totalHeight) {
    const contentY = startY + captured;
    const rawScrollY = contentRelative
      ? Math.max(0, Math.min(contentY, safeMaxScroll))
      : Math.max(0, Math.min(contentY - portTop, safeMaxScroll));
    const sourceY = contentRelative ? portTop + contentY - rawScrollY : contentY - rawScrollY;
    const sliceLimit = contentRelative
      ? portBottom
      : rawScrollY >= safeMaxScroll
        ? safeViewport
        : portBottom;
    const sliceHeight = Math.min(sliceLimit - sourceY, totalHeight - captured);
    if (sliceHeight <= 0) break;
    slices.push({
      scrollY: rawScrollY,
      destY: captured,
      sourceY,
      sliceHeight,
    });
    captured += sliceHeight;
  }

  return { slices, totalHeight, truncated };
}

export interface BoxBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Returns true when an element lies strictly inside the top header band of a
 * scroll viewport `[portTop, portBottom]` so Slice 0 can preserve fixed headers
 * while hiding bottom/floating overlays.
 */
export function isTopHeaderBand(
  rect: { top: number; bottom: number },
  portTop: number,
  portBottom: number,
): boolean {
  const bandHeight = Math.min(180, Math.max(1, portBottom - portTop) * 0.28);
  return rect.top <= portTop + 48 && rect.bottom <= portTop + bandHeight;
}

/**
 * Returns true when two bounding boxes intersect by at least `minW × minH` px.
 */
export function rectsOverlapBy(a: BoxBounds, b: BoxBounds, minW = 16, minH = 12): boolean {
  const overlapW = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const overlapH = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return overlapW >= minW && overlapH >= minH;
}

/**
 * Generates deduplicated viewport sample coordinates inside
 * `[portLeft + 2, portRight - 2] × [portTop + 2, portBottom - 2]`, concentrated
 * near top headers, middle floating buttons, and bottom input/prompt bars.
 */
export function buildOverlaySamplePoints(
  portLeft: number,
  portTop: number,
  portRight: number,
  portBottom: number,
): Array<{ x: number; y: number }> {
  const width = portRight - portLeft;
  const height = portBottom - portTop;
  if (width < 4 || height < 4) return [];

  const minX = portLeft + 2;
  const maxX = portRight - 2;
  const minY = portTop + 2;
  const maxY = portBottom - 2;

  const spanX = Math.max(0, portRight - portLeft - 8);
  const xs = Array.from(
    new Set(
      [0.06, 0.2, 0.35, 0.5, 0.65, 0.8, 0.94].map((f) =>
        Math.round(Math.max(minX, Math.min(maxX, portLeft + 4 + spanX * f))),
      ),
    ),
  );

  const rawYs = [
    portTop + 10,
    portTop + 36,
    portTop + 72,
    portTop + 115,
    portTop + height * 0.35,
    portTop + height * 0.55,
    portBottom - 170,
    portBottom - 125,
    portBottom - 85,
    portBottom - 48,
    portBottom - 20,
    portBottom - 6,
  ];
  const ys = Array.from(
    new Set(rawYs.map((y) => Math.round(Math.max(minY, Math.min(maxY, y))))),
  );

  const points: Array<{ x: number; y: number }> = [];
  for (const y of ys) {
    for (const x of xs) {
      points.push({ x, y });
    }
  }
  return points;
}
