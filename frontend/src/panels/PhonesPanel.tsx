import { QrCode, Smartphone, Wifi, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";

import { getMobilePairingInfo, getMobileSessions } from "../api/client";
import type { MobileSessionInfo, PairingInfo } from "../api/types";
import { Badge, Panel, PanelHeader } from "../ui";

const SESSIONS_POLL_MS = 5000;

export function PhonesPanel() {
  const [sessions, setSessions] = useState<MobileSessionInfo[]>([]);
  const [pairingInfo, setPairingInfo] = useState<PairingInfo | null>(null);
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => {
      getMobileSessions()
        .then((list) => {
          if (active) {
            setSessions(list);
          }
        })
        .catch(() => {});
    };
    load();
    const timer = window.setInterval(load, SESSIONS_POLL_MS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!showQr || pairingInfo) {
      return;
    }
    getMobilePairingInfo()
      .then(setPairingInfo)
      .catch(() => {});
  }, [pairingInfo, showQr]);

  return (
    <Panel>
      <PanelHeader
        title={`Phones (${sessions.length})`}
        icon={<Smartphone className="h-4 w-4 text-accent" />}
        actions={
          <button
            type="button"
            onClick={() => setShowQr((v) => !v)}
            className="inline-flex items-center gap-1 rounded-control border border-border-subtle bg-surface-2 px-2 py-1 text-xs text-text-primary hover:border-accent"
          >
            <QrCode className="h-3.5 w-3.5 text-accent" />
            <span>{showQr ? "Hide QR" : "Pair a phone"}</span>
          </button>
        }
      />

      {showQr && (
        <div className="mt-2 rounded-control border border-border-subtle bg-surface-2 p-2.5 text-xs">
          {pairingInfo ? (
            <div className="space-y-2">
              <div
                className="mx-auto h-36 w-36 rounded bg-white p-2 [&_svg]:h-full [&_svg]:w-full"
                dangerouslySetInnerHTML={{ __html: pairingInfo.qr_svg }}
              />
              <div className="break-all font-mono text-[11px] text-accent">
                {pairingInfo.urls[0]}
              </div>
              <div className="text-[11px] text-text-muted">
                PIN: ask the presenter. Accept the self-signed HTTPS certificate warning on your phone. If campus Wi-Fi blocks devices, use a phone hotspot.
              </div>
            </div>
          ) : (
            <div className="text-text-muted">Loading QR code...</div>
          )}
        </div>
      )}

      <div className="mt-2 space-y-1.5 text-xs">
        {sessions.length === 0 ? (
          <div className="text-text-muted">No phones connected.</div>
        ) : (
          sessions.map((s) => (
            <div
              key={s.worker_id}
              className="flex items-center justify-between rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5"
            >
              <div>
                <div className="font-mono font-semibold text-text-primary">
                  Worker #{s.worker_id}
                </div>
                <div className="text-[11px] text-text-muted">
                  {s.device_label ?? "Phone"} · {s.battery_pct !== null ? `${s.battery_pct}%` : "n/a"} · {s.motion_state}
                </div>
              </div>
              <Badge variant="neutral">
                {s.online ? (
                  <Wifi className="mr-1 inline h-3 w-3 text-emerald-400" />
                ) : (
                  <WifiOff className="mr-1 inline h-3 w-3 text-slate-400" />
                )}
                {s.online ? "online" : "stale"}
              </Badge>
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}
