"use client";
/** A client's team sees their own company's logo and colour after signing in. TOFAA staff keep the app's own look. */
import { useEffect, useState } from "react";
import { api } from "@/services/api-client";
import type { AuthUser } from "@/types/api";
import { forgetBrand, paintBrand, readBrand, saveBrand } from "./brand-cache";
import { brandVariables, isHex, logoColors } from "./brand-color";

export type ClientBranding = { name: string; logoUrl: string | null; brandColor: string | null; /** Set on the client by TOFAA; shown unless switched off. */ showSidebarName?: boolean };

export function useClientBranding(user: AuthUser | null, signedOut = false): ClientBranding | null {
  const clientId = user?.platformRole === "CLIENT" ? user.id : null;
  const [loaded, setLoaded] = useState<{ id: string; branding: ClientBranding } | null>(null);

  useEffect(() => {
    if (!clientId) return;
    let live = true;
    api.get("/auth/branding")
      .then(({ data }) => { const branding = (data?.data ?? null) as ClientBranding | null; if (live && branding?.name) setLoaded({ id: clientId, branding }); })
      .catch(() => undefined); // without it the remembered branding (or the app's own colours) stays
    return () => { live = false; };
  }, [clientId]);

  const mine = loaded && loaded.id === clientId ? loaded.branding : null;
  // What this browser saw last time, shown while the server is being asked.
  const remembered = clientId && typeof window !== "undefined" ? readBrand(clientId) : null;

  // No colour picked for this client: the main colour of their logo is used.
  const logo = mine && !isHex(mine.brandColor) ? mine.logoUrl : null;
  const [fromLogo, setFromLogo] = useState<{ url: string; color: string | null } | null>(null);
  useEffect(() => {
    if (!logo) return;
    let live = true;
    fetch(logo)
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error("logo not available"))))
      .then(logoColors)
      .then(([found]) => { if (live) setFromLogo({ url: logo, color: found ?? null }); }) // none: a white or light grey logo
      .catch(() => undefined);
    return () => { live = false; };
  }, [logo]);

  const settled = !!mine && (!logo || fromLogo?.url === logo); // the colour is known for certain
  const color = isHex(mine?.brandColor) ? mine.brandColor : logo && fromLogo?.url === logo ? fromLogo.color : null;

  // Set on the page itself so dialogs follow too, and remembered for the next refresh.
  useEffect(() => {
    if (!clientId || !settled || !mine) return;
    const variables = isHex(color) ? brandVariables(color) : {};
    paintBrand(variables);
    saveBrand({ userId: clientId, name: mine.name, logoUrl: mine.logoUrl, color, variables, showSidebarName: mine.showSidebarName });
  }, [clientId, settled, mine, color]);

  // Signed out, a TOFAA staff member, or another person on this browser: no client colour is left behind.
  useEffect(() => {
    if (signedOut || (user && user.platformRole !== "CLIENT")) forgetBrand();
    else if (clientId) paintBrand(readBrand(clientId)?.variables ?? null);
  }, [signedOut, user, clientId]);

  if (!clientId) return null;
  if (mine) return mine;
  if (remembered) return { name: remembered.name, logoUrl: remembered.logoUrl, brandColor: remembered.color, showSidebarName: remembered.showSidebarName };
  // The company's name is already known from sign-in, so the menu never flashes the TOFAA mark first.
  // The name itself waits until the server says whether it is to be shown.
  return user?.tenant?.name ? { name: user.tenant.name, logoUrl: null, brandColor: null, showSidebarName: false } : null;
}

const SKIP = new Set(["pvt", "private", "ltd", "limited", "llp", "inc", "co", "company", "and", "the"]);

/** "Horizon Peak Logistics Pvt. Ltd." -> "HPL". A one-word name gives its first two letters. */
export function shortName(name: string): string {
  const words = name.split(/[^A-Za-z0-9À-ɏऀ-ॿ]+/).filter(Boolean);
  const real = words.filter((w) => !SKIP.has(w.toLowerCase()));
  const used = real.length ? real : words;
  return (used.length === 1 ? used[0].slice(0, 2) : used.slice(0, 3).map((w) => w[0]).join("")).toUpperCase();
}
