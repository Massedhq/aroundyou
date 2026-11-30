/* eslint-disable @next/next/no-img-element */
/** Brand logo (from the official Around You logo file). Picks the light- or dark-background variant automatically. */
export function LogoMark({ size = 32, title = "Around You" }: { size?: number; title?: string }) {
  return (
    <picture>
      <source srcSet="/logo-mark-dark.png" media="(prefers-color-scheme: dark)" />
      <img src="/logo-mark-light.png" alt={title} height={size} width={Math.round(size * 1.23)} />
    </picture>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark" aria-label="around you.">
      <LogoMark size={40} />
      <picture>
        <source srcSet="/wordmark-dark.png" media="(prefers-color-scheme: dark)" />
        <img src="/wordmark-light.png" alt="" height={26} width={153} />
      </picture>
    </span>
  );
}
