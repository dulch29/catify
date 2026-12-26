import { cn } from "@/lib/utils";

export interface SliderProps {
  value: number;
  max: number;
  min?: number;
  step?: number;
  onChange: (value: number) => void;
  onCommit?: (value: number) => void;
  disabled?: boolean;
  ariaLabel: string;
  className?: string;
}

export function Slider({
  value,
  max,
  min = 0,
  step = 1,
  onChange,
  onCommit,
  disabled = false,
  ariaLabel,
  className,
}: SliderProps) {
  const safeMax = Math.max(max, min + 0.0001);
  const clamped = Math.min(Math.max(value, min), safeMax);
  const pct = ((clamped - min) / (safeMax - min)) * 100;

  return (
    <div
      className={cn(
        "group relative flex h-4 w-full items-center select-none",
        disabled && "opacity-40 pointer-events-none",
        className
      )}
    >
      <div className="relative h-0.5 w-full overflow-hidden rounded-full bg-border">
        <div
          className="absolute inset-y-0 left-0 bg-brand"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div
        className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-foreground border border-border opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
        style={{ left: `${pct}%` }}
      />
      <input
        type="range"
        min={min}
        max={safeMax}
        step={step}
        value={clamped}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        onMouseUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
        onTouchEnd={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
        onKeyUp={(e) => onCommit?.(Number((e.target as HTMLInputElement).value))}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </div>
  );
}
