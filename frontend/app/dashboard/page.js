"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const CorbelDashboard = dynamic(
  () => import("@/components/ui/corbel-sales-dashboard"),
  { ssr: false }
);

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

export default function DashboardPage() {
  const dark = usePageDark();
  return (
    <div className="min-h-screen w-full" suppressHydrationWarning>
      <CorbelDashboard
        storeName="Asha Traders"
        ownerName="Owner"
        palette="mono"
        theme={dark ? "dark" : "light"}
      />
    </div>
  );
}
