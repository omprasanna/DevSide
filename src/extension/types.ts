import type { ToolId } from '../utils/detect';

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

export type RuntimeMessage =
  | { type: 'DEVSIDE_ELEMENT_PICKED'; payload: InspectedElementData }
  | { type: 'DEVSIDE_INSPECT_CANCELLED' }
  | { type: 'DEVSIDE_STOP_INSPECT' }
  | { type: 'DEVSIDE_PIXEL_PICKED'; hex: string }
  | { type: 'DEVSIDE_PIXEL_CANCELLED' }
  | { type: 'DEVSIDE_STOP_PIXEL_PICKER' }
  | { type: 'DEVSIDE_INIT_PIXEL_PICKER'; dataUrl: string }
  | { type: 'DEVSIDE_CAPTURE_TAB' };
