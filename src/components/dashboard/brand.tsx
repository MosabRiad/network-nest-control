/**
 * The platform's mark and written name. Both are files in public/ so the VPS build serves
 * them itself.
 */
export function BrandMark({ size = 42 }: { size?: number }) {
  return (
    <span className="brand-symbol has-logo" style={{ width: size, height: size }}>
      <img src="/karty-icon.png" alt="" width={size} height={size} decoding="async" />
    </span>
  );
}

/** The wordmark is 975 x 380. */
export function BrandName({ height = 38 }: { height?: number }) {
  return (
    <img
      className="brand-name"
      src="/karty-wordmark.png"
      alt="كرتي اونلاين"
      width={Math.round((height * 975) / 380)}
      height={height}
      style={{ height }}
      decoding="async"
    />
  );
}
