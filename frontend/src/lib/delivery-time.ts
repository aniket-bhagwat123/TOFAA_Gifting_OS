// Delivery slots every 15 minutes in working hours, 10:00 AM to 9:00 PM, as 24-hour "HH:MM". The first is the default.
export const SLOTS = Array.from({ length: (21 - 10) * 4 + 1 }, (_, i) => { const mins = 10 * 60 + i * 15; return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`; });
export const DEFAULT_SLOT = "10:00";

/** True when the slot is already over on the chosen day (`YYYY-MM-DD`). */
export function slotPassed(date: string, slot: string, now = new Date()): boolean {
  const two = (n: number) => String(n).padStart(2, "0");
  return !!slot && date === `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}` && slot <= `${two(now.getHours())}:${two(now.getMinutes())}`;
}

/** 10:00 AM, or today's next open slot once 10:00 has gone by. Empty when no slot is left today. */
export function defaultTime(date: string, now = new Date()): string {
  return SLOTS.find((slot) => !slotPassed(date, slot, now)) ?? "";
}
