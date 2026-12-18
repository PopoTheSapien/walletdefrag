/** The mark: the budget square after a defrag. Income blocks on the cool ramp on the left, spending on the warm
 *  ramp on the right, and the last fragment sliding into place. Fixed tones so it reads the same everywhere. */
const COOL = ["oklch(0.74 0.12 150)", "oklch(0.72 0.12 242)"];
const WARM = ["oklch(0.72 0.14 352)", "oklch(0.74 0.14 37)", "oklch(0.78 0.14 77)", "oklch(0.8 0.14 92)"];

export function Mark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
      <rect x="1" y="1" width="12" height="13" rx="2.6" fill={COOL[0]} />
      <rect x="1" y="16" width="12" height="7" rx="2.6" fill={COOL[1]} />
      <rect x="15" y="1" width="8" height="8" rx="2.4" fill={WARM[0]} />
      <rect x="15" y="11" width="8" height="6" rx="2.2" fill={WARM[1]} />
      <rect x="15" y="19" width="4.6" height="4" rx="1.6" fill={WARM[2]} />
      <rect x="20.6" y="20.4" width="2.4" height="2.4" rx="0.9" fill={WARM[3]} opacity="0.6" />
    </svg>
  );
}
