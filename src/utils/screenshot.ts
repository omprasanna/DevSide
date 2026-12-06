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
