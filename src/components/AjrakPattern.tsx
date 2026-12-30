/**
 * Original Sindhi-identity artwork, drawn as lightweight inline SVG.
 * AjrakPattern: a generated geometric tile (diamond + eight-point star +
 * dot grid) in deep madder red #8f1d2c, indigo #1d2a6b and white —
 * inspired by Ajrak block-print geometry, not copied from any artwork.
 * SindhiTopi: the arched Sindhi cap with a geometric band, as a hero accent.
 * Both are decorative (aria-hidden), static (reduced-motion safe), and meant
 * to sit at low opacity behind an overlay so text keeps AA contrast.
 */
const RED = "#8f1d2c";
const INDIGO = "#1d2a6b";
const WHITE = "#ffffff";
const GOLD = "#e8a13a";

/** One 96x96 tile: concentric diamonds, eight-point star, corner motifs. */
function Tile({ id }: { id: string }) {
  const dots = [12, 36, 60, 84];
  return (
    <pattern id={id} width="96" height="96" patternUnits="userSpaceOnUse">
      {/* dot grid */}
      {dots.map((x) => dots.map((y) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" fill={WHITE} opacity="0.55" />
      )))}
      {/* corner quarter-diamonds (tile seamlessly) */}
      {[[0, 0], [96, 0], [0, 96], [96, 96]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <path d={`M${x} ${y - 18} L${x + 18} ${y} L${x} ${y + 18} L${x - 18} ${y} Z`}
            fill="none" stroke={WHITE} strokeWidth="1.6" opacity="0.8" />
          <path d={`M${x} ${y - 9} L${x + 9} ${y} L${x} ${y + 9} L${x - 9} ${y} Z`} fill={RED} />
        </g>
      ))}
      {/* edge half-diamonds */}
      {[[48, 0], [48, 96], [0, 48], [96, 48]].map(([x, y]) => (
        <path key={`${x}-${y}`} d={`M${x} ${y - 8} L${x + 8} ${y} L${x} ${y + 8} L${x - 8} ${y} Z`}
          fill={INDIGO} stroke={WHITE} strokeWidth="1.2" />
      ))}
      {/* centre medallion: layered diamonds around an eight-point star */}
      <path d="M48 14 L82 48 L48 82 L14 48 Z" fill="none" stroke={WHITE} strokeWidth="2" />
      <path d="M48 22 L74 48 L48 74 L22 48 Z" fill="none" stroke={RED} strokeWidth="2.4" />
      <path d="M48 30 L66 48 L48 66 L30 48 Z" fill={INDIGO} opacity="0.85" />
      <g fill={WHITE}>
        <rect x="39" y="39" width="18" height="18" />
        <rect x="39" y="39" width="18" height="18" transform="rotate(45 48 48)" />
      </g>
      <circle cx="48" cy="48" r="5" fill={RED} />
      <circle cx="48" cy="48" r="2" fill={GOLD} />
    </pattern>
  );
}

export default function AjrakPattern({ className = "", id = "ajrak-tile" }:
  { className?: string; id?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" className={className}
      preserveAspectRatio="xMidYMid slice" viewBox="0 0 480 320">
      <defs><Tile id={id} /></defs>
      <rect width="480" height="320" fill={`url(#${id})`} />
    </svg>
  );
}

/** Thin decorative band (e.g. under the hero or above the footer). */
export function AjrakBand({ className = "h-3.5 w-full", id = "ajrak-band" }:
  { className?: string; id?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" className={className}
      preserveAspectRatio="none" viewBox="0 0 480 24">
      <defs>
        <pattern id={id} width="48" height="24" patternUnits="userSpaceOnUse">
          <rect width="48" height="24" fill={INDIGO} />
          <path d="M24 3 L36 12 L24 21 L12 12 Z" fill="none" stroke={WHITE} strokeWidth="1.6" />
          <path d="M24 7 L31 12 L24 17 L17 12 Z" fill={RED} />
          <circle cx="24" cy="12" r="1.8" fill={GOLD} />
          <path d="M0 6 L6 12 L0 18 Z M48 6 L42 12 L48 18 Z" fill={RED} />
          <circle cx="6" cy="12" r="1.4" fill={WHITE} />
          <circle cx="42" cy="12" r="1.4" fill={WHITE} />
        </pattern>
      </defs>
      <rect width="480" height="24" fill={`url(#${id})`} />
    </svg>
  );
}

/** Sindhi Topi: arched cap shape with an embroidered geometric band. */
export function SindhiTopi({ className = "h-28 w-auto" }: { className?: string }) {
  const bandDiamonds = [30, 55, 80, 105, 130, 155];
  return (
    <svg aria-hidden="true" focusable="false" className={className} viewBox="0 0 200 150" role="presentation">
      {/* cap body: gentle arch, slightly narrower at the crown */}
      <path d="M28 128 C24 74 44 30 100 24 C156 30 176 74 172 128 Z" fill={RED} />
      <path d="M28 128 C24 74 44 30 100 24 C156 30 176 74 172 128 Z"
        fill="none" stroke={WHITE} strokeWidth="2.5" opacity="0.9" />
      {/* inner arch line + crown medallion */}
      <path d="M42 126 C40 80 56 44 100 38 C144 44 160 80 158 126"
        fill="none" stroke={GOLD} strokeWidth="2" strokeDasharray="1 6" strokeLinecap="round" />
      <g transform="translate(100 66)">
        <path d="M0 -20 L15 0 L0 20 L-15 0 Z" fill="none" stroke={WHITE} strokeWidth="2" />
        <path d="M0 -12 L9 0 L0 12 L-9 0 Z" fill={INDIGO} />
        <g fill={WHITE}>
          <rect x="-5" y="-5" width="10" height="10" />
          <rect x="-5" y="-5" width="10" height="10" transform="rotate(45)" />
        </g>
        <circle r="2.4" fill={GOLD} />
      </g>
      {/* side mirror-work dots */}
      {[[58, 78], [142, 78], [48, 100], [152, 100]].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="5" fill="none" stroke={WHITE} strokeWidth="1.6" />
          <circle cx={x} cy={y} r="2" fill={GOLD} />
        </g>
      ))}
      {/* geometric band */}
      <path d="M26 128 L174 128 L174 142 L26 142 Z" fill={INDIGO} />
      <path d="M26 128 L174 128 M26 142 L174 142" stroke={WHITE} strokeWidth="2" />
      {bandDiamonds.map((x) => (
        <g key={x}>
          <path d={`M${x} 130.5 L${x + 7} 135 L${x} 139.5 L${x - 7} 135 Z`} fill={RED}
            stroke={WHITE} strokeWidth="1" />
          <circle cx={x} cy="135" r="1.4" fill={GOLD} />
        </g>
      ))}
    </svg>
  );
}
