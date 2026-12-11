// posts to the public telegram channel when the gap crosses 10, 12 or 15%, plus a morning note.
//   npm run alert            -> send (needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL like @yourchannel)
//   npm run alert -- --dry   -> just print what it would send
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { emptyState, plan, type State } from "./lib/alerts.ts";

const STATE_PATH = "site/data/alerts.json";
const dry = process.argv.includes("--dry");
const token = process.env.TELEGRAM_BOT_TOKEN;
// "@name" for a public channel. people often leave out the @, so add it
const rawChannel = process.env.TELEGRAM_CHANNEL?.trim() || null;
const channel = rawChannel && !/^[@-]/.test(rawChannel) && !/^\d+$/.test(rawChannel) ? "@" + rawChannel : rawChannel;

if (!dry && (!token || !channel)) {
  console.log("no telegram bot token or channel set, skipping alerts");
  process.exit(0);
}

const today = JSON.parse(await readFile("site/data/today.json", "utf8"));
const hist = JSON.parse(await readFile("site/data/history-in.json", "utf8"));
const state: State = existsSync(STATE_PATH) ? { ...emptyState(), ...JSON.parse(await readFile(STATE_PATH, "utf8")) } : emptyState();

const out = plan(today, hist, state, new Date());
if (out.skipped) {
  console.log(`not posting: ${out.skipped}`);
  process.exit(0);
}

for (const p of out.posts) {
  if (dry) {
    console.log(`--- ${p.kind}\n${p.text}`);
    continue;
  }
  // the token sits in the url, so never print the url or the raw error
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: channel, text: p.text, link_preview_options: { is_disabled: p.kind !== "morning" } }),
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
  if (!body.ok) throw new Error(`telegram said no (${res.status}): ${body.description ?? "no reason given"}`);
  console.log(`posted ${p.kind}`);
}

if (dry) {
  console.log(out.posts.length ? "(dry run, nothing sent or saved)" : `nothing to post. band ${out.state.band}, morning note done for ${out.state.dailyFor}`);
} else {
  // only a public @name goes on the site, so people can join
  out.state.channel = channel?.startsWith("@") ? channel : null;
  await writeFile(STATE_PATH, JSON.stringify(out.state, null, 1));
}
