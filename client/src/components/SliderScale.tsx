interface SliderScaleTick {
  /** The value on the slider's own scale that this label marks. */
  value: number;
  /** What to print under that point. */
  label: string;
}

interface SliderScaleProps {
  min: number;
  max: number;
  ticks: SliderScaleTick[];
  className?: string;
}

/**
 * Tick labels for a Slider, positioned where their values actually sit.
 *
 * Laying these out with `justify-between` spaces the labels evenly, which is
 * only correct when the tick values happen to be evenly spaced across the
 * range. Otherwise every interior label lands somewhere its value isn't — on a
 * 0-500 ms slider the "50 ms" label sits a third of the way along, so a thumb
 * showing 160 ms appears to be parked on it. The numbers were right and the
 * ruler underneath them was wrong.
 */
export default function SliderScale({
  min,
  max,
  ticks,
  className = '',
}: SliderScaleProps) {
  const span = max - min;

  return (
    <div
      className={`relative h-4 text-xs text-muted-foreground ${className}`}
      aria-hidden="true"
    >
      {ticks.map(({ value, label }) => {
        const percent = span === 0 ? 0 : ((value - min) / span) * 100;
        const clamped = Math.max(0, Math.min(100, percent));

        // Keep the end labels inside the track instead of hanging off it
        const transform =
          clamped <= 0
            ? 'none'
            : clamped >= 100
              ? 'translateX(-100%)'
              : 'translateX(-50%)';

        return (
          <span
            key={`${value}-${label}`}
            className="absolute whitespace-nowrap"
            style={{ left: `${clamped}%`, transform }}
          >
            {label}
          </span>
        );
      })}
    </div>
  );
}
