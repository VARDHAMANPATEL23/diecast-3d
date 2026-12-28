"use client";

import { useState, useSyncExternalStore } from "react";
import {
  buildAiHeaders,
  clearAiSettings,
  defaultDirectRoles,
  defaultFreeRoles,
  getAiSettingsRawSnapshot,
  getAiSettingsServerSnapshot,
  getVaultRawSnapshot,
  getVaultServerSnapshot,
  parseAiSettings,
  parseVaultSettings,
  PROVIDER_CATALOG,
  saveAiSettings,
  saveVaultSettings,
  subscribeAiSettings,
  subscribeVaultSettings,
  type AgentVaultSettings,
  type AiProviderId,
  type AiProviderSettings,
  type ExecutionMode,
  type OrchestratorRole,
} from "@/lib/aiSettings";

interface AiProviderSettingsPanelProps {
  onChange?: (settings: AiProviderSettings) => void;
}

const ROLE_LABELS: Record<OrchestratorRole, string> = {
  vision: "Vision analyst (blueprints)",
  coder: "3D architect (Three.js)",
  critic: "Render critic (visual QA)",
};

export function AiProviderSettingsPanel({ onChange }: AiProviderSettingsPanelProps) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"single" | "vault">("single");
  const [testState, setTestState] = useState<{
    busy: boolean;
    message: string | null;
    ok: boolean | null;
  }>({ busy: false, message: null, ok: null });
  const [vaultTestMsg, setVaultTestMsg] = useState<Partial<Record<AiProviderId, string>>>({});

  const raw = useSyncExternalStore(
    subscribeAiSettings,
    getAiSettingsRawSnapshot,
    getAiSettingsServerSnapshot,
  );
  const rawVault = useSyncExternalStore(
    subscribeVaultSettings,
    getVaultRawSnapshot,
    getVaultServerSnapshot,
  );
  const settings = parseAiSettings(raw);
  const vault = parseVaultSettings(rawVault);
  const meta = PROVIDER_CATALOG[settings.provider];

  const allIds = Object.keys(PROVIDER_CATALOG) as AiProviderId[];
  const freeIds = allIds.filter((id) => PROVIDER_CATALOG[id].tier === "free");
  const paidIds = allIds.filter((id) => PROVIDER_CATALOG[id].tier === "paid");

  const syncKeyToVault = (provider: AiProviderId, apiKey: string, customBaseUrl?: string) => {
    const nextVault: AgentVaultSettings = {
      ...vault,
      keys: {
        ...vault.keys,
        [provider]: apiKey,
      },
      customBaseUrl: customBaseUrl ?? vault.customBaseUrl,
    };
    saveVaultSettings(nextVault);
  };

  const update = (next: AiProviderSettings) => {
    saveAiSettings(next);
    if (next.apiKey.trim() || vault.keys[next.provider]) {
      syncKeyToVault(next.provider, next.apiKey, next.customBaseUrl);
    }
    setTestState({ busy: false, message: null, ok: null });
    onChange?.(next);
  };

  const handleProviderChange = (provider: AiProviderId) => {
    const nextMeta = PROVIDER_CATALOG[provider];
    const existingVaultKey = vault.keys[provider] ?? "";
    update({
      provider,
      model: nextMeta.defaultModel,
      apiKey: existingVaultKey || settings.apiKey,
      customBaseUrl:
        provider === "custom"
          ? settings.customBaseUrl?.trim() || nextMeta.baseUrl || "http://localhost:11434/v1"
          : settings.customBaseUrl,
    });
  };

  const handleTestConnection = async (providerOverride?: AiProviderId) => {
    const targetProvider = providerOverride ?? settings.provider;
    const targetMeta = PROVIDER_CATALOG[targetProvider];
    const targetKey =
      providerOverride !== undefined
        ? vault.keys[targetProvider]?.trim() || ""
        : settings.apiKey.trim() || vault.keys[targetProvider]?.trim() || "";
    const targetModel =
      providerOverride !== undefined
        ? targetMeta.defaultModel
        : settings.model.trim() || targetMeta.defaultModel;

    if (providerOverride) {
      setVaultTestMsg((prev) => ({ ...prev, [targetProvider]: "Testing..." }));
    } else {
      setTestState({ busy: true, message: "Testing connection...", ok: null });
    }

    try {
      const headers = providerOverride
        ? {
            "X-AI-Provider": targetProvider,
            "X-AI-Model": targetModel,
            ...(targetKey ? { "X-AI-Api-Key": targetKey } : {}),
            ...(targetProvider === "custom" && vault.customBaseUrl
              ? { "X-AI-Base-Url": vault.customBaseUrl }
              : {}),
          }
        : buildAiHeaders(settings);

      const res = await fetch("/api/test-provider", {
        method: "POST",
        headers,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        latencyMs?: number;
        model?: string;
        error?: string;
      };
      if (res.ok && data.ok) {
        const msg = `Connected (${data.model}) in ${data.latencyMs ?? 0}ms`;
        if (providerOverride) {
          setVaultTestMsg((prev) => ({ ...prev, [targetProvider]: msg }));
        } else {
          setTestState({ busy: false, ok: true, message: msg });
        }
      } else {
        const errMsg = data.error || "Connection test failed.";
        if (providerOverride) {
          setVaultTestMsg((prev) => ({ ...prev, [targetProvider]: errMsg }));
        } else {
          setTestState({ busy: false, ok: false, message: errMsg });
        }
      }
    } catch {
      const netMsg = "Network error testing provider.";
      if (providerOverride) {
        setVaultTestMsg((prev) => ({ ...prev, [targetProvider]: netMsg }));
      } else {
        setTestState({ busy: false, ok: false, message: netMsg });
      }
    }
  };

  const setExecutionMode = (executionMode: ExecutionMode) => {
    saveVaultSettings({
      ...vault,
      executionMode,
      roles: executionMode === "direct" ? defaultDirectRoles() : vault.roles,
    });
  };

  const configuredVaultCount = Object.values(vault.keys).filter((v) => Boolean(v?.trim())).length;

  return (
    <div data-ui className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[14px] text-[var(--muted)]">
          Active model: <strong className="font-medium text-[var(--ink)]">{meta.label}</strong>
          {settings.apiKey.trim() || configuredVaultCount > 0
            ? ` (${Math.max(configuredVaultCount, settings.apiKey.trim() ? 1 : 0)} key saved)`
            : " (server default)"}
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
        <div data-ui className="ui-panel flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setTab("single")}
                className={`px-3 py-1 text-[13px] font-medium ${
                  tab === "single" ? "ui-btn" : "ui-btn-ghost"
                }`}
              >
                Quick single key
              </button>
              <button
                type="button"
                onClick={() => setTab("vault")}
                className={`px-3 py-1 text-[13px] font-medium ${
                  tab === "vault" ? "ui-btn" : "ui-btn-ghost"
                }`}
              >
                Multi-agent team &amp; vault
              </button>
            </div>
            <span className="text-[13px] text-[var(--muted)]">
              {vault.executionMode === "direct" ? "Direct browser execution" : "Hosted server proxy"}
            </span>
          </div>

          {tab === "single" ? (
            <>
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
                    onClick={() => handleTestConnection()}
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
            </>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] text-[var(--muted)]">Execution runtime</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExecutionMode("hosted")}
                    className={`px-3 py-2 text-left text-[13px] font-medium ${
                      vault.executionMode === "hosted" ? "ui-btn" : "ui-btn-ghost"
                    }`}
                  >
                    Hosted proxy (all APIs)
                  </button>
                  <button
                    type="button"
                    onClick={() => setExecutionMode("direct")}
                    className={`px-3 py-2 text-left text-[13px] font-medium ${
                      vault.executionMode === "direct" ? "ui-btn" : "ui-btn-ghost"
                    }`}
                  >
                    Direct in browser (BYOK local)
                  </button>
                </div>
                <p className="text-[13px] text-[var(--muted)]">
                  {vault.executionMode === "hosted"
                    ? "Requests go through /api/orchestrate with your browser keys (or server .env keys when left blank) and full NVIDIA NIM support."
                    : "Your browser calls Gemini, OpenRouter, Groq, Mistral, or local Ollama directly without routing API keys through the server."}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] text-[var(--muted)]">Orchestrator agent roles</span>
                  <button
                    type="button"
                    onClick={() =>
                      saveVaultSettings({
                        ...vault,
                        roles:
                          vault.executionMode === "direct"
                            ? defaultDirectRoles()
                            : defaultFreeRoles(),
                      })
                    }
                    className="ui-btn-ghost px-2.5 py-1 text-[12px]"
                  >
                    Reset free preset
                  </button>
                </div>
                {(["vision", "coder", "critic"] as const).map((role) => {
                  const assignment = vault.roles[role];
                  const roleProviders =
                    vault.executionMode === "direct"
                      ? allIds.filter((id) => PROVIDER_CATALOG[id].directCorsSupported)
                      : allIds;
                  return (
                    <div key={role} className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                      <span className="text-[13px] text-[var(--ink)] sm:col-span-4">
                        {ROLE_LABELS[role]}
                      </span>
                      <select
                        aria-label={`${role} provider`}
                        value={assignment.provider}
                        onChange={(e) => {
                          const nextProvider = e.target.value as AiProviderId;
                          saveVaultSettings({
                            ...vault,
                            roles: {
                              ...vault.roles,
                              [role]: {
                                provider: nextProvider,
                                model: PROVIDER_CATALOG[nextProvider].defaultModel,
                              },
                            },
                          });
                        }}
                        className="ui-input px-2.5 py-1.5 text-[13px] sm:col-span-4"
                      >
                        {roleProviders.map((id) => (
                          <option key={id} value={id}>
                            {PROVIDER_CATALOG[id].label}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={`${role} model`}
                        type="text"
                        value={assignment.model}
                        onChange={(e) =>
                          saveVaultSettings({
                            ...vault,
                            roles: {
                              ...vault.roles,
                              [role]: { ...assignment, model: e.target.value },
                            },
                          })
                        }
                        className="ui-input px-2.5 py-1.5 text-[13px] sm:col-span-4"
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[13px] text-[var(--muted)]">
                  Saved keys per provider (stored locally in browser)
                </span>
                {freeIds
                  .filter((id) => id !== "custom")
                  .map((id) => {
                    const pMeta = PROVIDER_CATALOG[id];
                    const msg = vaultTestMsg[id];
                    return (
                      <div key={id} className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="min-w-[125px] text-[13px] text-[var(--ink)]">
                            {pMeta.label}
                          </span>
                          <input
                            aria-label={`${pMeta.label} vault key`}
                            type="password"
                            autoComplete="off"
                            value={vault.keys[id] ?? ""}
                            onChange={(e) => syncKeyToVault(id, e.target.value)}
                            placeholder={pMeta.keyPlaceholder}
                            className="ui-input min-w-[140px] flex-1 px-2.5 py-1 text-[13px]"
                          />
                          <a
                            href={pMeta.signupUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[12px] text-[var(--accent)] underline underline-offset-4"
                          >
                            Get key
                          </a>
                          <button
                            type="button"
                            onClick={() => handleTestConnection(id)}
                            className="ui-btn-ghost px-2.5 py-1 text-[12px]"
                          >
                            Test
                          </button>
                        </div>
                        {msg ? <span className="text-[12px] text-[var(--muted)]">{msg}</span> : null}
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
