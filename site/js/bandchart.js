// a year of india's extra on solana tokens next to the dollar's. used by the solana page
// rows look like [day, usdtGapPct, medianTokenGapPct, p25, p75, tokens, solGapPct]
import { longDate, shortDate } from "./chart.js";

const NS = "http://www.w3.org/2000/svg";
const INK = "#0e0e0e";
const GREY = "#8a8a8a";

export function drawBand(box, tip, rows, events = []) {
  box.querySelectorAll("svg").forEach((s) => s.remove());
  const W = Math.max(300, box.clientWidth);
  const H = W < 500 ? 250 : W < 900 ? 300 : 340;
  const m = { l: 34, r: W < 500 ? 92 : 128, t: 34, b: 26 };
  const n = rows.length;
  const vals = rows.flatMap((r) => [r[1], r[3], r[4]]).filter((v) => v != null);
  const top = Math.max(16, Math.ceil(Math.max(...vals) + 1));
  const bottom = Math.min(-1, Math.floor(Math.min(...vals)));
  const x = (i) => m.l + (i / (n - 1)) * (W - m.l - m.r);
  const y = (v) => m.t + (1 - (v - bottom) / (top - bottom)) * (H - m.t - m.b);
  const idx = new Map(rows.map((r, i) => [r[0], i]));
  const peakI = rows.reduce((b, r, i) => (r[2] > rows[b][2] ? i : b), 0);
  const last = rows[n - 1];

  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("tabindex", "0");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `India's extra over the world price, every day from ${longDate(rows[0][0])} to ${longDate(last[0])}: the middle Solana token and the digital dollar (USDT) on CoinDCX. The middle token peaked at ${rows[peakI][2].toFixed(1)}% on ${longDate(rows[peakI][0])} and was ${last[2].toFixed(1)}% on the last day, against ${last[1]?.toFixed(1)}% for the dollar. Use left and right arrow keys to read each day.`);
  const add = (tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    svg.appendChild(e);
    return e;
  };

  for (let v = Math.ceil(bottom / 5) * 5; v <= top; v += 5) {
    add("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: v === 0 ? "#cfcfcb" : "#efeeea", "stroke-width": 1 });
    add("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end", "font-size": 12, fill: "#666" }, v + "%");
  }
  let lastMonth = "";
  rows.forEach((r, i) => {
    const mo = r[0].slice(0, 7);
    if (mo === lastMonth || r[0].slice(8) > "07") return;
    lastMonth = mo;
    const mm = +r[0].slice(5, 7);
    if ((W < 500 && mm % 3 !== 1) || (W >= 500 && mm % 2 !== 1)) return;
    const label = new Date(r[0] + "T00:00:00Z").toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }) + (mm === 1 && W >= 500 ? " " + r[0].slice(0, 4) : "");
    add("text", { x: x(i), y: H - 6, "font-size": 12, fill: "#666" }, label);
  });

  // dated events as a light shaded span with a short label. events, not causes
  for (const ev of events) {
    const a = idx.get(ev.from) ?? (ev.from < rows[0][0] ? 0 : null);
    const b = idx.get(ev.to) ?? (ev.to > last[0] ? n - 1 : null);
    if (a == null || b == null) continue;
    add("rect", { x: x(a), y: m.t - 4, width: Math.max(2, x(b) - x(a)), height: H - m.t - m.b + 4, fill: "#f1f0ec" });
    // at the bottom, so it never sits on top of the peak label
    add("text", { x: x(b) - 4, y: H - m.b - 6, "text-anchor": "end", "font-size": 11, fill: "#666" }, ev.short);
  }

  // middle half of tokens as a band, then the two lines
  let band = "";
  rows.forEach((r, i) => { band += (i ? "L" : "M") + `${x(i).toFixed(1)},${y(r[4]).toFixed(1)}`; });
  for (let i = n - 1; i >= 0; i--) band += `L${x(i).toFixed(1)},${y(rows[i][3]).toFixed(1)}`;
  add("path", { d: band + "Z", fill: "#fae3aa" });
  const path = (col) => {
    let d = "";
    let pen = false;
    rows.forEach((r, i) => {
      if (r[col] == null) { pen = false; return; }
      d += (pen ? "L" : "M") + `${x(i).toFixed(1)},${y(r[col]).toFixed(1)}`;
      pen = true;
    });
    return d;
  };
  add("path", { d: path(1), fill: "none", stroke: GREY, "stroke-width": 1.5, "stroke-dasharray": "4 3", "stroke-linejoin": "round" });
  add("path", { d: path(2), fill: "none", stroke: INK, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" });

  // labels on the lines, at the end. the two end close together, so one goes above and one below
  const tokenAbove = last[2] >= (last[1] ?? -Infinity);
  add("circle", { cx: x(n - 1), cy: y(last[2]), r: 4, fill: INK, stroke: "#fff", "stroke-width": 2 });
  add("text", { x: x(n - 1) + 8, y: y(last[2]) + (tokenAbove ? -6 : 16), "font-size": 13, "font-weight": 700, fill: INK }, `${last[2].toFixed(1)}% tokens`);
  if (last[1] != null) add("text", { x: x(n - 1) + 8, y: y(last[1]) + (tokenAbove ? 16 : -6), "font-size": 12, fill: "#555" }, `${last[1].toFixed(1)}% dollar`);
  add("circle", { cx: x(peakI), cy: y(rows[peakI][2]), r: 4, fill: INK, stroke: "#fff", "stroke-width": 2 });
  add("text", { x: x(peakI) - 8, y: y(rows[peakI][4]) - 8, "text-anchor": "end", "font-size": 13, "font-weight": 700, fill: INK }, `${rows[peakI][2].toFixed(1)}% on ${shortDate(rows[peakI][0])}`);

  const cross = add("line", { y1: m.t - 6, y2: H - m.b, stroke: INK, "stroke-width": 1, visibility: "hidden" });
  const dot = add("circle", { r: 4, fill: INK, stroke: "#fff", "stroke-width": 2, visibility: "hidden" });
  const hit = add("rect", { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: "transparent" });
  let cur = n - 1;
  function show(i) {
    cur = Math.max(0, Math.min(n - 1, i));
    const r = rows[cur];
    for (const [k, v] of [["x1", x(cur)], ["x2", x(cur)]]) cross.setAttribute(k, v);
    cross.setAttribute("visibility", "visible");
    dot.setAttribute("cx", x(cur));
    dot.setAttribute("cy", y(r[2]));
    dot.setAttribute("visibility", "visible");
    tip.textContent = "";
    const strong = document.createElement("strong");
    strong.textContent = `${r[2].toFixed(1)}% middle token`;
    tip.append(strong, longDate(r[0]), document.createElement("br"),
      r[1] != null ? `Dollar (USDT) ${r[1].toFixed(1)}%` : "No dollar figure that day", document.createElement("br"),
      `Middle half of ${r[5]} tokens: ${r[3].toFixed(1)}% to ${r[4].toFixed(1)}%`);
    tip.style.display = "block";
    const sc = box.clientWidth / W;
    let left = x(cur) * sc + 12;
    if (left + tip.offsetWidth > box.clientWidth) left = x(cur) * sc - tip.offsetWidth - 12;
    tip.style.left = left + "px";
    tip.style.top = m.t * sc + "px";
  }
  const hide = () => {
    cross.setAttribute("visibility", "hidden");
    dot.setAttribute("visibility", "hidden");
    tip.style.display = "none";
  };
  hit.addEventListener("pointermove", (e) => {
    const rect = svg.getBoundingClientRect();
    show(Math.round(((((e.clientX - rect.left) * W) / rect.width - m.l) / (W - m.l - m.r)) * (n - 1)));
  });
  hit.addEventListener("pointerleave", hide);
  svg.addEventListener("focus", () => show(cur));
  svg.addEventListener("blur", hide);
  svg.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") { show(cur - 1); e.preventDefault(); }
    if (e.key === "ArrowRight") { show(cur + 1); e.preventDefault(); }
  });
  box.insertBefore(svg, tip);
}
