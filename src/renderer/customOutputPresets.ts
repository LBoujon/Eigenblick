import type { CanvasBgId, RenderPresetId, RenderSettings, SphereQuality } from '../types';

const CUSTOM_OUTPUT_PRESETS_KEY = 'eigenblick.customOutputPresets.v1';

export interface CustomOutputPresetSnapshot {
  canvasBgId: CanvasBgId;
  canvasBgOverride: string | null;
  preset: RenderPresetId;
  atomScale: number;
  bondScale: number;
  outlineWidth: number;
  ambientIntensity: number;
  lightIntensity: number;
  showLabels: boolean;
  sphereQuality: SphereQuality;
  bondColorOverride?: string | null;
}

export interface CustomOutputPreset {
  id: string;
  name: string;
  snapshot: CustomOutputPresetSnapshot;
}

export function snapshotRenderSettings(settings: RenderSettings): CustomOutputPresetSnapshot {
  return {
    canvasBgId: settings.canvasBgId,
    canvasBgOverride: settings.canvasBgOverride,
    preset: settings.preset,
    atomScale: settings.atomScale,
    bondScale: settings.bondScale,
    outlineWidth: settings.outlineWidth,
    ambientIntensity: settings.ambientIntensity,
    lightIntensity: settings.lightIntensity,
    showLabels: settings.showLabels,
    sphereQuality: settings.sphereQuality,
    bondColorOverride: settings.bondColorOverride ?? null,
  };
}

export function loadCustomOutputPresets(): CustomOutputPreset[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_OUTPUT_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CustomOutputPreset =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.snapshot &&
        typeof item.snapshot === 'object'
    );
  } catch {
    return [];
  }
}

export function saveCustomOutputPresets(presets: CustomOutputPreset[]): void {
  try {
    window.localStorage.setItem(CUSTOM_OUTPUT_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore storage quota errors
  }
}
