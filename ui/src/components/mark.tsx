// Twin of plugin/resources/icon/icon.svg's mark: a frame around a limiter curve, rising and
// settling under the ceiling's dashed line.
import { PRODUCT_NAME } from "../domain/product";

export function Mark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={PRODUCT_NAME}>
      <rect x="2" y="2" width="16" height="16" rx="3" strokeWidth="2" />
      <path d="M5.5 14.5 L10.2 9.8 C11.6 8.4 12.4 7.6 14.5 7.6" strokeWidth="1.8" />
      <path d="M5.5 5.6 H14.5" strokeWidth="1" strokeDasharray="1.2 1.4" />
    </svg>
  );
}
