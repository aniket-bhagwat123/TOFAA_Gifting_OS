"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type Banner, dashboardService } from "@/features/dashboard/dashboard.service";
import { cn } from "@/lib/utils";

const ROTATE_MS = 2500;
const MAX_SLIDES = 3;
const SWIPE_PX = 40;
const START = { index: 0, from: -1, step: 1 };

/**
 * The dashboard banner strip: up to three pictures managed in TOFAA CRM, for every client or for this one, sliding every
 * 2.5 seconds. Each has a wide 2156 × 198 picture and may have a phone (1080 × 216) and a tablet (1536 × 512) one.
 * The picture is always shown whole and scales with the screen.
 * Loaded once each time the page opens. Nothing is cached on the way, so the list always matches the CRM at that moment:
 * a banner uploaded there shows on the next page change, one deleted there is gone on the next page change.
 */
export function InsightBanner({ tenantId }: { tenantId?: string | null }) {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const [slide, setSlide] = useState(START);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const touchX = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBanners([]); // never show the previous client's banners while the next ones load
    setSlide(START);
    dashboardService.banners(tenantId)
      .then((next) => { if (!cancelled) setBanners(Array.isArray(next) ? next : []); })
      .catch(() => { if (!cancelled) setBanners([]); });
    return () => { cancelled = true; };
  }, [tenantId]);

  // A picture that no longer loads (deleted in the CRM a moment ago, or an expired link) is skipped, never shown broken;
  // a small-screen picture that fails falls back to the wide one. `broken` holds the addresses that failed.
  // Under "All clients" the same banner arrives once per client, so each id counts once.
  const usable = (url?: string | null) => (url && !broken.has(new URL(url, window.location.href).href) ? url : undefined);
  const shown = banners
    .filter((banner, at) => usable(banner.imageUrl) && banners.findIndex((other) => other.id === banner.id) === at)
    .slice(0, MAX_SLIDES)
    .map((banner) => ({ ...banner, mobile: usable(banner.mobileImageUrl), tablet: usable(banner.tabletImageUrl) }));
  // One height for all slides, taken from the tallest kind of picture on offer; a banner without it sits whole in the middle.
  const hasMobile = shown.some((banner) => banner.mobile);
  const hasTablet = shown.some((banner) => banner.tablet);
  const count = shown.length;
  const current = count ? slide.index % count : 0;
  const show = (index: number, step: number) => setSlide({ index: (index + count) % count, from: current, step });
  const go = (step: number) => show(current + step, step);

  // Restarts after every change, so a slide chosen by hand also stays for the full time.
  useEffect(() => {
    if (count < 2 || hovered || focused || touching || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => go(1), ROTATE_MS);
    return () => window.clearTimeout(timer);
  }, [count, current, hovered, focused, touching]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!count) return null;
  const arrow = "absolute top-1/2 z-10 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 text-ink shadow hover:bg-white sm:h-8 sm:w-8";

  return <section aria-label="Announcements" aria-roledescription="carousel"
    onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }} onPointerLeave={() => setHovered(false)}
    onFocus={(event) => setFocused(event.target.matches(":focus-visible"))}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <div className="relative">
      <div className={cn("relative aspect-[2156/198] w-full touch-pan-y overflow-hidden rounded-md sm:rounded-xl", hasMobile ? "max-sm:aspect-[5/1]" : hasTablet && "max-sm:aspect-[3/1]", hasTablet && "sm:max-lg:aspect-[3/1]")}
        onTouchStart={(event) => { touchX.current = event.touches[0].clientX; setTouching(true); }}
        onTouchCancel={() => { touchX.current = null; setTouching(false); }}
        onTouchEnd={(event) => {
          const moved = touchX.current === null ? 0 : event.changedTouches[0].clientX - touchX.current;
          touchX.current = null; setTouching(false);
          if (count > 1 && Math.abs(moved) >= SWIPE_PX) go(moved < 0 ? 1 : -1);
        }}>
        {shown.map((banner, at) => {
          const on = at === current;
          const leaving = !on && at === slide.from;
          // The animation and visibility sit on the wrapper; the browser picks one source and downloads only that.
          return <picture key={banner.id}
            className={cn("absolute inset-0 block", !on && !leaving && "invisible",
              on && slide.from >= 0 && (slide.step > 0 ? "banner-in-right" : "banner-in-left"),
              leaving && (slide.step > 0 ? "banner-out-left" : "banner-out-right"))}>
            {banner.mobile && <source media="(max-width: 639px)" srcSet={banner.mobile} />}
            {banner.tablet && <source media="(max-width: 1023px)" srcSet={banner.tablet} />}
            <img src={banner.imageUrl} alt={banner.title ?? ""} width={2156} height={198} draggable={false} aria-hidden={!on} className="h-full w-full object-contain"
              onError={(event) => { const failed = event.currentTarget.currentSrc || event.currentTarget.src; setBroken((previous) => new Set(previous).add(failed)); }} />
          </picture>;
        })}
      </div>
      {count > 1 && <>
        <button type="button" aria-label="Previous banner" onClick={() => go(-1)} className={`${arrow} left-1 sm:left-2`}><ChevronLeft size={16} /></button>
        <button type="button" aria-label="Next banner" onClick={() => go(1)} className={`${arrow} right-1 sm:right-2`}><ChevronRight size={16} /></button>
      </>}
    </div>
    {/* Under the picture: on a phone the strip is too short to carry the dots too. */}
    {count > 1 && <div className="flex justify-center">
      {shown.map((banner, at) => <button key={banner.id} type="button" aria-label={`Show banner ${at + 1} of ${count}`} aria-current={at === current}
        onClick={() => { if (at !== current) show(at, at > current ? 1 : -1); }} className="flex h-6 min-w-6 items-center justify-center px-1">
        <span className={cn("h-1.5 rounded-full transition-all", at === current ? "w-5 bg-brand" : "w-1.5 bg-slate-300")} />
      </button>)}
    </div>}
  </section>;
}
