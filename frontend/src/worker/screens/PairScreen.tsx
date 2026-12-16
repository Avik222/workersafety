import { Lock, Smartphone, Wifi } from "lucide-react";
import { useEffect, useState } from "react";

import { ApiError } from "../../api/client";
import { Badge, Button, Panel, PanelHeader } from "../../ui";
import {
  getMobileWorkers,
  pairMobileWorker,
  reportPairingStep,
  type MobileWorkerListItem,
} from "../api/client";
import { unlockWorkerAudio } from "../feedback";
import type { WorkerSession } from "../session";

interface PairScreenProps {
  notice: string | null;
  onPaired: (session: WorkerSession) => void;
}

export function PairScreen({ notice, onPaired }: PairScreenProps) {
  const [workers, setWorkers] = useState<MobileWorkerListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [pin, setPin] = useState<string>("");
  const [pairToken] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).get("pair_token") || "";
  });
  const [deviceLabel, setDeviceLabel] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (pairToken) {
      void reportPairingStep({ token: pairToken, step: "phone_opened" });
    }
    getMobileWorkers()
      .then((list) => {
        if (!active) {
          return;
        }
        setWorkers(list);
        if (list.length > 0) {
          setSelectedId(list[0].id);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load workers");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || (!pairToken && !pin.trim())) {
      setError("Select a worker and enter the 6-digit code.");
      return;
    }
    setSubmitting(true);
    setError(null);
    unlockWorkerAudio();
    if (pairToken || pin.trim()) {
      void reportPairingStep({
        token: pairToken,
        code: pin.trim(),
        step: "worker_chosen",
        worker_id: selectedId,
      });
    }
    try {
      const res = await pairMobileWorker(selectedId, pin.trim(), deviceLabel.trim(), pairToken);
      onPaired({
        token: res.token,
        expiresAt: res.expires_at,
        workerId: res.worker.id,
        workerName: res.worker.name,
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Pairing failed. Check connection.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center gap-4 px-4 py-6">
      <div className="text-center">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl border border-accent/40 bg-surface-1">
          <Smartphone className="h-6 w-6 text-accent" />
        </div>
        <h1 className="text-lg font-semibold text-text-primary">Worker Safety Phone</h1>
        <p className="mt-1 text-xs text-text-muted">
          Demo pairing only — not real authentication.
        </p>
      </div>

      {notice && (
        <div className="rounded-control border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          {notice}
        </div>
      )}

      <Panel>
        <PanelHeader title="Pair with Site Worker" />
        <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 space-y-3">
          <div>
            <div className="mb-1.5 text-xs font-medium text-text-secondary">
              Select Worker
            </div>
            {loading ? (
              <div className="text-xs text-text-muted">Loading workers...</div>
            ) : (
              <div className="space-y-1.5">
                {workers.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setSelectedId(w.id)}
                    className={`flex min-h-[48px] w-full items-center justify-between rounded-control border px-3 py-2 text-left text-sm transition-colors ${
                      selectedId === w.id
                        ? "border-accent bg-accent/10 text-text-primary"
                        : "border-border-subtle bg-surface-2 text-text-secondary"
                    }`}
                  >
                    <span className="font-medium">{w.name}</span>
                    {w.phone_online && (
                      <Badge variant="neutral">
                        <Wifi className="mr-1 inline h-3 w-3 text-emerald-400" />
                        phone already connected
                      </Badge>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <label className="block">
            <span className="mb-1 flex items-center gap-1 text-xs font-medium text-text-secondary">
              <Lock className="h-3.5 w-3.5" />
              <span>Site PIN</span>
            </span>
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Enter PIN (e.g. 1234)"
              className="min-h-[48px] w-full rounded-control border border-border-subtle bg-surface-2 px-3 text-base font-mono text-text-primary focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-text-secondary">
              Device label (optional)
            </span>
            <input
              type="text"
              value={deviceLabel}
              onChange={(e) => setDeviceLabel(e.target.value)}
              placeholder="e.g. Pixel 8"
              className="min-h-[48px] w-full rounded-control border border-border-subtle bg-surface-2 px-3 text-sm text-text-primary focus:border-accent focus:outline-none"
            />
          </label>

          {error && (
            <div className="rounded-control border border-red-500/40 bg-red-950/40 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            disabled={submitting || !selectedId}
            className="min-h-[48px] w-full justify-center text-sm"
          >
            {submitting ? "Pairing..." : "Pair Phone"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
