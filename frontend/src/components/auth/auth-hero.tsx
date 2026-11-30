import { Cake, Check, Gift, Heart } from "lucide-react";

/**
 * The sign-in art for Gifting OS: a gift calendar with the coming occasions, the person a gift is for, a delivery
 * tick and a wrapped gift. Pure HTML/SVG in percentages, so it scales cleanly from a phone banner to a 4K panel.
 */
export function AuthHero({ className }: { className?: string }) {
  const marked: Record<number, string> = { 4: "#F59E0B", 10: "#E11D48", 17: "#0B6B57" };
  return (
    <div className={className} aria-hidden="true">
      <div className="relative aspect-[10/9] w-full [container-type:inline-size]">
        {/* glow, orbit and dots */}
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 500 450">
          <circle cx="250" cy="220" r="205" fill="#FFFFFF" opacity="0.04" />
          <circle cx="250" cy="220" r="170" fill="none" stroke="#FFFFFF" strokeOpacity="0.24" strokeWidth="1.5" strokeDasharray="3 5" />
          <circle cx="250" cy="220" r="128" fill="#FFFFFF" opacity="0.06" />
          <circle cx="92" cy="92" r="5" fill="#CFE6E0" opacity="0.85" />
          <circle cx="446" cy="226" r="5" fill="#CFE6E0" opacity="0.85" />
          <circle cx="82" cy="386" r="4" fill="#CFE6E0" opacity="0.6" />
          <path d="M436 372 C 439 390, 444 395, 462 398 C 444 401, 439 406, 436 424 C 433 406, 428 401, 410 398 C 428 395, 433 390, 436 372 Z" fill="#FFFFFF" />
        </svg>

        {/* gift calendar */}
        <div className="absolute left-[20%] top-[14%] w-[56%] rounded-[5cqw] bg-white p-[3.5cqw] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.55)]">
          <div className="flex items-center justify-between">
            <span className="h-[2.2cqw] w-[18cqw] rounded-full bg-[#0B6B57]" />
            <span className="flex gap-[1.2cqw]"><span className="h-[2.6cqw] w-[2.6cqw] rounded-full bg-[#E6F2EF]" /><span className="h-[2.6cqw] w-[2.6cqw] rounded-full bg-[#E6F2EF]" /></span>
          </div>
          <div className="mt-[3cqw] grid grid-cols-7 gap-[1.2cqw]">
            {Array.from({ length: 21 }, (_, day) => (
              <span key={day} className="flex aspect-square items-center justify-center rounded-[1.6cqw] text-white" style={{ background: marked[day] ?? "#F1F6F4" }}>
                {marked[day] && <Gift className="h-[60%] w-[60%]" strokeWidth={2.4} />}
              </span>
            ))}
          </div>
          <div className="mt-[3cqw] space-y-[2cqw]">
            {([[Cake, "#FEF3C7", "#B45309", 62], [Heart, "#FFE4E6", "#BE123C", 46]] as const).map(([Icon, soft, strong, width], i) => (
              <div key={i} className="flex items-center gap-[2.2cqw] rounded-[2.6cqw] bg-[#F5F9F8] p-[1.8cqw]">
                <span className="flex h-[6cqw] w-[6cqw] shrink-0 items-center justify-center rounded-[1.8cqw]" style={{ background: soft, color: strong }}><Icon className="h-[60%] w-[60%]" strokeWidth={2.4} /></span>
                <div className="flex-1 space-y-[1cqw]">
                  <span className="block h-[1.4cqw] rounded-full bg-[#CFE6E0]" style={{ width: `${width}%` }} />
                  <span className="block h-[1.2cqw] w-[34%] rounded-full bg-[#E6F2EF]" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* the person the gift is for */}
        <div className="animate-float absolute left-[64%] top-[7%] flex w-[31%] items-center gap-[2cqw] rounded-[4cqw] bg-white p-[2.4cqw] shadow-[0_18px_36px_-14px_rgba(0,0,0,0.5)]">
          <span className="relative h-[8cqw] w-[8cqw] shrink-0 overflow-hidden rounded-full bg-[#CFE6E0]">
            <span className="absolute left-1/2 top-[18%] h-[36%] w-[36%] -translate-x-1/2 rounded-full bg-[#0B6B57]" />
            <span className="absolute bottom-[-18%] left-1/2 h-[52%] w-[70%] -translate-x-1/2 rounded-full bg-[#0B6B57]" />
          </span>
          <div className="flex-1 space-y-[1.2cqw]">
            <span className="block h-[1.5cqw] w-[85%] rounded-full bg-[#0B2B24]" />
            <span className="block h-[1.2cqw] w-[55%] rounded-full bg-[#CFE6E0]" />
          </div>
        </div>

        {/* delivered */}
        <div className="animate-float-slow absolute left-[67%] top-[66%] flex w-[27%] items-center gap-[2cqw] rounded-[4cqw] bg-white p-[2.4cqw] shadow-[0_18px_36px_-14px_rgba(0,0,0,0.5)]">
          <span className="flex h-[7cqw] w-[7cqw] shrink-0 items-center justify-center rounded-full bg-[#22B35E] text-white"><Check className="h-[60%] w-[60%]" strokeWidth={3} /></span>
          <div className="flex-1 space-y-[1.2cqw]">
            <span className="block h-[1.5cqw] w-[80%] rounded-full bg-[#0B2B24]" />
            <span className="block h-[1.2cqw] w-[100%] rounded-full bg-[#CFE6E0]" />
          </div>
        </div>

        {/* wrapped gift */}
        <svg className="animate-float-slow absolute left-[0%] top-[68%] w-[23%] drop-shadow-[0_16px_24px_rgba(0,0,0,0.35)]" viewBox="0 0 100 100">
          <rect x="8" y="38" width="84" height="56" rx="8" fill="#FFFFFF" />
          <rect x="4" y="30" width="92" height="18" rx="6" fill="#F4F8F7" />
          <rect x="44" y="30" width="12" height="64" fill="#F59E0B" />
          <path d="M50 30 C 36 8, 14 12, 22 26 C 26 32, 40 32, 50 30 Z" fill="none" stroke="#F59E0B" strokeWidth="6" strokeLinejoin="round" />
          <path d="M50 30 C 64 8, 86 12, 78 26 C 74 32, 60 32, 50 30 Z" fill="none" stroke="#F59E0B" strokeWidth="6" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}
