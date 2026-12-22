"use client";

import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/**
 * LocalDateTime — shows a date + time in the time zone of the DEVICE
 * (a ship sees its own local time, the office sees Norway time).
 *
 * Location: components/LocalDateTime.tsx
 *
 * Before the page is loaded in the browser it shows UTC, so the server and the
 * browser draw the same text first (no hydration error) — same as HomeDashboard.
 */
export default function LocalDateTime({ iso }: { iso: string }) {
  // false on the server and during hydration, true in the browser afterwards
  const local = useSyncExternalStore(noSubscribe, () => true, () => false);

  const text = new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(local ? {} : { timeZone: "UTC" }),
  });

  return <time dateTime={iso}>{local ? text : `${text} UTC`}</time>;
}