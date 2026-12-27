"use client";

import { useState, useSyncExternalStore } from "react";
import {
  clearAiSettings,
  getAiSettingsRawSnapshot,
  getAiSettingsServerSnapshot,
  parseAiSettings,
  PROVIDER_CATALOG,
  saveAiSettings,
  subscribeAiSettings,
  type AiProviderId,
  type AiProviderSettings,
} from "@/lib/aiSettings";

interface AiProviderSettingsPanelProps {
  onChange?: (settings: AiProviderSettings) => void;
}

export function AiProviderSettingsPanel({ onChange }: AiProviderSettingsPanelProps) {
  const [open, setOpen] = useState(false);
  const raw = useSyncExternalStore(
    subscribeAiSettings,
    getAiSettingsRawSnapshot,
    getAiSettingsServerSnapshot,
  );
  const settings = parseAiSettings(raw);
  const meta = PROVIDER_CATALOG[settings.provider];

  const update = (next: AiProviderSettings) => {
    saveAiSettings(next);
    onChange?.(next);
  };

  const handleProviderChange = (provider: AiProviderId) => {
    update({
      provider,
      model: PROVIDER_CATALOG[provider].defaultModel,
      apiKey: settings.apiKey,
    });
  };

  return (
    <div data-ui className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[14px] text-[var(--muted)]">
          Active model: <strong className="font-medium text-[var(--ink)]">{meta.label}</strong>
          {settings.apiKey.trim() ? " (custom key set)" : " (server default)"}
        </span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="ui-btn-ghost px-3 py-1 text-[14px] font-medium"
        >
          {open ? "Hide key settings" : "API key & model"}
        </button>
      </div>

      {open ? (
        <div data-ui className="ui-panel flex flex-col gap-3 p-4">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(PROVIDER_CATALOG) as AiProviderId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => handleProviderChange(id)}
                className={`px-3 py-1.5 text-[14px] font-medium ${
                  settings.provider === id ? "ui-btn" : "ui-btn-ghost"
                }`}
              >
                {PROVIDER_CATALOG[id].label}
              </button>
            ))}
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="byok-model-id" className="text-[14px] text-[var(--muted)]">
              Model ID
            </label>
            <input
              id="byok-model-id"
              type="text"
              value={settings.model}
              onChange={(e) => update({ ...settings, model: e.target.value })}
              className="ui-input px-3 py-1.5 text-[14px]"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {meta.suggestedModels.map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  onClick={() => update({ ...settings, model: candidate })}
                  className="ui-swatch px-2 py-0.5 text-[13px]"
                >
                  {candidate}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="byok-api-key" className="text-[14px] text-[var(--muted)]">
              Your {meta.label} API key (stored only in this browser)
            </label>
            <div className="flex gap-2">
              <input
                id="byok-api-key"
                type="password"
                autoComplete="off"
                value={settings.apiKey}
                onChange={(e) => update({ ...settings, apiKey: e.target.value })}
                placeholder={meta.keyPlaceholder}
                className="ui-input flex-1 px-3 py-1.5 text-[14px]"
              />
              {settings.apiKey ? (
                <button
                  type="button"
                  onClick={() => {
                    const reset = clearAiSettings();
                    onChange?.(reset);
                  }}
                  className="ui-btn-ghost px-3 py-1.5 text-[14px]"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
