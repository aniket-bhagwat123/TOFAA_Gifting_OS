import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      // The same type scale, corners and shadows as TOFAA CRM. Sizes are in rem, so they follow the desktop scale in
      // globals.css. The two small sizes are nudged up to stay readable there.
      fontSize: { xs: ["0.8125rem", { lineHeight: "1.125rem" }], sm: ["0.90625rem", { lineHeight: "1.3125rem" }] },
      borderRadius: { xl: "0.875rem", "2xl": "1.25rem", "3xl": "1.75rem" },
      fontFamily: {
        sans: ["system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"]
      },
      colors: {
        ink: "#0F172A",
        muted: "#64748B",
        // CSS variables (defaults in globals.css), so a client's team can see their own company's colour.
        brand: { DEFAULT: "rgb(var(--brand) / <alpha-value>)", dark: "rgb(var(--brand-dark) / <alpha-value>)", soft: "rgb(var(--brand-soft) / <alpha-value>)" },
        canvas: "#F8FAFC",
        line: "#E2E8F0"
      },
      boxShadow: {
        soft: "0 1px 2px rgb(15 23 42 / 0.04), 0 4px 16px rgb(15 23 42 / 0.05)",
        float: "0 8px 30px rgb(15 23 42 / 0.12)",
        sheet: "0 -8px 40px rgb(15 23 42 / 0.18)"
      },
      transitionTimingFunction: {
        // Apple's sheet/drawer curve: fast start, long gentle settle
        sheet: "cubic-bezier(0.32, 0.72, 0, 1)"
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "sheet-in": { from: { opacity: "0", transform: "translateY(24px) scale(0.98)" }, to: { opacity: "1", transform: "none" } },
        "drawer-in": { from: { transform: "translateX(-100%)" }, to: { transform: "none" } },
        "rise-in": { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "none" } }
      },
      animation: {
        "fade-in": "fade-in 200ms ease-out both",
        "sheet-in": "sheet-in 380ms cubic-bezier(0.32,0.72,0,1) both",
        "drawer-in": "drawer-in 380ms cubic-bezier(0.32,0.72,0,1) both",
        "rise-in": "rise-in 420ms cubic-bezier(0.32,0.72,0,1) both"
      }
    }
  },
  plugins: []
};
export default config;
