import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Download, Printer, RefreshCw, Trash2, X } from "lucide-react";

import { acknowledgeIncident, clearIncidents, listIncidents } from "../api/client";
import type { Incident, RiskLevel } from "../api/types";
import { Badge, Button, EmptyState, Panel, PanelHeader, Skeleton } from "../ui";

export function IncidentsView() {
  const [items, setItems] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [levelFilter, setLevelFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "OPEN" | "ACK">("ALL");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Incident | null>(null);
  const [notes, setNotes] = useState<Record<number, { note: string; assignee: string }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listIncidents({ limit: 200, offset: 0 });
      setItems(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load incidents");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((inc) => {
      if (levelFilter !== "ALL" && inc.severity !== levelFilter) return false;
      if (statusFilter === "OPEN" && inc.acknowledged) return false;
      if (statusFilter === "ACK" && !inc.acknowledged) return false;
      if (q) {
        const hay = `${inc.type} ${inc.message} ${inc.worker_id ?? ""} ${inc.zone_id ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, levelFilter, statusFilter, query]);

  const handleAck = async (id: number) => {
    try {
      const updated = await acknowledgeIncident(id);
      setItems((prev) => prev.map((it) => (it.id === id ? updated : it)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to acknowledge incident");
    }
  };

  const handleClear = async () => {
    try {
      await clearIncidents();
      setItems([]);
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear incidents");
    }
  };

  const handleExportCsv = () => {
    const header = ["id", "ts", "severity", "type", "worker_id", "zone_id", "acknowledged", "message"];
    const rows = filtered.map((inc) =>
      [
        inc.id,
        inc.ts,
        inc.severity,
        inc.type,
        inc.worker_id ?? "",
        inc.zone_id ?? "",
        inc.acknowledged ? "true" : "false",
        `"${String(inc.message).replace(/"/g, '""')}"`,
      ].join(",")
    );
    const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `shift-incidents-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-text-primary">Incidents</h1>
          <p className="text-xs text-text-muted">
            Full incident history from simulated site telemetry and AI vision scans.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </Button>
          <Button variant="secondary" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" />
            <span>Print / PDF</span>
          </Button>
          <Button variant="secondary" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
          <Button variant="secondary" onClick={() => void handleClear()}>
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear all</span>
          </Button>
        </div>
      </div>

      <Panel>
        <PanelHeader title="Filter Incidents" />
        <div className="flex flex-wrap items-center gap-3 p-3 text-xs">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search worker, zone, type, message..."
            className="min-w-[220px] flex-1 rounded-control border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-text-primary placeholder:text-text-muted"
          />
          <select
            aria-label="Filter by risk level"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="rounded-control border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-text-primary"
          >
            <option value="ALL">All levels</option>
            <option value="LOW">LOW</option>
            <option value="MODERATE">MODERATE</option>
            <option value="HIGH">HIGH</option>
            <option value="CRITICAL">CRITICAL</option>
          </select>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "OPEN" | "ACK")}
            className="rounded-control border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-text-primary"
          >
            <option value="ALL">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="ACK">Acknowledged</option>
          </select>
        </div>
      </Panel>

      {error && (
        <div className="rounded-control border border-level-critical/50 bg-level-critical-bg px-3 py-2 text-xs text-level-critical-fg">
          {error}
        </div>
      )}

      <Panel>
        {loading ? (
          <div className="space-y-2 p-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching incidents"
              description="Try clearing filters or triggering a scenario on Live Site."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-2/60 text-text-muted">
                  <th className="px-3 py-2 font-medium">Time</th>
                  <th className="px-3 py-2 font-medium">Level</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Worker</th>
                  <th className="px-3 py-2 font-medium">Message</th>
                  <th className="px-3 py-2 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filtered.map((inc) => (
                  <tr
                    key={inc.id}
                    onClick={() => setSelected(inc)}
                    className="cursor-pointer hover:bg-surface-2/30"
                  >
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-text-secondary">
                      {new Date(inc.ts).toLocaleTimeString()}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <Badge variant="level" level={inc.severity as RiskLevel}>
                        {inc.severity}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-text-secondary">{inc.type}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-text-secondary">
                      {inc.worker_id ? `#${inc.worker_id}` : "—"}
                    </td>
                    <td className="px-3 py-2 text-text-primary">{inc.message}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right">
                      {inc.acknowledged ? (
                        <span className="text-text-muted">Acknowledged</span>
                      ) : (
                        <Button variant="secondary" onClick={() => void handleAck(inc.id)}>
                          <Check className="h-3.5 w-3.5" />
                          <span>Acknowledge</span>
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {selected && (
        <Panel>
          <PanelHeader
            title={`Incident #${selected.id} · ${selected.type}`}
            actions={
              <Button variant="ghost" onClick={() => setSelected(null)}>
                <X className="h-4 w-4" />
              </Button>
            }
          />
          <div className="grid grid-cols-1 gap-4 p-4 text-xs md:grid-cols-2">
            <div className="space-y-2">
              <div className="font-semibold text-text-primary">Timeline</div>
              <div className="rounded-control border border-border-subtle bg-surface-0 p-2.5 space-y-1">
                <div>
                  <span className="font-mono text-text-muted">{new Date(selected.ts).toLocaleString()}</span> —{" "}
                  <span className="text-text-primary">{selected.message}</span>
                </div>
                <div>
                  Status:{" "}
                  <span className="font-medium text-text-primary">
                    {selected.acknowledged ? "Acknowledged" : "Open"}
                  </span>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="block font-semibold text-text-primary">
                Assignee
                <input
                  type="text"
                  value={notes[selected.id]?.assignee ?? ""}
                  onChange={(e) =>
                    setNotes((prev) => ({
                      ...prev,
                      [selected.id]: { note: prev[selected.id]?.note ?? "", assignee: e.target.value },
                    }))
                  }
                  placeholder="Supervisor / Safety Officer"
                  className="mt-1 w-full rounded-control border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-text-primary"
                />
              </label>
              <label className="block font-semibold text-text-primary">
                Note
                <textarea
                  rows={2}
                  value={notes[selected.id]?.note ?? ""}
                  onChange={(e) =>
                    setNotes((prev) => ({
                      ...prev,
                      [selected.id]: { assignee: prev[selected.id]?.assignee ?? "", note: e.target.value },
                    }))
                  }
                  placeholder="Add investigation or follow-up note..."
                  className="mt-1 w-full rounded-control border border-border-subtle bg-surface-0 px-2.5 py-1.5 text-text-primary"
                />
              </label>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
