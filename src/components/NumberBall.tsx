interface NumberBallProps {
  value: number;
  variant?: "default" | "superstar" | "jolly" | "matched";
  size?: "sm" | "md";
}

export function NumberBall({ value, variant = "default", size = "md" }: NumberBallProps) {
  const formatted = String(value).padStart(2, "0");
  const sizeClass =
    size === "sm"
      ? "h-8 w-8 text-xs font-bold"
      : "h-10 w-10 sm:h-11 sm:w-11 text-sm sm:text-base font-extrabold";

  const colorClass =
    variant === "superstar"
      ? "bg-gradient-to-br from-amber-300 via-amber-400 to-yellow-600 text-slate-950 ring-2 ring-amber-300/60 shadow-md shadow-amber-500/20"
      : variant === "jolly"
        ? "bg-gradient-to-br from-sky-400 to-blue-600 text-white ring-2 ring-sky-300/50"
        : variant === "matched"
          ? "bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950 ring-2 ring-emerald-200 shadow-md shadow-emerald-500/30"
          : "bg-gradient-to-br from-slate-700 via-slate-800 to-slate-900 text-slate-50 ring-1 ring-white/15 shadow-sm";

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full tabular-nums select-none shrink-0 ${sizeClass} ${colorClass}`}
      aria-label={variant === "superstar" ? `SuperStar ${formatted}` : formatted}
    >
      {formatted}
    </span>
  );
}
