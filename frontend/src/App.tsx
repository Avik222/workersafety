import { useEffect, useState } from "react";
import { BarChart3, Box, Camera, ListChecks, Presentation, ShieldAlert, Smartphone, Volume2, VolumeX } from "lucide-react";

import { getHealth } from "./api/client";
import type { Health } from "./api/types";
import { ConnectPhoneModal } from "./components/ConnectPhoneModal";
import { DemoModeOverlay } from "./components/DemoModeOverlay";
import { audioManager } from "./lib/audioManager";
import { TABS, parseTabFromHash, tabToHash, type TabId } from "./tabs";
import { Badge } from "./ui";
import { AnalyticsView } from "./views/AnalyticsView";
import { IncidentsView } from "./views/IncidentsView";
import { ScannerView } from "./views/ScannerView";
import { SoundsView } from "./views/SoundsView";
import { StyleguideView } from "./views/StyleguideView";
import { TwinView } from "./views/TwinView";

const HEALTH_POLL_INTERVAL_MS = 5000;

function TabIcon({ tabId }: { tabId: TabId }) {
  if (tabId === "twin") return <Box className="h-4 w-4 shrink-0" />;
  if (tabId === "scanner") return <Camera className="h-4 w-4 shrink-0" />;
  if (tabId === "incidents") return <ListChecks className="h-4 w-4 shrink-0" />;
  return <BarChart3 className="h-4 w-4 shrink-0" />;
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>(() =>
    parseTabFromHash(window.location.hash)
  );
  const [demoMode, setDemoMode] = useState(false);
  const [connectPhoneOpen, setConnectPhoneOpen] = useState(false);
  const [muted, setMuted] = useState(() => audioManager.isMuted());
  const [health, setHealth] = useState<Health | null>(null);
  const [online, setOnline] = useState<boolean>(false);

  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(parseTabFromHash(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      try {
        const result = await getHealth();
        if (!cancelled) {
          setHealth(result);
          setOnline(result.status === "ok");
        }
      } catch {
        if (!cancelled) {
          setHealth(null);
          setOnline(false);
        }
      }
    };

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, HEALTH_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const selectTab = (tab: TabId) => {
    setActiveTab(tab);
    const nextHash = tabToHash(tab);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  };

  const statusText = online
    ? `Backend Connected (v${health?.version ?? "1.0.0"})`
    : "Backend Offline";

  return (
    <div className="min-h-[100dvh] bg-surface-0 text-text-primary flex flex-col overflow-x-hidden">
      <header className="shrink-0 border-b border-border-subtle bg-surface-1/95 backdrop-blur px-3 py-2.5 sm:px-5">
        <div className="max-w-[1920px] mx-auto flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 shrink-0 rounded-control border border-accent/50 bg-accent-strong/20 flex items-center justify-center text-accent">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="truncate text-sm sm:text-base font-bold tracking-wide uppercase text-text-primary">
                    Worker Safety &amp; Risk Monitoring System
                  </h1>
                  <Badge variant="status" tone="warn" className="shrink-0">
                    Simulated
                  </Badge>
                  <button
                    type="button"
                    onClick={() => setDemoMode((v) => !v)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-control border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      demoMode
                        ? "border-accent bg-accent text-slate-950"
                        : "border-border-subtle bg-surface-2 text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    <Presentation className="h-3 w-3" />
                    <span>Demo Mode</span>
                  </button>
                </div>
                <p className="hidden md:block truncate text-xs text-text-muted font-mono">
                  Software-only Digital Twin, YOLOv8 PPE Vision &amp; Risk HUD
                </p>
              </div>
            </div>

            <div className="lg:hidden shrink-0">
              <Badge
                data-testid="backend-status-chip-mobile"
                variant="status"
                tone={online ? "ok" : "error"}
                title={statusText}
                className="px-2 py-1"
              >
                <span
                  aria-hidden="true"
                  className={`h-2.5 w-2.5 rounded-full ${
                    online ? "bg-level-low" : "bg-level-critical"
                  }`}
                />
                <span className="hidden sm:inline">{statusText}</span>
              </Badge>
            </div>
          </div>

          <nav
            aria-label="Primary views"
            className="flex items-center gap-1 overflow-x-auto no-scrollbar bg-surface-2/90 p-1 rounded-control border border-border-subtle"
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={`touch-target shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-control text-xs font-semibold tracking-wide transition-colors ${
                    isActive
                      ? "bg-accent-strong/30 text-text-primary border border-accent/60"
                      : "text-text-muted hover:text-text-primary border border-transparent"
                  }`}
                >
                  <TabIcon tabId={tab.id} />
                  <span className="whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConnectPhoneOpen(true)}
              className="touch-target flex items-center gap-1.5 rounded-control border border-accent/50 bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/25"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Connect phone</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                audioManager.setMuted(next);
              }}
              aria-label={muted ? "Unmute alerts" : "Mute alerts"}
              title={muted ? "Unmute alerts" : "Mute alerts"}
              className="touch-target flex items-center justify-center rounded-control border border-border-subtle bg-surface-2 px-2.5 py-1.5 text-xs text-text-secondary hover:text-text-primary"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <span
              data-testid="backend-status-chip"
              title={statusText}
              className={`inline-block h-2.5 w-2.5 rounded-full ${
                online ? "bg-level-low" : "bg-level-critical"
              }`}
            />
          </div>
        </div>
      </header>
      <ConnectPhoneModal open={connectPhoneOpen} onClose={() => setConnectPhoneOpen(false)} />

      <main className="flex-1 min-h-0 max-w-[1920px] w-full mx-auto px-3 py-3 sm:px-5 sm:py-4">
        {activeTab === "twin" ? (
          <TwinView />
        ) : activeTab === "scanner" ? (
          <ScannerView />
        ) : activeTab === "incidents" ? (
          <IncidentsView />
        ) : activeTab === "styleguide" ? (
          <StyleguideView />
        ) : activeTab === "sounds" ? (
          <SoundsView />
        ) : (
          <AnalyticsView />
        )}
      </main>
      <DemoModeOverlay
        active={demoMode}
        onClose={() => setDemoMode(false)}
        onSelectTab={setActiveTab}
      />
    </div>
  );
}

export default App;
