/**
 * "All clients": TOFAA staff can look at every client at once. Screens then use the client id "all", and this adapter
 * turns each such request into real ones, so the server's own access rules apply to every client:
 *  - reading asks about each client, all in one /batch call, and combines the answers (combine.ts);
 *  - reading or changing one record goes to the client that record belongs to;
 *  - adding something new, when nothing in it says whose it is, asks which client it is for.
 */
import axios, { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import { combine, pagesNeeded, type Answer, type Query } from "./combine";

export const ALL_CLIENTS = "all";
export type ClientOption = { id: string; name: string };

const PATH = /^\/tenants\/all(?=\/|$)/;
const UUID = /[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g;
const OWNED_KEYS = ["id", "recipientId", "eventId", "occasionId", "requestId", "groupId"];
const BATCH_SIZE = 100; // the most the server takes in one call
const BATCH_TIMEOUT_MS = 60000;
const REUSE_MS = 5000; // a run of saves (an import) asks once

let clients: ClientOption[] = [];
/** Record id -> the client it belongs to; null when several share it (a TOFAA festival). */
const owners = new Map<string, string | null>();
let chooser: (() => Promise<string | null>) | null = null;
let asking: Promise<string | null> | null = null;
let answered: { tenantId: string; at: number } | null = null;

export function setClients(list: ClientOption[]) { clients = list; }
/** The client a record seen under "All clients" belongs to, when known. */
export const ownerOf = (id?: string | null) => (id ? owners.get(id) ?? undefined : undefined);
export function setClientChooser(ask: (() => Promise<string | null>) | null) { chooser = ask; }

function remember(value: unknown, tenantId: string) {
  if (Array.isArray(value)) return value.forEach((item) => remember(item, tenantId));
  if (!value || typeof value !== "object") return;
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== "string") remember(item, tenantId);
    else if (OWNED_KEYS.includes(key)) owners.set(item, owners.has(item) && owners.get(item) !== tenantId ? null : tenantId);
  }
}

/** The clients named by the record ids found in a request (its address, filters or body). */
function ownersOf(...parts: unknown[]): string[] {
  const ids = JSON.stringify(parts.map((p) => (typeof p === "string" || (p && Object.getPrototypeOf(p) === Object.prototype) ? p : null))).match(UUID) ?? [];
  return [...new Set(ids.map((id) => owners.get(id)).filter((t): t is string => !!t))];
}

const parse = (data: unknown) => { if (typeof data !== "string") return data; try { return JSON.parse(data); } catch { return data; } };
const refuse = (config: InternalAxiosRequestConfig, message: string) =>
  new AxiosError(message, "ERR_ALL_CLIENTS", config, undefined, { data: { message }, status: 400, statusText: "Bad Request", headers: {}, config });

/** Sends several reads as one /batch call and gives back each one's own response or error, in the same order. */
async function readMany(send: AxiosAdapter, original: InternalAxiosRequestConfig, configs: InternalAxiosRequestConfig[]): Promise<PromiseSettledResult<AxiosResponse>[]> {
  if (configs.length === 1) return Promise.allSettled([send(configs[0])]);
  const out: PromiseSettledResult<AxiosResponse>[] = [];
  for (let start = 0; start < configs.length; start += BATCH_SIZE) {
    const chunk = configs.slice(start, start + BATCH_SIZE);
    const headers = AxiosHeaders.from(original.headers);
    headers.set("Content-Type", "application/json");
    const requests = chunk.map(({ url, params, paramsSerializer }) => ({ path: axios.getUri({ url, params, paramsSerializer }) }));
    let response: AxiosResponse;
    try {
      response = await send({ ...original, method: "post", url: "/batch", params: undefined, data: JSON.stringify({ requests }), headers, timeout: BATCH_TIMEOUT_MS });
    } catch (error) {
      // Reported against the read that was asked for, so the usual sign-in renewal and retry repeat that read.
      if (!axios.isAxiosError(error)) throw error;
      throw new AxiosError(error.message, error.code, original, error.request, error.response);
    }
    const { results } = parse(response.data) as { results: { status: number; body: unknown }[] };
    chunk.forEach((config, index) => {
      const { status, body } = results[index];
      const own: AxiosResponse = { ...response, status, data: body, config };
      out.push(status < 400 ? { status: "fulfilled", value: own }
        : { status: "rejected", reason: new AxiosError(`Request failed with status code ${status}`, AxiosError.ERR_BAD_RESPONSE, original, undefined, own) });
    });
  }
  return out;
}

async function pickClient(): Promise<string | null> {
  if (answered && Date.now() - answered.at < REUSE_MS) { answered.at = Date.now(); return answered.tenantId; }
  if (!chooser) return null;
  asking ??= chooser().finally(() => { asking = null; });
  const tenantId = await asking;
  if (tenantId) answered = { tenantId, at: Date.now() };
  return tenantId;
}

export function allClientsAdapter(send: AxiosAdapter): AxiosAdapter {
  return async (config) => {
    const url = config.url ?? "";
    const query = (config.params ?? {}) as Query;
    const inPath = PATH.test(url);
    if (!inPath && query.tenantId !== ALL_CLIENTS) return send(config);

    const forClient = (tenantId: string, params: Query = query): InternalAxiosRequestConfig => ({
      ...config, url: url.replace(PATH, `/tenants/${tenantId}`), params: inPath ? params : { ...params, tenantId },
    });
    const named = ownersOf(url, query, parse(config.data));

    if ((config.method ?? "get").toLowerCase() !== "get") {
      if (named.length > 1) throw refuse(config, "These belong to different clients. Choose items of one client at a time.");
      const tenantId = named[0] ?? await pickClient();
      if (!tenantId) throw refuse(config, "Choose a client to continue.");
      const response = await send(forClient(tenantId));
      remember(parse(response.data), tenantId);
      return response;
    }

    const targets = named.length ? clients.filter((c) => named.includes(c.id)) : clients;
    if (!targets.length) throw refuse(config, "There are no clients to show yet.");
    const single = !!url.match(UUID) && !named.length; // one record whose client is not known yet: ask until found
    const paging = single ? null : pagesNeeded(query);
    const asked = targets.map((client) => ({ client, bodies: [] as unknown[], response: null as AxiosResponse | null, error: null as unknown, done: false }));
    // One round per page: every client still having rows is asked together.
    for (let page = 1; page <= (paging?.pages ?? 1); page++) {
      const waiting = asked.filter((a) => !a.done);
      if (!waiting.length) break;
      const answers = await readMany(send, config, waiting.map((a) => forClient(a.client.id, paging ? { ...query, page, limit: paging.limit } : query)));
      answers.forEach((answer, index) => {
        const entry = waiting[index];
        if (answer.status === "rejected") { entry.error = answer.reason; entry.done = true; return; }
        entry.response = answer.value;
        const body = parse(answer.value.data) as { items?: unknown[]; data?: { items?: unknown[] } } | undefined;
        entry.bodies.push(body);
        if (paging && ((body?.data?.items ?? body?.items)?.length ?? 0) < paging.limit) entry.done = true; // nothing further
      });
    }
    const results = asked.map(({ client, bodies, response, error }): PromiseSettledResult<{ response: AxiosResponse; answer: Answer }> => {
      if (error) return { status: "rejected", reason: error };
      // Further pages only add rows: join them to the first, keeping its totals.
      const [first, ...rest] = bodies as { items?: unknown[]; data?: { items?: unknown[] } }[];
      for (const more of rest) {
        const into = first?.data?.items ?? first?.items;
        into?.push(...(more?.data?.items ?? more?.items ?? []));
      }
      remember(first, client.id);
      return { status: "fulfilled", value: { response: response!, answer: { tenantId: client.id, tenantName: client.name, body: first } } };
    });

    const found = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    const failures = results.flatMap((r) => (r.status === "rejected" ? [r.reason] : []));
    // An expired sign-in must reach the usual renewal, not look like an empty list.
    const expired = failures.find((e) => axios.isAxiosError(e) && e.response?.status === 401);
    if (expired) throw expired;
    if (!found.length) throw failures[0];
    const data = single ? found[0].answer.body : combine(found.map((f) => f.answer), url.replace(PATH, ""), query);
    return { ...found[0].response, data, config };
  };
}
