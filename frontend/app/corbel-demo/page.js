"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const CorbelDashboard = dynamic(
  () => import("@/components/ui/corbel-sales-dashboard"),
  { ssr: false }
);

const settings = {
  storeName: "Corbel Supply Co.",
  ownerName: "Mara Reyes",
  palette: "mono",
};

/** Opens light (Corbel's default look), then follows the page's `dark` class only when it changes. */
function usePageDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    let last = html.classList.contains("dark");
    const mo = new MutationObserver(() => {
      const now = html.classList.contains("dark");
      if (now !== last) {
        last = now;
        setDark(now);
      }
    });
    mo.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

const PALETTES = ["mono", "pastel", "ocean", "sage"];

export default function CorbelDemoPage() {
  const dark = usePageDark();
  const palette = PALETTES.find((p) => p === settings.palette) ?? "mono";
  return (
    <div className="min-h-screen w-full" suppressHydrationWarning>
      <CorbelDashboard
        storeName={settings.storeName}
        ownerName={settings.ownerName}
        palette={palette}
        theme={dark ? "dark" : "light"}
      />
    </div>
  );
}
