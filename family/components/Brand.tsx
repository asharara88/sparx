import art from "@/lib/brand/art.json";

/**
 * elnunu: a seated teddy bear, head tilted, arms round its tummy, in cocoa and ivory, and the
 * name as one lowercase word in rounded letters (Mido's artwork, 8 December; docs/BRAND.md).
 * Both are drawn from the traced paths in lib/brand/art.json, inline, so they take any size
 * and never load. The letters are artwork, not a font: nothing else is set in them.
 */
const COCOA = art.cocoa;
const IVORY = art.ivory;

/** The bear alone, in the text colour: its eyes, nose and tummy are see-through. */
export function Bear({ size = 32, className = "", title = "elnunu" }: { size?: number; className?: string; title?: string }) {
  return (
    <svg viewBox={art.bear.viewBox} height={size} width={(size * art.bear.width) / art.bear.height} className={className} role="img" aria-label={title}>
      <path d={art.bear.d} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

/** The app icon: the ivory bear on a cocoa tile. On the dark and night themes it flips by itself (--mark-bg, --mark-fg in globals.css); `reversed` forces the cocoa bear on ivory. */
export function Mark({ size = 32, className = "", title = "elnunu", reversed = false }: { size?: number; className?: string; title?: string; reversed?: boolean }) {
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} className={className} role="img" aria-label={title}>
      <rect width="512" height="512" rx="132" style={{ fill: reversed ? IVORY : `var(--mark-bg, ${COCOA})` }} />
      <svg x="106" y="75" width="300" height="362" viewBox={art.bear.viewBox}>
        <path d={art.bear.d} fillRule="evenodd" style={{ fill: reversed ? COCOA : `var(--mark-fg, ${IVORY})` }} />
      </svg>
    </svg>
  );
}

/** The name, as drawn. It scales with the font size, like text, and takes the brand colour (--brand) unless one is set. */
export function Name({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <span className={`wordmark ${className}`} style={style} lang="en">
      <svg viewBox={art.word.viewBox} role="img" aria-label="elnunu">
        <path d={art.word.d} fill="currentColor" fillRule="evenodd" />
      </svg>
    </span>
  );
}

const AR = art.wordAr;

/**
 * The Arabic name, drawn to match the Latin letters (one weight, round ends), in the same colour.
 * Not typed: no font. Its box is the Latin name's height and ends on the same line, so at one font
 * size the strokes are as thick and the alef as tall as the Latin "l"; the tails of its two waws
 * hang below the box (overflow visible in globals.css), as a "y" would.
 */
export function NameArabic({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <span className={`wordmark-ar ${className}`} style={style} lang="ar">
      <svg viewBox={AR.viewBox} role="img" aria-label="النونو">
        <path d={AR.d} fill="none" stroke="currentColor" strokeWidth={AR.stroke} strokeLinecap="round" strokeLinejoin="round" />
        {AR.dots.map(([cx, cy, r]) => (
          <circle key={cx} cx={cx} cy={cy} r={r} fill="currentColor" />
        ))}
      </svg>
    </span>
  );
}

/** Mark plus the Latin name. `size` is the mark; the name scales with it. */
export function Wordmark({ size = 28, className = "", arabic = false }: { size?: number; className?: string; arabic?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Mark size={size} />
      <Name style={{ fontSize: size * 0.9 }} />
      {arabic && <NameArabic style={{ fontSize: size * 0.9 }} />}
    </span>
  );
}
