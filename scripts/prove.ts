// writes one fingerprint per day on solana: a manifest of every snapshot that day, hashed,
// goes into a memo. anyone can recompute it from the files and compare.
//   npm run prove              -> yesterday (utc), once the day is complete. skips if already done
//   npm run prove -- 2026-12-10
//   npm run prove -- 2026-12-14 --dry   -> print the memo and simulate it. signs and sends nothing
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import {
  Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction,
} from "@solana/web3.js";
import { sha256 } from "./lib/net.ts";
// @ts-ignore plain js module shared with the verify page
import { dayNumbers, memoNumbers } from "../site/js/daynums.js";

const MEMO = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const RPC = process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
const cluster = RPC.includes("devnet") ? "devnet" : RPC.includes("testnet") ? "testnet" : "mainnet-beta";
const KEY_PATH = process.env.SOLANA_KEYPAIR_PATH || "keys/proof.json";
const SNAP_DIR = "site/data/snapshots";

const args = process.argv.slice(2);
const dry = args.includes("--dry");
const day = args.find((a) => !a.startsWith("--")) ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
const proofsPath = "site/data/proofs.json";
const proofs = existsSync(proofsPath) ? JSON.parse(await readFile(proofsPath, "utf8")) : [];
if (proofs.some((p: { day: string }) => p.day === day)) {
  console.log(`${day} is already on solana, nothing to do`);
  process.exit(0);
}

// the proof wallet. made once, kept out of git (keys/ is ignored). in ci it comes from a secret
async function loadKey(): Promise<Keypair> {
  if (process.env.SOLANA_PROOF_KEY) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.SOLANA_PROOF_KEY)));
  if (!existsSync(KEY_PATH)) {
    if (cluster !== "devnet") throw new Error(`no key at ${KEY_PATH}, and I won't make a fresh one on ${cluster}`);
    const kp = Keypair.generate();
    await mkdir(dirname(KEY_PATH), { recursive: true });
    await writeFile(KEY_PATH, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
    console.log(`new devnet proof wallet: ${kp.publicKey.toBase58()}`);
    return kp;
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(KEY_PATH, "utf8"))));
}

const dir = join(SNAP_DIR, day);
const files = existsSync(dir) ? (await readdir(dir)).filter((f) => /^\d{4}Z\.json$/.test(f)).sort() : [];
if (!files.length) {
  console.log(`no snapshots for ${day}, nothing to prove`);
  process.exit(0);
}

const entries = [];
const snaps = [];
for (const f of files) {
  const body = await readFile(join(dir, f));
  entries.push({ file: `data/snapshots/${day}/${f}`, sha256: sha256(body) });
  snaps.push(JSON.parse(body.toString("utf8")));
}
const manifest = { day, count: entries.length, files: entries };
const manifestBody = JSON.stringify(manifest, null, 1);
const manifestHash = sha256(manifestBody);
// the day's numbers go in the memo too, so the record on solana can be read without this site
const numbers = dayNumbers(snaps);
// memos up to 12 dec start with dollar-ka-daam, the project's old name
const memo = `aslibhav ${day} snapshots:${entries.length} manifest-sha256:${manifestHash} ${memoNumbers(numbers)}`.trim();

const conn = new Connection(RPC, "confirmed");
const payer = await loadKey();
const memoIx = new TransactionInstruction({
  programId: MEMO,
  keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }],
  data: Buffer.from(memo, "utf8"),
});

if (dry) {
  // ask the node to run it without a signature. nothing is signed, sent or written
  const tx = new Transaction().add(memoIx);
  tx.feePayer = payer.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  const sim = await conn.simulateTransaction(tx);
  console.log(memo);
  console.log(`${memo.length} bytes, ${cluster}, signer ${payer.publicKey.toBase58()}`);
  console.log(sim.value.err ? `simulation failed: ${JSON.stringify(sim.value.err)}` : `simulation ok (${sim.value.unitsConsumed} compute units). nothing was sent`);
  process.exit(0);
}

await writeFile(join(dir, "manifest.json"), manifestBody);
if (cluster === "devnet" && (await conn.getBalance(payer.publicKey)) < 0.001 * LAMPORTS_PER_SOL) {
  // devnet sol is free, just ask the faucet
  try {
    const sig = await conn.requestAirdrop(payer.publicKey, 0.5 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
  } catch (e) {
    throw new Error(`devnet faucet said no (${(e as Error).message}). fund ${payer.publicKey.toBase58()} at faucet.solana.com and run again`);
  }
}

if (cluster !== "devnet" && (await conn.getBalance(payer.publicKey)) < 10_000) {
  throw new Error(`proof wallet ${payer.publicKey.toBase58()} has no SOL on ${cluster}. send it about 0.01 SOL and run again`);
}

const tx = new Transaction().add(memoIx);
const signature = await sendAndConfirmTransaction(conn, tx, [payer], { commitment: "confirmed" });

proofs.push({
  day, at: new Date().toISOString(), cluster, signer: payer.publicKey.toBase58(), signature, memo,
  manifest: `data/snapshots/${day}/manifest.json`, manifestSha256: manifestHash, snapshots: entries.length, numbers,
});
await writeFile(proofsPath, JSON.stringify(proofs, null, 1));

console.log(memo);
console.log(`https://explorer.solana.com/tx/${signature}${cluster === "mainnet-beta" ? "" : "?cluster=" + cluster}`);
