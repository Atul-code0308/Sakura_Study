import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import type { InkPoint } from '../types';

export interface NativeStickerRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface NativeInkRectArgs {
  pageLeft: number;
  pageTop: number;
  pageWidth: number;
  pageHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  clipLeft: number;
  clipTop: number;
  clipWidth: number;
  clipHeight: number;
  visible?: boolean;
  stickers?: NativeStickerRect[];
}

export interface NativeInkConfigureArgs extends NativeInkRectArgs {
  enabled: boolean;
  pageId: string;
  tool: 'pen' | 'fountain' | 'highlighter';
  color: string;
  displayColor: string;
  size: number;
  stylusOnly: boolean;
}

export interface NativeStrokePayload {
  id: string;
  pageId: string;
  tool: 'pen' | 'fountain' | 'highlighter';
  color: string;
  size: number;
  points: InkPoint[];
}

export interface NativeEraserPayload {
  pageId: string;
  x: number;
  y: number;
  phase: 'start' | 'move' | 'end';
}

export interface NativeInkAvailability {
  available: boolean;
  engine: string;
  motionPrediction: boolean;
}

interface NativeInkPluginInterface {
  isAvailable(): Promise<NativeInkAvailability>;
  configure(args: NativeInkConfigureArgs): Promise<void>;
  updateRect(args: NativeInkRectArgs): Promise<void>;
  hide(): Promise<void>;
  ackStroke(args: { strokeId: string }): Promise<void>;
  addListener(
    eventName: 'strokeFinished',
    listener: (data: NativeStrokePayload) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'eraserEvent',
    listener: (data: NativeEraserPayload) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'stylusDetected',
    listener: () => void
  ): Promise<PluginListenerHandle>;
}

export const NativeInk = registerPlugin<NativeInkPluginInterface>('NativeInk');

export function isAndroidNativeRuntime(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}
