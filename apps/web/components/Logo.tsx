/** Original radar mark: a center dot (you), two awareness rings, and a sweep arc. */
export function LogoMark({ size = 32, title = "Around You" }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={title}>
      <circle cx="32" cy="32" r="30" fill="#101820" />
      <circle cx="32" cy="32" r="21" fill="none" stroke="#87939F" strokeOpacity=".55" strokeWidth="2" />
      <circle cx="32" cy="32" r="12" fill="none" stroke="#87939F" strokeOpacity=".8" strokeWidth="2" />
      <path d="M32 32 L32 4 A28 28 0 0 1 56.2 18 Z" fill="#D8F46A" fillOpacity=".28" />
      <path d="M32 4 A28 28 0 0 1 56.2 18" fill="none" stroke="#D8F46A" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="32" r="5" fill="#D8F46A" />
      <circle cx="45" cy="15" r="3" fill="#F6F7F4" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <LogoMark size={28} />
      <span>around you<span className="dot">.</span></span>
    </span>
  );
}
