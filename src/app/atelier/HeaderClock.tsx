"use client";

import { useEffect, useState } from "react";
import { Icon } from "./ui";
import { useIntlTag } from "@/lib/i18n/client";

/** "jeu. 26 nov. · 10:24" — heure de Floride, en direct */
export default function HeaderClock() {
  const tag = useIntlTag();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <span className="af-header__clock" />;
  const tz = "America/New_York";
  const day = now.toLocaleDateString(tag, { weekday: "short", day: "numeric", month: "short", timeZone: tz });
  const time = now.toLocaleTimeString(tag, { hour: "2-digit", minute: "2-digit", timeZone: tz });
  return (
    <span className="af-header__clock">
      <Icon name="clock" size={18} />
      {day} · {time}
    </span>
  );
}
