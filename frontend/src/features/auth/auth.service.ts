import { api } from "@/services/api-client";
import { endpoints } from "@/services/endpoints";
import { forgetBrand } from "@/lib/brand-cache";
import { clearRequestCache } from "@/features/modules/module.service";
import type { AuthMeResponse, LoginResponse, AuthSession } from "@/types/api";

let meInFlight: ReturnType<typeof fetchMe> | null = null;
async function fetchMe() {
  const { data } = await api.get<AuthMeResponse>(endpoints.auth.me);
  return toAuthUser(data);
}

export const authService = {
  async login(payload: { email: string; password: string }) {
    const { data } = await api.post<LoginResponse>(endpoints.auth.login, payload);
    if (typeof window !== "undefined" && data.session) {
      forgetBrand(); // the last person's client colour must not paint this sign-in
      window.localStorage.setItem("tofaa-session", JSON.stringify(data.session));
    }
    return data;
  },
  /** Asked twice at the same moment (React runs effects twice in development), it calls the server once. */
  me() {
    meInFlight ??= fetchMe().finally(() => { meInFlight = null; });
    return meInFlight;
  },
  async logout() {
    try { await api.post(endpoints.auth.logout, {}); }
    finally { clearRequestCache(); if (typeof window !== "undefined") window.localStorage.removeItem("tofaa-session"); }
  },
  async updateProfile(payload: { fullName?: string; email?: string; mobileNumber?: string }) {
    const { data } = await api.patch<AuthMeResponse>(endpoints.auth.me, payload);
    clearRequestCache();
    return toAuthUser(data);
  },
  async resetPassword(newPassword: string) {
    await api.post(endpoints.auth.resetPassword, { newPassword });
  },
  async changePassword(currentPassword: string, newPassword: string) {
    await api.post(endpoints.auth.changePassword, { currentPassword, newPassword });
  },
  async refresh(refresh_token: string) {
    const { data } = await api.post<AuthSession>(endpoints.auth.refresh, { refresh_token });
    return data;
  }
};

export function toAuthUser(user: AuthMeResponse) {
  return {
    id: user.id,
    email: user.email,
    name: user.full_name || user.email,
    fullName: user.full_name || "",
    mobileNumber: typeof user.mobile_number === "string" && user.mobile_number ? user.mobile_number : null,
    avatarUrl: typeof user.avatar_url === "string" && user.avatar_url ? user.avatar_url : null,
    platformRole: user.role === "KAM" ? "TOFAA_TEAM" as const : user.role,
    tenant: user.tenant_id ? { id: user.tenant_id, name: user.tenant_name ?? "", type: user.tenant_type ?? undefined } : undefined,
    permissions: [],
    mustResetPassword: user.must_reset_password === true,
    clientRole: typeof user.client_role === "string" && user.client_role ? user.client_role : null
  };
}
