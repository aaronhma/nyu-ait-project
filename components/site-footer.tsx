import { FooterRays } from "@/components/footer-rays";
import logo from "@/public/logo.png";

// Where the letters sit in public/logo.png, which has clear space around
// them, measured on the file at 925 by 250. Only the proportions are used, so
// a larger export of the same drawing needs no change here.
const FILE = { width: 925, height: 250 };
const LETTERS = { left: 36, top: 37, width: 861 };
// The row of the file where the page ends: partway down the tails of the p, y
// and g, low enough that the g keeps its hook.
const CUT = 197;
const SHOWN = CUT - LETTERS.top;

export function SiteFooter() {
  return (
    // It has no background of its own: the page's shows through, on either
    // theme. Nothing is clipped at its top, so the rays can rise past its
    // border.
    <footer className="relative isolate mt-16 border-t border-line">
      {/* Light that rises behind the wordmark as the footer scrolls into view. */}
      <FooterRays />
      <div className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 sm:pt-20 lg:px-8">
        {/* Set in the mono face the site keeps for its numbers, and held to a
            width that breaks it into even lines. */}
        <p className="max-w-3xl font-mono text-2xl leading-tight font-bold tracking-tight text-balance text-ink sm:text-3xl lg:text-4xl">
          The world&apos;s best prediction market trading terminal.
        </p>
        {/* The wordmark, as wide as the page's column and cut off by its end.
            The logo is the mask and the text color is the fill, so it suits
            both themes. The fill is solid at the foot and thins toward the
            top, where the letters melt into the light. The mask is sized and
            placed so the box holds just the letters. */}
        <div
          role="img"
          aria-label="Polytrading"
          className="mt-4 bg-linear-to-t from-ink to-ink/20 mask-no-repeat sm:mt-6 print:hidden"
          style={{
            aspectRatio: `${LETTERS.width} / ${SHOWN}`,
            maskImage: `url(${logo.src})`,
            maskSize: `${(FILE.width / LETTERS.width) * 100}% auto`,
            maskPosition: `${(LETTERS.left / (FILE.width - LETTERS.width)) * 100}% ${(LETTERS.top / (FILE.height - SHOWN)) * 100}%`,
          }}
        />
      </div>
    </footer>
  );
}
