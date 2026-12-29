"use client";

import { useState, useSyncExternalStore } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
        <span className="text-sm text-muted-foreground">
          Active model: <strong className="font-medium text-foreground">{meta.label}</strong>
          {settings.apiKey.trim() || configuredVaultCount > 0
            ? ` (${Math.max(configuredVaultCount, settings.apiKey.trim() ? 1 : 0)} key saved)`
            : " (server default)"}
        </span>
        <Button type="button" variant="secondary" size="sm" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide key settings" : "API key & model"}
        </Button>
      </div>

      {open ? (
        <Card data-ui className="border-border bg-secondary/40">
          <CardContent className="flex flex-col gap-4 pt-4">
            <Tabs value={tab} onValueChange={(v) => setTab(v as "single" | "vault")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList>
                  <TabsTrigger value="single">Quick single key</TabsTrigger>
                  <TabsTrigger value="vault">Multi-agent team &amp; vault</TabsTrigger>
                </TabsList>
                <Badge variant="outline">
                  {vault.executionMode === "direct"
                    ? "Direct browser execution"
                    : "Hosted server proxy"}
                </Badge>
              </div>

              <TabsContent value="single" className="mt-3 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs text-muted-foreground">Free tiers (no credit card)</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {freeIds.map((id) => (
                      <Button
                        key={id}
                        type="button"
                        size="sm"
                        variant={settings.provider === id ? "default" : "outline"}
                        onClick={() => handleProviderChange(id)}
                      >
                        {PROVIDER_CATALOG[id].label}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs text-muted-foreground">Paid BYOK providers</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {paidIds.map((id) => (
                      <Button
                        key={id}
                        type="button"
                        size="sm"
                        variant={settings.provider === id ? "default" : "outline"}
                        onClick={() => handleProviderChange(id)}
                      >
                        {PROVIDER_CATALOG[id].label}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <p className="text-muted-foreground">{meta.freeNote}</p>
                  <a
                    href={meta.signupUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-primary underline underline-offset-4 hover:opacity-80"
                  >
                    {meta.tier === "free" ? `Get ${meta.label} key` : `Open ${meta.label} keys`}
                  </a>
                </div>

                {settings.provider === "custom" ? (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="byok-base-url" className="text-xs text-muted-foreground">
                      OpenAI-compatible base URL
                    </Label>
                    <Input
                      id="byok-base-url"
                      type="url"
                      value={settings.customBaseUrl ?? ""}
                      onChange={(e) => update({ ...settings, customBaseUrl: e.target.value })}
                      placeholder="https://... or http://localhost:11434/v1"
                    />
                  </div>
                ) : null}

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="byok-model-id" className="text-sm text-muted-foreground">
                    Model ID
                  </Label>
                  <Input
                    id="byok-model-id"
                    type="text"
                    value={settings.model}
                    onChange={(e) => update({ ...settings, model: e.target.value })}
                  />
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {meta.suggestedModels.map((candidate) => (
                      <Button
                        key={candidate}
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => update({ ...settings, model: candidate })}
                      >
                        {candidate}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="byok-api-key" className="text-sm text-muted-foreground">
                    Your {meta.label} API key (stored only in this browser)
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="byok-api-key"
                      type="password"
                      autoComplete="off"
                      value={settings.apiKey}
                      onChange={(e) => update({ ...settings, apiKey: e.target.value })}
                      placeholder={meta.keyPlaceholder}
                      className="min-w-[180px] flex-1"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={testState.busy}
                      onClick={() => handleTestConnection()}
                    >
                      {testState.busy ? "Testing..." : "Test key"}
                    </Button>
                    {settings.apiKey ? (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          const reset = clearAiSettings();
                          setTestState({ busy: false, message: null, ok: null });
                          onChange?.(reset);
                        }}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                  {testState.message ? (
                    <Alert variant={testState.ok === false ? "destructive" : "default"}>
                      <AlertDescription>{testState.message}</AlertDescription>
                    </Alert>
                  ) : null}
                </div>
              </TabsContent>

              <TabsContent value="vault" className="mt-3 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label className="text-xs text-muted-foreground">Execution runtime</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={vault.executionMode === "hosted" ? "default" : "secondary"}
                      className="justify-start"
                      onClick={() => setExecutionMode("hosted")}
                    >
                      Hosted proxy (all APIs)
                    </Button>
                    <Button
                      type="button"
                      variant={vault.executionMode === "direct" ? "default" : "secondary"}
                      className="justify-start"
                      onClick={() => setExecutionMode("direct")}
                    >
                      Direct in browser (BYOK local)
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {vault.executionMode === "hosted"
                      ? "Requests go through /api/orchestrate with your browser keys (or server .env keys when left blank) and full NVIDIA NIM support."
                      : "Your browser calls Gemini, OpenRouter, Groq, Mistral, or local Ollama directly without routing API keys through the server."}
                  </p>
                </div>

                <Separator />

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs text-muted-foreground">Orchestrator agent roles</Label>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() =>
                        saveVaultSettings({
                          ...vault,
                          roles:
                            vault.executionMode === "direct"
                              ? defaultDirectRoles()
                              : defaultFreeRoles(),
                        })
                      }
                    >
                      Reset free preset
                    </Button>
                  </div>
                  {(["vision", "coder", "critic"] as const).map((role) => {
                    const assignment = vault.roles[role];
                    const roleProviders =
                      vault.executionMode === "direct"
                        ? allIds.filter((id) => PROVIDER_CATALOG[id].directCorsSupported)
                        : allIds;
                    return (
                      <div key={role} className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center">
                        <span className="text-xs text-foreground sm:col-span-4">
                          {ROLE_LABELS[role]}
                        </span>
                        <div className="sm:col-span-4">
                          <Select
                            value={assignment.provider}
                            onValueChange={(val) => {
                              const nextProvider = val as AiProviderId;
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
                          >
                            <SelectTrigger aria-label={`${role} provider`} className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {roleProviders.map((id) => (
                                <SelectItem key={id} value={id}>
                                  {PROVIDER_CATALOG[id].label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Input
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
                          className="sm:col-span-4"
                        />
                      </div>
                    );
                  })}
                </div>

                <Separator />

                <div className="flex flex-col gap-2">
                  <Label className="text-xs text-muted-foreground">
                    Saved keys per provider (stored locally in browser)
                  </Label>
                  {freeIds
                    .filter((id) => id !== "custom")
                    .map((id) => {
                      const pMeta = PROVIDER_CATALOG[id];
                      const msg = vaultTestMsg[id];
                      return (
                        <div key={id} className="flex flex-col gap-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="min-w-[125px] text-xs text-foreground">
                              {pMeta.label}
                            </span>
                            <Input
                              aria-label={`${pMeta.label} vault key`}
                              type="password"
                              autoComplete="off"
                              value={vault.keys[id] ?? ""}
                              onChange={(e) => syncKeyToVault(id, e.target.value)}
                              placeholder={pMeta.keyPlaceholder}
                              className="min-w-[140px] flex-1"
                            />
                            <a
                              href={pMeta.signupUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs text-primary underline underline-offset-4"
                            >
                              Get key
                            </a>
                            <Button
                              type="button"
                              variant="secondary"
                              size="xs"
                              onClick={() => handleTestConnection(id)}
                            >
                              Test
                            </Button>
                          </div>
                          {msg ? <span className="text-xs text-muted-foreground">{msg}</span> : null}
                        </div>
                      );
                    })}
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
