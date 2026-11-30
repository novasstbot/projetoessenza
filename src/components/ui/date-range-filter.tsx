"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { computeRange, type DateRange } from "@/lib/date-range";

export type { DateRange };

type Preset = "hoje" | "semana" | "mes" | "personalizado";

export function DateRangeFilter({
  onChange,
  defaultPreset,
}: {
  onChange: (range: DateRange) => void;
  defaultPreset?: "hoje" | "semana" | "mes";
}) {
  const [preset, setPreset] = useState<Preset | null>(defaultPreset ?? null);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");

  function selectPreset(p: "hoje" | "semana" | "mes") {
    if (preset === p) {
      setPreset(null);
      onChange(null);
      return;
    }
    setPreset(p);
    onChange(computeRange(p));
  }

  function togglePersonalizado() {
    if (preset === "personalizado") {
      setPreset(null);
      onChange(null);
      return;
    }
    setPreset("personalizado");
    if (customFrom && customTo) onChange({ from: customFrom, to: customTo });
  }

  function updateCustom(from: string, to: string) {
    setCustomFrom(from);
    setCustomTo(to);
    if (from && to) onChange({ from, to });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        size="sm"
        variant={preset === "hoje" ? "default" : "outline"}
        onClick={() => selectPreset("hoje")}
      >
        Hoje
      </Button>
      <Button
        type="button"
        size="sm"
        variant={preset === "semana" ? "default" : "outline"}
        onClick={() => selectPreset("semana")}
      >
        Esta semana
      </Button>
      <Button
        type="button"
        size="sm"
        variant={preset === "mes" ? "default" : "outline"}
        onClick={() => selectPreset("mes")}
      >
        Este mês
      </Button>
      <Button
        type="button"
        size="sm"
        variant={preset === "personalizado" ? "default" : "outline"}
        onClick={togglePersonalizado}
      >
        Personalizado
      </Button>
      {preset === "personalizado" && (
        <div className="flex items-center gap-1.5">
          <Input
            type="date"
            value={customFrom}
            onChange={(e) => updateCustom(e.target.value, customTo)}
            className="w-36"
          />
          <span className="text-xs text-muted-foreground">até</span>
          <Input
            type="date"
            value={customTo}
            onChange={(e) => updateCustom(customFrom, e.target.value)}
            className="w-36"
          />
        </div>
      )}
    </div>
  );
}
