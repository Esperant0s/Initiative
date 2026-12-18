"use client";

import { useEffect, useState } from "react";

/**
 * A select of time zones. With no saved value it starts on the browser's own
 * time zone, so most people never need to touch it.
 */
export function TimezoneField({
  name,
  zones,
  defaultValue,
}: {
  name: string;
  zones: string[];
  defaultValue?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? "UTC");

  useEffect(() => {
    if (defaultValue) return;
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the browser's zone is only known after hydration
    if (detected && zones.includes(detected)) setValue(detected);
  }, [defaultValue, zones]);

  return (
    <select
      name={name}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-stone-900"
    >
      {zones.map((z) => (
        <option key={z} value={z}>
          {z.replaceAll("_", " ")}
        </option>
      ))}
    </select>
  );
}
