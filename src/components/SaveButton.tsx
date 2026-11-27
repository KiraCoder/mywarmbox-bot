"use client";

import { useFormStatus } from "react-dom";
import { useEffect, useRef, useState } from "react";

export function SaveButton({ label = "Сохранить" }: { label?: string }) {
  const { pending } = useFormStatus();
  const [saved, setSaved] = useState(false);
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !pending) { setSaved(true); const t = setTimeout(() => setSaved(false), 2000); return () => clearTimeout(t); }
    was.current = pending;
  }, [pending]);
  return (
    <button className="btn-primary w-full shadow-lg" disabled={pending}>
      {pending ? "Сохраняем…" : saved ? "Сохранено ✓" : label}
    </button>
  );
}
