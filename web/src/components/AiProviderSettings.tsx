"use client";

import { useState, useSyncExternalStore } from "react";
import {
  buildAiHeaders,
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
  const [testState, setTestState] = useState<{
    busy: boolean;
    message: string | null;
    ok: boolean | null;
  }>({ busy: false, message: null, ok: null });

  const raw = useSyncExternalStore(
    subscribeAiSettings,
    getAiSettingsRawSnapshot,
    getAiSettingsServerSnapshot,
  );
  const settings = parseAiSettings(raw);
  const meta = PROVIDER_CATALOG[settings.provider];

  const allIds = Object.keys(PROVIDER_CATALOG) as AiProviderId[];
  const freeIds = allIds.filter((id) => PROVIDER_CATALOG[id].tier === "free");
  const paidIds = allIds.filter((id) => PROVIDER_CATALOG[id].tier === "paid");

  const update = (next: AiProviderSettings) => {
    saveAiSettings(next);
    setTestState({ busy: false, message: null, ok: null });
    onChange?.(next);
  };

  const handleProviderChange = (provider: AiProviderId) => {
    const nextMeta = PROVIDER_CATALOG[provider];
    update({
      provider,
      model: nextMeta.defaultModel,
      apiKey: settings.apiKey,
      customBaseUrl:
        provider === "custom"
          ? settings.customBaseUrl?.trim() || nextMeta.baseUrl || "http://localhost:11434/v1"
          : settings.customBaseUrl,
    });
  };

  const handleTestConnection = async () => {
    setTestState({ busy: true, message: "Testing connection...", ok: null });
    try {
      const res = await fetch("/api/test-provider", {
        method: "POST",
        headers: buildAiHeaders(settings),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        latencyMs?: number;
        model?: string;
        error?: string;
      };
      if (res.ok && data.ok) {
        setTestState({
          busy: false,
          ok: true,
          message: `Connected (${data.model}) in ${data.latencyMs ?? 0}ms`,
        });
      } else {
        setTestState({
          busy: false,
          ok: false,
          message: data.error || "Connection test failed.",
        });
      }
    } catch {
      setTestState({ busy: false, ok: false, message: "Network error testing provider." });
    }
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
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] text-[var(--muted)]">Free tiers (no credit card)</span>
            <div className="flex flex-wrap gap-1.5">
              {freeIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleProviderChange(id)}
                  className={`px-2.5 py-1 text-[13px] font-medium ${
                    settings.provider === id ? "ui-btn" : "ui-btn-ghost"
                  }`}
                >
                  {PROVIDER_CATALOG[id].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] text-[var(--muted)]">Paid BYOK providers</span>
            <div className="flex flex-wrap gap-1.5">
              {paidIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleProviderChange(id)}
                  className={`px-2.5 py-1 text-[13px] font-medium ${
                    settings.provider === id ? "ui-btn" : "ui-btn-ghost"
                  }`}
                >
                  {PROVIDER_CATALOG[id].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <p className="text-[var(--muted)]">{meta.freeNote}</p>
            <a
              href={meta.signupUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[var(--accent)] underline underline-offset-4 hover:opacity-80"
            >
              {meta.tier === "free" ? `Get ${meta.label} key` : `Open ${meta.label} keys`}
            </a>
          </div>

          {settings.provider === "custom" ? (
            <div className="flex flex-col gap-1">
              <label htmlFor="byok-base-url" className="text-[13px] text-[var(--muted)]">
                OpenAI-compatible base URL
              </label>
              <input
                id="byok-base-url"
                type="url"
                value={settings.customBaseUrl ?? ""}
                onChange={(e) => update({ ...settings, customBaseUrl: e.target.value })}
                placeholder="https://... or http://localhost:11434/v1"
                className="ui-input px-3 py-1.5 text-[14px]"
              />
            </div>
          ) : null}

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
            <div className="flex flex-wrap gap-2">
              <input
                id="byok-api-key"
                type="password"
                autoComplete="off"
                value={settings.apiKey}
                onChange={(e) => update({ ...settings, apiKey: e.target.value })}
                placeholder={meta.keyPlaceholder}
                className="ui-input min-w-[180px] flex-1 px-3 py-1.5 text-[14px]"
              />
              <button
                type="button"
                disabled={testState.busy}
                onClick={handleTestConnection}
                className="ui-btn-ghost px-3 py-1.5 text-[13px] font-medium"
              >
                {testState.busy ? "Testing..." : "Test key"}
              </button>
              {settings.apiKey ? (
                <button
                  type="button"
                  onClick={() => {
                    const reset = clearAiSettings();
                    setTestState({ busy: false, message: null, ok: null });
                    onChange?.(reset);
                  }}
                  className="ui-btn-ghost px-3 py-1.5 text-[13px]"
                >
                  Clear
                </button>
              ) : null}
            </div>
            {testState.message ? (
              <p
                className={`text-[13px] ${
                  testState.ok === true
                    ? "text-[var(--accent)]"
                    : testState.ok === false
                      ? "text-[#f0a899]"
                      : "text-[var(--muted)]"
                }`}
              >
                {testState.message}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
