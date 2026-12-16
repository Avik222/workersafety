import { Bell, CheckCircle2, Activity, Volume2 } from "lucide-react";
import { useState } from "react";

import { Button, Panel, PanelHeader } from "../../ui";
import { unlockWorkerAudio } from "../feedback";

interface PermissionsScreenProps {
  workerName: string;
  onDone: () => void;
}

export function PermissionsScreen({ workerName, onDone }: PermissionsScreenProps) {
  const [motionGranted, setMotionGranted] = useState<boolean>(false);
  const [soundGranted, setSoundGranted] = useState<boolean>(false);
  const [notifGranted, setNotifGranted] = useState<boolean>(
    typeof Notification !== "undefined" && Notification.permission === "granted"
  );
  const [testSent, setTestSent] = useState<boolean>(false);

  const requestMotion = async () => {
    const devMotion = DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (typeof devMotion?.requestPermission === "function") {
      try {
        const res = await devMotion.requestPermission();
        setMotionGranted(res === "granted");
        return;
      } catch {
        setMotionGranted(false);
        return;
      }
    }
    setMotionGranted(true);
  };

  const requestSound = () => {
    unlockWorkerAudio();
    setSoundGranted(true);
  };

  const requestNotifications = async () => {
    if (typeof Notification === "undefined") {
      setNotifGranted(false);
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setNotifGranted(res === "granted");
    } catch {
      setNotifGranted(false);
    }
  };

  const handleTestAlert = () => {
    unlockWorkerAudio();
    navigator.vibrate?.([200, 100, 200]);
    setTestSent(true);
  };

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-4 text-slate-100">
      <Panel>
        <PanelHeader title={`Setup for ${workerName}`} />
        <div className="space-y-3 p-4 text-xs">
          <p className="text-slate-300">
            Allow these permissions so your phone can detect falls and alert you immediately.
          </p>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-start gap-2.5">
              <Activity className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
              <div>
                <div className="font-semibold text-slate-100">Motion sensors</div>
                <div className="text-slate-400">Detects sudden falls and stillness.</div>
              </div>
            </div>
            <Button
              variant={motionGranted ? "secondary" : "primary"}
              onClick={() => void requestMotion()}
            >
              {motionGranted ? "Allowed" : "Allow"}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-start gap-2.5">
              <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
              <div>
                <div className="font-semibold text-slate-100">Sound & vibration</div>
                <div className="text-slate-400">Plays loud siren alerts for danger zones.</div>
              </div>
            </div>
            <Button
              variant={soundGranted ? "secondary" : "primary"}
              onClick={requestSound}
            >
              {soundGranted ? "Allowed" : "Allow"}
            </Button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="flex items-start gap-2.5">
              <Bell className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
              <div>
                <div className="font-semibold text-slate-100">Notifications</div>
                <div className="text-slate-400">Shows alerts even when your screen is locked.</div>
              </div>
            </div>
            <Button
              variant={notifGranted ? "secondary" : "primary"}
              onClick={() => void requestNotifications()}
            >
              {notifGranted ? "Allowed" : "Allow"}
            </Button>
          </div>

          <div className="border-t border-slate-800 pt-3 space-y-2">
            <Button variant="secondary" className="w-full" onClick={handleTestAlert}>
              {testSent ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" /> Test alert sent
                </span>
              ) : (
                "Send test alert"
              )}
            </Button>
            <Button variant="primary" className="w-full" onClick={onDone}>
              Continue to shift
            </Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
