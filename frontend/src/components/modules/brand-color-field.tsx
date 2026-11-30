"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Check, Pipette, Plus } from "lucide-react";
import { DEFAULT_COLOR, fromHsv, isHex, logoColors, readable, toHsv, type Hsv } from "@/lib/brand-color";
import { cn } from "@/lib/utils";

const RAINBOW = "conic-gradient(#8B3DFF, #3B82F6, #22D3EE, #4ADE80, #FACC15, #F87171, #EC4899, #8B3DFF)";
const HUES = "linear-gradient(to right, #F00, #FF0, #0F0, #0FF, #00F, #F0F, #F00)";
const HUE_SLIDER =
  "h-5 w-full cursor-pointer appearance-none rounded-full [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-transparent [&::-webkit-slider-thumb]:shadow-[0_0_0_1px_rgba(0,0,0,0.25),0_1px_4px_rgba(0,0,0,0.3)] [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-4 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-transparent";
const BALL = "press flex h-10 w-10 shrink-0 items-center justify-center rounded-full";

type EyeDropperWindow = Window & { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } };

/** `logo` is a newly chosen file; `savedLogoUrl` the one already on the client. With `pickFromSaved` (a client with no
 *  colour yet) the saved logo's main colour is selected; otherwise it only offers its colours. */
type Props = { logo: File | null; savedLogoUrl?: string | null; pickFromSaved?: boolean; value: string; onChange: (hex: string) => void };

async function download(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("logo not available");
  return response.blob();
}

/** Colour balls taken from the logo, then a ball that opens a full colour picker. */
export function BrandColorField({ logo, savedLogoUrl, pickFromSaved, value, onChange }: Props) {
  const [found, setFound] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(value));
  const [typed, setTyped] = useState(value);
  const [dropper, setDropper] = useState(false);
  const plus = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const now = useRef(value);
  now.current = value;
  const before = useRef<string | null>(null); // the colour from before a new logo was chosen

  // A new logo picks its own main colour, and removing it goes back. A saved colour is never replaced on opening.
  useEffect(() => {
    let live = true;
    const read = logo ? Promise.resolve<Blob>(logo) : savedLogoUrl ? download(savedLogoUrl) : null;
    (read ? read.then(logoColors).catch(() => []) : Promise.resolve([] as string[])).then((colors) => {
      if (!live) return;
      setFound(colors);
      if (logo) before.current = before.current ?? now.current;
      const next = logo ? colors[0] ?? DEFAULT_COLOR : before.current ?? (pickFromSaved ? colors[0] : null);
      if (!logo) before.current = null;
      if (next) change.current(next);
    });
    return () => { live = false; };
  }, [logo, savedLogoUrl, pickFromSaved]);

  // The square and slider keep their own position (a grey or black has no hue of its own to read back).
  useEffect(() => { setTyped(value); setHsv((current) => (fromHsv(current) === value ? current : toHsv(value))); }, [value]);
  useEffect(() => setDropper(!!(window as EyeDropperWindow).EyeDropper), []);

  useEffect(() => {
    if (!open) return;
    panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); // in case the top is scrolled out of view
    // Anything but the picker itself and the + ball (which toggles it) closes it. Heard on the way down (capture),
    // so a panel that stops the event cannot keep the picker open.
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !plus.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);

  const move = (patch: Partial<Hsv>) => {
    const next = { ...hsv, ...patch };
    setHsv(next);
    onChange(fromHsv(next));
  };
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const within = (x: number) => Math.min(1, Math.max(0, x));
    move({ s: within((event.clientX - box.left) / box.width), v: 1 - within((event.clientY - box.top) / box.height) });
  };
  const nudge = (event: KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, 0.02], ArrowDown: [0, -0.02] };
    const by = step[event.key];
    if (!by) return;
    event.preventDefault();
    move({ s: Math.min(1, Math.max(0, hsv.s + by[0])), v: Math.min(1, Math.max(0, hsv.v + by[1])) });
  };
  const type = (text: string) => {
    setTyped(text);
    const hex = text.trim().startsWith("#") ? text.trim() : `#${text.trim()}`;
    if (isHex(hex)) onChange(hex.toUpperCase());
  };
  const pickFromScreen = async () => {
    const Dropper = (window as EyeDropperWindow).EyeDropper;
    if (!Dropper) return;
    try { onChange((await new Dropper().open()).sRGBHex.toUpperCase()); } catch { /* cancelled */ }
  };

  const balls = found.length ? found : [DEFAULT_COLOR];
  const custom = !balls.includes(value);
  const applied = readable(value);

  return (
    <div className="space-y-3" role="group" aria-label="Brand colour"
      onKeyDown={(event) => { if (open && event.key === "Escape") { event.stopPropagation(); event.nativeEvent.stopImmediatePropagation(); setOpen(false); } }}>
      {/* the picker floats above this row, so it is the positioning parent */}
      <div className="relative flex flex-wrap items-start gap-3">
        {balls.map((hex) => (
          <div key={hex} className="flex flex-col items-center gap-1">
            <button type="button" onClick={() => onChange(hex)} aria-pressed={value === hex} aria-label={found.length ? `Logo colour ${hex}` : "Default colour"} title={hex}
              style={{ backgroundColor: hex }} className={cn(BALL, "ring-offset-2", value === hex && "ring-2 ring-slate-500")}>
              {value === hex && <Check size={18} className="text-white drop-shadow" />}
            </button>
            <span className="font-mono text-[10px] text-muted">{hex}</span>
          </div>
        ))}
        <button ref={plus} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Choose another colour" title="Choose another colour"
          style={{ background: RAINBOW }} className={cn(BALL, "ring-offset-2", (open || custom) && "ring-2 ring-slate-500")}>
          {/* a chosen colour of one's own shows in the middle of the ball */}
          <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white" style={{ backgroundColor: custom ? value : "#FFFFFF" }}>
            <Plus size={16} className={custom ? "text-white drop-shadow" : "text-ink"} />
          </span>
        </button>
        {dropper && (
          <button type="button" onClick={() => void pickFromScreen()} aria-label="Pick a colour from the screen" title="Pick a colour from the screen" className={cn(BALL, "border border-line bg-white text-ink hover:bg-slate-50")}>
            <Pipette size={18} />
          </button>
        )}
        <span className="ml-auto rounded-md px-3 py-1.5 text-xs font-semibold text-white" style={{ backgroundColor: applied }}>Preview {applied}</span>

        {open && (
          <div ref={panel} className="absolute bottom-full left-0 z-50 mb-2 w-72 max-w-full space-y-3 rounded-2xl border border-line/70 bg-white p-4 shadow-float">
            <div role="slider" tabIndex={0} aria-label="Saturation and brightness (arrow keys)" aria-valuenow={Math.round(hsv.s * 100)} aria-valuetext={value} onKeyDown={nudge}
              onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); point(event); }}
              onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) point(event); }}
              className="relative h-40 w-full cursor-crosshair touch-none rounded-xl"
              style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #FFF, hsl(${hsv.h} 100% 50%))` }}>
              <span className="pointer-events-none absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.25),0_1px_4px_rgba(0,0,0,0.3)]"
                style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, backgroundColor: value }} />
            </div>
            <input type="range" min={0} max={359} value={Math.round(hsv.h)} aria-label="Hue" className={HUE_SLIDER} style={{ background: HUES }}
              onChange={(event) => move({ h: Number(event.target.value), ...(hsv.s < 0.1 || hsv.v < 0.1 ? { s: 0.7, v: 0.8 } : {}) })} />
            <div className="flex gap-2">
              <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-line px-2.5 py-1.5 focus-within:border-brand">
                <span aria-hidden="true" className="h-6 w-6 shrink-0 rounded-full border border-line" style={{ backgroundColor: value }} />
                <input value={typed} maxLength={7} spellCheck={false} aria-label="Colour code" className="min-w-0 flex-1 bg-transparent font-mono uppercase outline-none"
                  onChange={(event) => type(event.target.value)} onBlur={() => setTyped(value)}
                  onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setOpen(false); } }} />
              </label>
              {dropper && (
                <button type="button" onClick={() => void pickFromScreen()} aria-label="Pick a colour from the screen" className="press flex w-11 shrink-0 items-center justify-center rounded-xl border border-line text-ink hover:bg-slate-50">
                  <Pipette size={18} />
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-muted">
        {found.length ? "All colours from the logo. Use the + ball for any other colour." : logo || savedLogoUrl ? "No colours found in this logo (black, white or grey). Use the + ball." : "Upload a logo to see its colours, or use the + ball."}
        {applied !== value.toUpperCase() && " Very light colours are deepened a little so button text stays readable."}
      </p>
    </div>
  );
}
