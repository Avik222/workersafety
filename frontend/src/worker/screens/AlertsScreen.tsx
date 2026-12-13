import { Bell, Check, Megaphone } from "lucide-react";

import { Badge, Button, EmptyState, Panel, PanelHeader } from "../../ui";
import type { Broadcast, MobileAlert } from "../api/client";

interface AlertsScreenProps {
  alerts: MobileAlert[];
  broadcasts: Broadcast[];
  workerId: string;
  onAckAlert: (alertId: string) => void;
  onAckBroadcast: (broadcastId: string) => void;
}

export function AlertsScreen({
  alerts,
  broadcasts,
  workerId,
  onAckAlert,
  onAckBroadcast,
}: AlertsScreenProps) {
  const hasItems = alerts.length > 0 || broadcasts.length > 0;

  if (!hasItems) {
    return (
      <Panel>
        <EmptyState
          title="No active alerts"
          description="Zone warnings, risk alerts, and supervisor broadcasts will appear here."
        />
      </Panel>
    );
  }

  return (
    <div className="space-y-3">
      {broadcasts.length > 0 && (
        <Panel>
          <PanelHeader title="Supervisor Broadcasts" />
          <div className="mt-2 space-y-2">
            {broadcasts.map((b) => {
              const acked = b.acks.includes(workerId);
              return (
                <div
                  key={b.id}
                  className="rounded-control border border-border-subtle bg-surface-2 p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-semibold text-text-primary">
                      <Megaphone className="h-3.5 w-3.5 text-accent" />
                      <span>Broadcast</span>
                    </span>
                    <Badge variant="level" level={b.severity}>
                      {b.severity}
                    </Badge>
                  </div>
                  <p className="mt-1.5 text-text-secondary">{b.message}</p>
                  {b.requires_ack && !acked && (
                    <Button
                      variant="primary"
                      size="sm"
                      className="mt-2 min-h-[44px] w-full justify-center"
                      onClick={() => onAckBroadcast(b.id)}
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Acknowledge</span>
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {alerts.length > 0 && (
        <Panel>
          <PanelHeader title="Safety Alerts" />
          <div className="mt-2 space-y-2">
            {alerts.map((a) => (
              <div
                key={a.id}
                className="rounded-control border border-border-subtle bg-surface-2 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-text-primary">
                    <Bell className="h-3.5 w-3.5 text-accent" />
                    <span>{a.kind}</span>
                  </span>
                  <Badge variant="level" level={a.severity}>
                    {a.severity}
                  </Badge>
                </div>
                <p className="mt-1.5 text-text-secondary">{a.message}</p>
                {a.requires_ack && !a.acknowledged && (
                  <Button
                    variant="primary"
                    size="sm"
                    className="mt-2 min-h-[44px] w-full justify-center"
                    onClick={() => onAckAlert(a.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Acknowledge</span>
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}
