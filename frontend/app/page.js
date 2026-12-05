"use client";

import { useEffect } from "react";

export default function HomePage() {
  useEffect(() => {
    window.location.replace("/landing/index.html");
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#060608] text-sm text-[#a6a6ad]">
      Loading Vendora AI...
    </div>
  );
}
