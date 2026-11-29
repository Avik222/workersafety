import { useEffect, useState } from "react";
import { Activity, BarChart3, Box, Camera, ShieldAlert } from "lucide-react";

import { getHealth } from "./api/client";
import type { Health } from "./api/types";
import { TABS, parseTabFromHash, tabToHash, type TabId } from "./tabs";
import { TwinView } from "./views/TwinView";

const HEALTH_POLL_INTERVAL_MS = 5000;

interface PlaceholderDetail {
  title: string;
  subtitle: string;
  items: string[];
}

const TAB_PLACEHOLDERS: Record<TabId, PlaceholderDetail> = {
  twin: {
    title: "3D Digital Twin",
    subtitle: "Interactive isometric construction site simulation",
    items: [
      "Increment 2–3: Core risk scoring, site simulator, MQTT-style bus, SQLite incidents & WebSocket stream.",
      "Increment 4: Three.js isometric site, glowing danger zones, worker avatars, badges, click-to-move & drag.",
      "Increment 5: Telemetry sliders, scenario buttons, live MQTT console, incident feed, alert banner & buzzer.",
    ],
  },
  scanner: {
    title: "AI Vision PPE & Danger-Zone Scanner",
    subtitle: "Pre-trained YOLOv8 PPE detection and 2D polygon zone checks",
    items: [
      "Increment 6: Hugging Face YOLOv8 PPE model loader, person-PPE association, zone containment & /vision/scan endpoint.",
      "Increment 7: Photo upload, interactive danger-zone polygon drawing, status overlays, confidence slider & PNG export.",
    ],
  },
  analytics: {
    title: "Analytics & Architecture",
    subtitle: "Live pipeline metrics, risk trends and honest benchmarks",
    items: [
      "Increment 8: Live architecture diagram with message/incident counters, risk timeline & incident breakdowns.",
      "Increment 8: Literature citations, synthetic hazard-classifier metrics and measured runtime latency percentiles.",
    ],
  },
};

function TabIcon({ tabId }: { tabId: TabId }) {
  if (tabId === "twin") return <Box className="h-4 w-4" />;
  if (tabId === "scanner") return <Camera className="h-4 w-4" />;
  return <BarChart3 className="h-4 w-4" />;
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>(() =>
    parseTabFromHash(window.location.hash)
  );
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

  const placeholder = TAB_PLACEHOLDERS[activeTab];

  return (
    <div className="min-h-screen bg-[#060b16] text-slate-100 flex flex-col">
      <header className="border-b border-cyan-500/30 bg-slate-950/90 backdrop-blur px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded border border-cyan-400/50 bg-cyan-500/10 flex items-center justify-center text-cyan-300">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-wider uppercase text-cyan-100">
                  Worker Safety &amp; Risk Monitoring System
                </h1>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded border border-amber-400/40 bg-amber-500/10 text-amber-300">
                  Simulated
                </span>
              </div>
              <p className="text-xs text-slate-400 font-mono">
                Software-only Digital Twin, YOLOv8 PPE Vision &amp; Risk HUD
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-lg border border-slate-800">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => selectTab(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-md text-xs font-semibold tracking-wide transition-colors ${
                    isActive
                      ? "bg-cyan-500/20 text-cyan-200 border border-cyan-400/50"
                      : "text-slate-400 hover:text-slate-200 border border-transparent"
                  }`}
                >
                  <TabIcon tabId={tab.id} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div
            data-testid="backend-status-chip"
            className={`flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-mono ${
              online
                ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                : "border-rose-500/50 bg-rose-500/10 text-rose-300"
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>
              {online
                ? `Backend Connected (v${health?.version ?? "1.0.0"})`
                : "Backend Offline"}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto p-4">
        {activeTab === "twin" ? (
          <TwinView />
        ) : (
          <section className="rounded-xl border border-cyan-500/25 bg-slate-900/60 p-8 shadow-lg">
            <div className="flex items-center gap-3 mb-2">
              <span className="text-xs font-mono uppercase tracking-widest text-cyan-400">
                Increment 1 Shell
              </span>
            </div>
            <h2 className="text-2xl font-bold text-slate-100 mb-1">
              {placeholder.title}
            </h2>
            <p className="text-sm text-slate-400 mb-6">{placeholder.subtitle}</p>
            <ul className="space-y-2.5 text-sm text-slate-300">
              {placeholder.items.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3"
                >
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
