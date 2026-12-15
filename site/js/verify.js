// checks one day's proof, all in the browser: rehash every snapshot, rehash the manifest,
// then read the memo straight from solana (not from us) and look for the same hash.
// memos from 15 dec on also carry the day's numbers, recomputed here from the same files
import { dayNumbers, memoNumbers, readNumbers } from "./daynums.js";

// solana's own mainnet node turns away requests from web pages (403), so publicnode goes first
const RPCS = {
  devnet: ["https://api.devnet.solana.com"],
  "mainnet-beta": ["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"],
};
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const fetchHashed = async (url) => {
  const buf = await (await fetch(url, { cache: "no-store" })).arrayBuffer();
  return { hash: hex(await crypto.subtle.digest("SHA-256", buf)), buf };
};
const hashOf = async (url) => (await fetchHashed(url)).hash;

export const explorerTx = (p) => `https://explorer.solana.com/tx/${p.signature}${p.cluster === "mainnet-beta" ? "" : "?cluster=" + p.cluster}`;
export const explorerAddr = (p) => `https://explorer.solana.com/address/${p.signer}${p.cluster === "mainnet-beta" ? "" : "?cluster=" + p.cluster}`;

export async function loadProofs() {
  const res = await fetch("data/proofs.json", { cache: "no-store" });
  return res.ok ? res.json() : [];
}

export async function checkProof(proof, list) {
  list.textContent = "";
  const row = (label, ok, link, okText = "matches") => {
    const li = document.createElement("li");
    const left = document.createElement("span");
    left.textContent = label;
    if (link) {
      const a = document.createElement("a");
      a.href = link;
      a.target = "_blank";
      a.rel = "noopener";
      a.textContent = "see it on Solana";
      left.append(" ", a);
    }
    const b = document.createElement("b");
    b.className = ok ? "ok" : "bad";
    b.textContent = ok ? okText : "doesn't match";
    li.append(left, b);
    list.appendChild(li);
    return ok;
  };
  const manifest = await (await fetch(proof.manifest, { cache: "no-store" })).json();
  let all = true;
  const snaps = [];
  for (const f of manifest.files) {
    const got = await fetchHashed(f.file);
    snaps.push(JSON.parse(new TextDecoder().decode(got.buf)));
    all = row(f.file.split("/").pop() + " snapshot", got.hash === f.sha256) && all;
  }
  all = row("list of the day's snapshots", (await hashOf(proof.manifest)) === proof.manifestSha256) && all;
  let logs = [];
  for (const url of RPCS[proof.cluster] ?? RPCS.devnet) {
    try {
      const rpc = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTransaction", params: [proof.signature, { encoding: "json", maxSupportedTransactionVersion: 1, commitment: "confirmed" }] }),
      }).then((r) => r.json());
      logs = rpc.result?.meta?.logMessages ?? [];
      if (logs.length) break;
    } catch { /* try the next node */ }
  }
  const line = logs.find((l) => l.includes(proof.manifestSha256)) ?? "";
  all = row(`fingerprint written on Solana (${proof.cluster}, ${proof.day})`, !!line, explorerTx(proof)) && all;
  // the numbers in the memo, as read from solana, against the same numbers worked out from the files
  const claimed = readNumbers(line);
  if (Object.keys(claimed).length) {
    const mine = dayNumbers(snaps);
    const same = Object.keys(claimed).every((k) => mine[k] === claimed[k]);
    all = row(`numbers in the memo (${memoNumbers(claimed)}) worked out again from the files`, same) && all;
  }
  return all;
}
