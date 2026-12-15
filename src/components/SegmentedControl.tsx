"use client";

/** 分段切换（单选）：滑块跟随选中项平移，首页筛选与统计范围共用同一套样式 */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="relative flex rounded-full border-[1.5px] border-line bg-base-200/80 p-0.5"
    >
      <span
        aria-hidden
        className="absolute top-0.5 bottom-0.5 left-0.5 rounded-full bg-base-100 shadow-[0_1.5px_0_var(--line)] transition-transform duration-300 ease-out motion-reduce:transition-none"
        style={{
          width: `calc((100% - 0.25rem) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          className={`relative z-10 min-h-8 flex-1 rounded-full px-1 text-[11px] font-bold transition-colors ${
            o.value === value ? "text-base-content" : "text-muted hover:text-base-content"
          }`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
