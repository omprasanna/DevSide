import type { ToolId } from '../utils/detect';
import type { PageAuditSnapshot } from '../utils/audit';
import type { PixelRect } from '../utils/screenshot';

export interface InspectedElementData {
  tagName: string;
  id: string;
  classList: string[];
  fontFamily: string;
  fontSize: string;
  fontWeight: string;
  lineHeight: string;
  color: string;
  backgroundColor: string;
  width: number;
  height: number;
}

export interface PendingContextAction {
  type: 'selection' | 'inspect-element' | 'inspect-error';
  tool: ToolId;
  input?: string;
  reason: string;
  nonce: number;
}

/**
 * Trigger dispatched by the command palette. The permission promise is created
 * inside the palette click handler so the browser still sees a user gesture
 * when `permissions.request` runs; consumers should await it instead of
 * requesting access again from an effect.
 */
export interface ExternalTrigger {
  nonce: number;
  permission?: Promise<boolean>;
}

export interface LayoutDebuggerConfig {
  outlines: boolean;
  overflows: boolean;
  badge: boolean;
  ruler: boolean;
}

export interface OverflowCulprit {
  selector: string;
  overflowPx: number;
  width: number;
}

export interface LayoutMetricsPayload {
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  overflows: OverflowCulprit[];
}

export type RuntimeMessage =
  | { type: 'DEVSIDE_ELEMENT_PICKED'; payload: InspectedElementData }
  | { type: 'DEVSIDE_INSPECT_CANCELLED' }
  | { type: 'DEVSIDE_STOP_INSPECT' }
  | { type: 'DEVSIDE_PIXEL_PICKED'; hex: string }
  | { type: 'DEVSIDE_PIXEL_CANCELLED' }
  | { type: 'DEVSIDE_STOP_PIXEL_PICKER' }
  | { type: 'DEVSIDE_INIT_PIXEL_PICKER'; dataUrl: string }
  | { type: 'DEVSIDE_CAPTURE_TAB'; tabId?: number; windowId?: number }
  | { type: 'DEVSIDE_INIT_REGION_SELECT'; tabId: number }
  | {
      type: 'DEVSIDE_REGION_SELECTED';
      rect: PixelRect;
      viewport: { width: number; height: number };
      tabId?: number;
    }
  | { type: 'DEVSIDE_REGION_CANCELLED' }
  | { type: 'DEVSIDE_STOP_REGION_SELECT' }
  | { type: 'DEVSIDE_AUDIT_SNAPSHOT'; payload: PageAuditSnapshot }
  | { type: 'DEVSIDE_HIGHLIGHT_SELECTOR'; selector: string }
  | { type: 'DEVSIDE_LAYOUT_STATE'; config: LayoutDebuggerConfig }
  | { type: 'DEVSIDE_LAYOUT_METRICS'; payload: LayoutMetricsPayload }
  | { type: 'DEVSIDE_LAYOUT_RULER_STOPPED' }
  | { type: 'DEVSIDE_STOP_TAKE_SCREENSHOT' }
  | {
      type: 'DEVSIDE_OPEN_IN_EDITOR';
      dataUrl: string;
      width: number;
      height: number;
      title: string;
      url: string;
      mode: 'visible' | 'fullpage' | 'region';
    };
