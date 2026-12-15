import { createHash } from "node:crypto";

export type Fetched = {
  url: string;
  at: string;
  sha256: string;
  text: string;
  bytes: Uint8Array;
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const sha256 = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");

// fetch with a few retries. keeps the raw bytes + hash so every number can be traced back
export async function grab(url: string, headers: Record<string, string> = {}, tries = 3, body?: string): Promise<Fetched> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        method: body ? "POST" : "GET",
        body,
        headers: { "user-agent": "aslibhav/0.1", accept: "*/*", ...(body ? { "content-type": "application/json" } : {}), ...headers },
        redirect: "follow",
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 429) {
        // rate limited, back off and try again
        await sleep(20_000 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error(`${res.status} from ${url}`);
      const bytes = new Uint8Array(await res.arrayBuffer());
      return { url, at: new Date().toISOString(), sha256: sha256(bytes), text: new TextDecoder().decode(bytes), bytes };
    } catch (e) {
      lastErr = e;
      await sleep(2_000 * (i + 1));
    }
  }
  throw lastErr ?? new Error(`gave up on ${url}`);
}
