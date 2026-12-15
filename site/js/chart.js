// the 1-year gap chart. used by the home page and embed.html
// rows look like [day, coindcxClose, wazirxClose, realInr, gapPct]

const NS = "http://www.w3.org/2000/svg";

export const shortDate = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export const longDate = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// history file + today's live number, so the line ends where the board is
export function seriesFrom(hist, today) {
  const IN = today.india;
  const usdt = IN.usdt.filter((v) => typeof v.price === "number");
  const day = today.takenAt.slice(0, 10);
  const gap = (usdt[0].price / IN.real.usdt - 1) * 100;
  const rows = hist.rows.filter((r) => r[0] !== day);
  rows.push([day, usdt[0].price, usdt[1]?.price ?? null, IN.real.usdt, gap]);
  return rows.slice(-365);
}

export const peakOf = (series) => series.reduce((a, r) => (r[4] > a[4] ? r : a), series[0]);

export function drawChart(box, tip, series) {
  if (box.hidden) return;
  box.querySelectorAll("svg").forEach((s) => s.remove());
  const W = Math.max(300, box.clientWidth);
  const H = W < 500 ? 230 : W < 900 ? 290 : 330;
  const m = { l: 34, r: 58, t: 30, b: 26 };
  const n = series.length;
  const now = series[n - 1][4];
  const top = Math.max(16, Math.ceil(Math.max(...series.map((r) => r[4])) + 1));
  const bottom = Math.min(-1, Math.floor(Math.min(...series.map((r) => r[4]))));
  const x = (i) => m.l + (i / (n - 1)) * (W - m.l - m.r);
  const y = (v) => m.t + (1 - (v - bottom) / (top - bottom)) * (H - m.t - m.b);
  const svg = document.createElementNS(NS, "svg");
  const peakI = series.reduce((b, r, i) => (r[4] > series[b][4] ? i : b), 0);
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("tabindex", "0");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Daily gap between the India price and the real value of a digital dollar, ${longDate(series[0][0])} to ${longDate(series[n - 1][0])}. Started at ${series[0][4].toFixed(1)}%, peaked at ${series[peakI][4].toFixed(1)}% on ${longDate(series[peakI][0])}, now ${now.toFixed(1)}%. Use left and right arrow keys to read each day.`);
  const add = (tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    svg.appendChild(e);
    return e;
  };
  for (let v = 0; v <= top; v += 5) {
    add("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: v === 0 ? "#cfcfcb" : "#efeeea", "stroke-width": 1 });
    add("text", { x: m.l - 8, y: y(v) + 4, "text-anchor": "end", "font-size": 12, fill: "#666" }, v + "%");
  }
  let lastMonth = "";
  series.forEach((r, i) => {
    const mo = r[0].slice(0, 7);
    if (mo === lastMonth || r[0].slice(8) > "07") return;
    lastMonth = mo;
    const mm = +r[0].slice(5, 7);
    if ((W < 500 && mm % 3 !== 1) || (W >= 500 && mm % 2 !== 1)) return;
    const label = new Date(r[0] + "T00:00:00Z").toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }) + (mm === 1 && W >= 500 ? " " + r[0].slice(0, 4) : "");
    add("text", { x: x(i), y: H - 6, "font-size": 12, fill: "#666" }, label);
  });
  let line = "";
  let area = `M${x(0)},${y(0)}`;
  series.forEach((r, i) => {
    const p = `${x(i).toFixed(1)},${y(r[4]).toFixed(1)}`;
    line += (i ? "L" : "M") + p;
    area += "L" + p;
  });
  area += `L${x(n - 1)},${y(0)}Z`;
  add("path", { d: area, fill: "#fae3aa" });
  add("path", { d: line, fill: "none", stroke: "#0e0e0e", "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" });

  const pins = [[0, series[0][4].toFixed(1) + "%"], [peakI, `${series[peakI][4].toFixed(1)}% on ${shortDate(series[peakI][0])}`], [n - 1, now.toFixed(1) + "%"]];
  // the start label sits above the first ~40px of line, or the line runs through it
  const startTop = Math.max(...series.slice(0, Math.ceil((n * 40) / (W - m.l - m.r)) + 1).map((r) => r[4]));
  for (const [i, label] of pins) {
    const end = i === n - 1;
    add("circle", { cx: x(i), cy: y(series[i][4]), r: 4, fill: "#0e0e0e", stroke: "#fff", "stroke-width": 2 });
    add("text", {
      x: x(i) + (end ? 8 : i === 0 ? -4 : -8),
      y: i === 0 ? y(startTop) - 10 : y(series[i][4]) + (end ? 4 : -10),
      "text-anchor": end || i === 0 ? "start" : "end",
      "font-size": 13, "font-weight": 700, fill: "#0e0e0e",
    }, label);
    if (end) add("text", { x: x(i) + 8, y: y(series[i][4]) + 19, "font-size": 12, fill: "#666" }, "now");
  }

  const cross = add("line", { y1: m.t - 6, y2: H - m.b, stroke: "#0e0e0e", "stroke-width": 1, visibility: "hidden" });
  const dot = add("circle", { r: 4, fill: "#0e0e0e", stroke: "#fff", "stroke-width": 2, visibility: "hidden" });
  const hit = add("rect", { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: "transparent" });
  let cur = n - 1;
  function show(i) {
    cur = Math.max(0, Math.min(n - 1, i));
    const r = series[cur];
    cross.setAttribute("x1", x(cur));
    cross.setAttribute("x2", x(cur));
    cross.setAttribute("visibility", "visible");
    dot.setAttribute("cx", x(cur));
    dot.setAttribute("cy", y(r[4]));
    dot.setAttribute("visibility", "visible");
    tip.textContent = "";
    const strong = document.createElement("strong");
    strong.textContent = `${r[4].toFixed(1)}% extra`;
    tip.append(strong, longDate(r[0]), document.createElement("br"), `India ₹${r[1].toFixed(2)}, real ₹${r[3].toFixed(2)}`);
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
