import { useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { t } from '../i18n';
import type { CustomOutputPreset } from '../renderer/customOutputPresets';
import { OUTPUT_PRESET_ORDER, OUTPUT_PRESETS, resolveCanvasBgHex } from '../renderer/presets';
import type { Lang, OutputPresetId } from '../types';

interface OutputPresetsGridProps {
  lang: Lang;
  gridClassName?: string;
  activeOutputPreset: OutputPresetId;
  onSelectOutputPreset: (id: OutputPresetId) => void;
  customPresets: CustomOutputPreset[];
  activeCustomPresetId: string | null;
  onSaveCustomPreset: (name: string) => void;
  onApplyCustomPreset: (id: string) => void;
  onDeleteCustomPreset: (id: string) => void;
}

export function OutputPresetsGrid({
  lang,
  gridClassName = 'preset-grid',
  activeOutputPreset,
  onSelectOutputPreset,
  customPresets,
  activeCustomPresetId,
  onSaveCustomPreset,
  onApplyCustomPreset,
  onDeleteCustomPreset,
}: OutputPresetsGridProps) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  const activeCustom = activeCustomPresetId
    ? customPresets.find((c) => c.id === activeCustomPresetId) ?? null
    : null;

  const handleSave = () => {
    onSaveCustomPreset(name);
    setName('');
  };

  return (
    <>
      <div className={gridClassName}>
        {OUTPUT_PRESET_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            className={`preset-btn ${!activeCustomPresetId && activeOutputPreset === id ? 'active' : ''}`}
            onClick={() => onSelectOutputPreset(id)}
          >
            {t(lang, OUTPUT_PRESETS[id].labelKey)}
          </button>
        ))}
        <button
          type="button"
          className={`preset-btn custom-preset-trigger ${open || activeCustomPresetId ? 'active' : ''}`}
          aria-expanded={open}
          title={
            customPresets.length > 0
              ? `${t(lang, 'myPresets')} (${customPresets.length})`
              : t(lang, 'myPresets')
          }
          onClick={() => setOpen((v) => !v)}
        >
          <span className="custom-preset-trigger-label">
            {activeCustom ? activeCustom.name : t(lang, 'myPresets')}
          </span>
          <ChevronDown size={13} strokeWidth={2.75} className={`custom-preset-caret ${open ? 'open' : ''}`} />
        </button>
      </div>
      {open && (
        <div className="custom-preset-panel">
          <div className="custom-preset-save">
            <input
              type="text"
              value={name}
              placeholder={t(lang, 'presetNamePlaceholder')}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave();
              }}
            />
            <button type="button" onClick={handleSave}>
              {t(lang, 'savePreset')}
            </button>
          </div>
          {customPresets.length === 0 ? (
            <div className="custom-preset-empty">{t(lang, 'noSavedPresets')}</div>
          ) : (
            <div className="custom-preset-list">
              {customPresets.map((cp) => (
                <div
                  key={cp.id}
                  className={`custom-preset-row ${activeCustomPresetId === cp.id ? 'active' : ''}`}
                >
                  <button
                    type="button"
                    className="custom-preset-apply"
                    onClick={() => {
                      onApplyCustomPreset(cp.id);
                      setOpen(false);
                    }}
                  >
                    <span
                      className="bg-dot"
                      style={{
                        background: resolveCanvasBgHex(cp.snapshot.canvasBgId, cp.snapshot.canvasBgOverride),
                      }}
                    />
                    <span>{cp.name}</span>
                  </button>
                  <button
                    type="button"
                    className="custom-preset-del"
                    title={t(lang, 'deletePreset')}
                    onClick={() => onDeleteCustomPreset(cp.id)}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
