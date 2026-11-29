import { useEffect, useState } from "react";
import { useI18n } from "../i18n";

/** Ticks once a second, for countdowns. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = globalThis.setInterval(() => setNow(Date.now()), intervalMs);
    return () => globalThis.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** "07:42:15", or "4 d 11:42:08" past a day. */
export function useCountdown() {
  const { t } = useI18n();
  return (ms: number) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const days = Math.floor(total / 86400);
    const pad = (value: number) => String(value).padStart(2, "0");
    const clock = `${pad(Math.floor(total / 3600) % 24)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
    return days > 0 ? t("shop.daysAndClock", { days, clock }) : clock;
  };
}
