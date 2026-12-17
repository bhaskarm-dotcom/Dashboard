"use client";
import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client-api";
import { AGENT_LABEL, SCOPES, type ModelConfig, type Scope } from "@/lib/validation/ai";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Catalog = { id: string; name: string; tools: boolean; structured_outputs: boolean; vision: boolean; reasoning: boolean; context_length: number };
type Cfg = ModelConfig & { scope: Scope };
type State = { configured: boolean; last4: string | null; configs: Cfg[] };
type Usage = { summary: { model: string; calls: number; errors: number; prompt_tokens: number; completion_tokens: number; cost_usd: number }[] };

const flags = (m?: Catalog) => m ? [m.tools && "tools", m.structured_outputs && "json", m.vision && "vision", m.reasoning && "reasoning"].filter(Boolean) as string[] : [];

export function AiSettings() {
  const [st, setSt] = useState<State | null>(null);
  const [models, setModels] = useState<Catalog[]>([]);
  const [usage, setUsage] = useState<Usage | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState("");

  const load = useCallback(
    () => Promise.all([api<State>("/api/settings/ai"), api<Usage>("/api/ai/usage")]).then(([s, u]) => { setSt(s); setUsage(u); }),
    [],
  );
  useEffect(() => {
    void load().catch(() => toast.error("Could not load AI settings"));
    api<Catalog[]>("/api/ai/models").then(setModels).catch(() => toast.error("Could not load the model catalogue"));
  }, [load]);

  async function run(name: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusy(name);
    try { await fn(); toast.success(okMsg); await load(); } catch (e) { toast.error((e as Error).message); }
    setBusy(null);
  }

  const byId = new Map(models.map((m) => [m.id, m]));
  const cfg = (s: Scope) => st?.configs.find((c) => c.scope === s);

  return (
    <div className="max-w-4xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">OpenRouter API key</CardTitle>
          <CardDescription>Stored encrypted on the server. It is never shown again after saving.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {st?.configured && <p className="text-sm">Saved key ending in <code>{st.last4}</code></p>}
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); run("key", async () => { await api("/api/settings/ai", { method: "PUT", json: { api_key: keyInput } }); setKeyInput(""); }, "Key verified and saved"); }}>
            <div className="min-w-64 flex-1 space-y-1.5">
              <Label htmlFor="or-key">{st?.configured ? "Replace key" : "Key"}</Label>
              <Input id="or-key" type="password" autoComplete="off" placeholder="sk-or-…" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
            </div>
            <Button type="submit" disabled={!keyInput || busy === "key"}>{busy === "key" && <Loader2 className="size-4 animate-spin" />} Save</Button>
            {st?.configured && <>
              <Button type="button" variant="outline" disabled={busy === "test"} onClick={() => run("test", async () => { const r = await api<{ label: string | null }>("/api/settings/ai/test", { method: "POST" }); toast.message(`Connected${r.label ? `: ${r.label}` : ""}`); }, "Connection OK")}>
                {busy === "test" && <Loader2 className="size-4 animate-spin" />} Test connection
              </Button>
              <Button type="button" variant="ghost" onClick={() => run("rm", () => api("/api/settings/ai", { method: "DELETE" }), "Key removed")}>Remove</Button>
            </>}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Models</CardTitle>
          <CardDescription>The default applies to every agent without its own model. Type to search the live OpenRouter catalogue ({models.length} models).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <datalist id="or-models">{models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</datalist>
          <Button type="button" variant="outline" disabled={busy === "prompt" || !st?.configured || !cfg("default")}
            onClick={() => run("prompt", async () => { const r = await api<{ reply: string; model: string; used_fallback: boolean; cost_usd: number }>("/api/ai/test", { method: "POST" }); toast.message(`${r.model}${r.used_fallback ? " (fallback)" : ""} replied: “${r.reply.trim()}” · $${r.cost_usd.toFixed(5)}`); }, "Model call succeeded")}>
            {busy === "prompt" && <Loader2 className="size-4 animate-spin" />} Send test prompt
          </Button>
          {SCOPES.map((s) => <ModelRow key={s + (cfg(s)?.model ?? "") + (cfg("default")?.model ?? "")} scope={s} cfg={cfg(s)} dflt={cfg("default")} byId={byId} busy={busy} run={run} />)}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Usage</CardTitle><CardDescription>Tokens and cost reported by OpenRouter per model. Prompts and responses are not stored.</CardDescription></CardHeader>
        <CardContent>
          {!usage?.summary.length ? <p className="text-sm text-muted-foreground">No model calls yet.</p> : (
            <table className="w-full text-sm"><thead><tr className="text-left text-muted-foreground"><th className="py-1">Model</th><th>Calls</th><th>Errors</th><th>Tokens in/out</th><th className="text-right">Cost</th></tr></thead>
              <tbody>{usage.summary.map((r) => <tr key={r.model} className="border-t"><td className="py-1.5">{r.model}</td><td>{r.calls}</td><td>{r.errors}</td><td>{r.prompt_tokens.toLocaleString()} / {r.completion_tokens.toLocaleString()}</td><td className="text-right">${Number(r.cost_usd).toFixed(4)}</td></tr>)}</tbody></table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ModelRow({ scope, cfg, dflt, byId, busy, run }: { scope: Scope; cfg?: Cfg; dflt?: Cfg; byId: Map<string, Catalog>; busy: string | null; run: (n: string, f: () => Promise<unknown>, m: string) => Promise<void> }) {
  const base = cfg ?? dflt;
  const [v, setV] = useState({ model: cfg?.model ?? "", fallback: cfg?.fallback_model ?? "", temperature: String(base?.temperature ?? 0.2), max_tokens: String(base?.max_tokens ?? 8192), timeout: String((base?.timeout_ms ?? 120000) / 1000), retries: String(base?.max_retries ?? 2) });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  const isDefault = scope === "default";
  const shown = v.model || dflt?.model;
  return (
    <form className="space-y-2 rounded-md border p-3" onSubmit={(e) => { e.preventDefault(); run(scope, () => api(`/api/ai/agents/${scope}/model`, { method: "PUT", json: { model: v.model || undefined, fallback_model: v.fallback || null, temperature: Number(v.temperature), max_tokens: Number(v.max_tokens), timeout_ms: Number(v.timeout) * 1000, max_retries: Number(v.retries) } }), "Saved"); }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{AGENT_LABEL[scope]}</span>
        {!isDefault && !cfg && <Badge variant="secondary">uses default</Badge>}
        {flags(shown ? byId.get(shown) : undefined).map((f) => <Badge key={f} variant="outline">{f}</Badge>)}
      </div>
      <div className="grid gap-2 sm:grid-cols-6">
        <Input className="sm:col-span-2" list="or-models" aria-label="Model" placeholder={isDefault ? "provider/model" : dflt?.model ?? "provider/model"} value={v.model} onChange={set("model")} />
        <Input className="sm:col-span-2" list="or-models" aria-label="Fallback model" placeholder="Fallback model" value={v.fallback} onChange={set("fallback")} />
        <Input aria-label="Temperature" type="number" step="0.05" min="0" max="2" value={v.temperature} onChange={set("temperature")} title="Temperature" />
        <Input aria-label="Max tokens" type="number" min="1" value={v.max_tokens} onChange={set("max_tokens")} title="Max tokens" />
        <Input aria-label="Timeout seconds" type="number" min="5" max="600" value={v.timeout} onChange={set("timeout")} title="Timeout (s)" />
        <Input aria-label="Retries" type="number" min="0" max="5" value={v.retries} onChange={set("retries")} title="Retries" />
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" size="sm" disabled={!v.model || busy === scope}>{busy === scope && <Loader2 className="size-4 animate-spin" />} Save</Button>
          {!isDefault && cfg && <Button type="button" size="sm" variant="ghost" onClick={() => run(scope, () => api(`/api/ai/agents/${scope}/model`, { method: "DELETE" }), "Reset to default")}>Reset</Button>}
        </div>
      </div>
    </form>
  );
}
