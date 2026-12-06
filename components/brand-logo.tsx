import Image from "next/image";
import Link from "next/link";

export function BrandLogo({
  href = "/",
  compact = false,
  invert = false,
}: {
  href?: string;
  compact?: boolean;
  invert?: boolean;
}) {
  return (
    <Link href={href} className="inline-flex items-center gap-3 no-underline">
      <Image
        src="/brand/wfm-commons-logo.png"
        alt="WFM Commons"
        width={compact ? 40 : 52}
        height={compact ? 40 : 52}
        className="h-10 w-10 object-contain sm:h-12 sm:w-12"
        priority
      />
      <span className="leading-none">
        <span
          className={`block text-lg font-extrabold tracking-tight sm:text-xl ${
            invert ? "text-white" : "text-navy"
          }`}
        >
          WFM
        </span>
        <span
          className={`mt-0.5 block text-[0.68rem] font-semibold tracking-[0.22em] uppercase ${
            invert ? "text-sky" : "text-[color:var(--commons-blue)]"
          }`}
        >
          Commons
        </span>
      </span>
    </Link>
  );
}
