import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Copy, RefreshCw, Smartphone, Wifi, X, XCircle } from "lucide-react";

import { getMobilePairingInfo, testMobileConnection } from "../api/client";
import type { PairingInfo } from "../api/types";

interface ConnectPhoneModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS: Array<{ key: PairingInfo["step"]; label: string }> = [
  { key: "waiting", label: "Waiting" },
  { key: "phone_opened", label: "Phone opened" },
  { key: "worker_chosen", label: "Worker chosen" },
  { key: "connected", label: "Connected" },
];

export function ConnectPhoneModal({ open, onClose }: ConnectPhoneModalProps) {
  const [info, setInfo] = useState<PairingInfo | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    checks: Array<{ name: string; ok: boolean; detail: string; fix: string | null }>;
  } | null>(null);
  const [testing, setTesting] = useState(false);

  const loadInfo = useCallback(
    async (refresh = false) => {
      try {
        const data = await getMobilePairingInfo(selectedUrl, refresh);
        setInfo(data);
        setError(null);
        if (data.step === "connected") {
          setTimeout(() => onClose(), 800);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load pairing info");
      }
    },
    [selectedUrl, onClose]
  );

  useEffect(() => {
    if (!open) return;
    void loadInfo(false);
    const id = window.setInterval(() => {
      void loadInfo(false);
    }, 2000);
    return () => window.clearInterval(id);
  }, [open, loadInfo]);

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      const res = await testMobileConnection();
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        checks: [
          {
            name: "server",
            ok: false,
            detail: err instanceof Error ? err.message : "Request failed",
            fix: "Ensure the backend server is running.",
          },
        ],
      });
    } finally {
      setTesting(false);
    }
  };

  if (!open) return null;

  const isHttpLan = info ? info.selected_url.startsWith("http://") : false;
  const activeStepIdx = info ? STEPS.findIndex((s) => s.key === info.step) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-semibold">Connect Worker Phone</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        {info && (
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2">
              {STEPS.map((s, idx) => {
                const done = idx <= activeStepIdx;
                return (
                  <div
                    key={s.key}
                    className={`rounded-lg border px-2 py-1.5 text-center text-xs font-medium ${
                      done
                        ? "border-cyan-500/60 bg-cyan-500/15 text-cyan-200"
                        : "border-slate-800 bg-slate-950/60 text-slate-500"
                    }`}
                  >
                    {s.label}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-4 sm:flex-row">
              <div
                className="h-44 w-44 shrink-0 rounded-lg bg-white p-2 [&>svg]:h-full [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: info.qr_svg }}
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-slate-400">
                    6-Digit Manual Code
                  </div>
                  <div className="font-mono text-3xl font-bold tracking-widest text-cyan-300">
                    {info.manual_code}
                  </div>
                </div>
                <div className="text-xs text-slate-400">
                  Expires in <span className="font-mono text-slate-200">{info.expires_in_s}s</span>
                  <button
                    type="button"
                    onClick={() => void loadInfo(true)}
                    className="ml-2 inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800"
                  >
                    <RefreshCw className="h-3 w-3" />
                    New code
                  </button>
                </div>
                <div className="break-all rounded bg-slate-900 px-2 py-1 font-mono text-xs text-slate-300">
                  {info.selected_url}
                </div>
              </div>
            </div>

            {info.urls.length > 1 && (
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-300">
                  Connection URL / Adapter
                </label>
                <select
                  value={info.selected_url}
                  onChange={(e) => setSelectedUrl(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                >
                  {info.tunnel_url && (
                    <option value={info.tunnel_url}>
                      Cloudflare Tunnel (HTTPS) - {info.tunnel_url}
                    </option>
                  )}
                  {(info.lan_adapters ?? []).map((a) => (
                    <option key={a.url} value={a.url}>
                      LAN: {a.name} ({a.ip}) - {a.url}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isHttpLan && (
              <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
                <div className="font-semibold">LAN Mode (HTTP) Limitations</div>
                <p>
                  Phone motion sensors (fall detection) and notifications require HTTPS and will not
                  work without a trusted certificate or Cloudflare tunnel.
                </p>
                <div className="flex items-center justify-between gap-2 rounded bg-slate-950/80 px-2 py-1.5 font-mono text-[11px] text-slate-200">
                  <span className="truncate">{info.firewall_command}</span>
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(info.firewall_command)}
                    className="shrink-0 rounded border border-slate-700 px-1.5 py-0.5 hover:bg-slate-800"
                    title="Copy firewall command"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => void handleTestConnection()}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/50 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
              >
                <Wifi className="h-3.5 w-3.5" />
                {testing ? "Testing..." : "Test connection"}
              </button>
              <span className="text-[11px] text-slate-400">
                {info.step === "connected" ? "Phone connected! Closing..." : "Waiting for phone..."}
              </span>
            </div>

            {testResult && (
              <div className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/70 p-3 text-xs">
                {testResult.checks.map((c) => (
                  <div key={c.name} className="flex items-start gap-2">
                    {c.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                    )}
                    <div>
                      <div className="font-medium text-slate-200">
                        {c.name}: <span className="font-normal text-slate-300">{c.detail}</span>
                      </div>
                      {c.fix && <div className="text-amber-300">Fix: {c.fix}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
