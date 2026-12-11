import { checkProof, explorerAddr, explorerTx, loadProofs } from "./verify.js";

const box = document.getElementById("proofs");
const proofs = (await loadProofs()).slice().reverse();
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

if (!proofs.length) {
  box.appendChild(el("li", null, "No proof on Solana yet. The first one goes out after our first full day of data. Until then you can still check each snapshot's fingerprints by hand, below."));
} else {
  const w = document.getElementById("wallet");
  w.textContent = proofs[0].signer;
  w.href = explorerAddr(proofs[0]);
  document.getElementById("walletLine").hidden = false;
}

for (const p of proofs) {
  const li = el("li");
  const row = el("div", "row");
  const day = new Date(p.day + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const tx = el("a", null, "transaction");
  tx.href = explorerTx(p);
  tx.target = "_blank";
  tx.rel = "noopener";
  const btn = el("button", "pill black", "Check this day");
  btn.type = "button";
  const checks = el("ol", "checks");
  btn.addEventListener("click", async () => {
    btn.textContent = "Checking...";
    try {
      const ok = await checkProof(p, checks);
      btn.textContent = ok ? "All checks pass" : "Something doesn't match";
    } catch (e) {
      btn.textContent = "Check this day";
      checks.textContent = "";
      checks.appendChild(el("li", null, e.message));
    }
  });
  row.append(el("b", null, day), el("span", "muted", `${p.snapshots} snapshots, ${p.cluster}`), tx, btn);
  const memo = el("p", "muted", null);
  memo.append("Memo: ", el("code", null, p.memo));
  li.append(row, memo, checks);
  box.appendChild(li);
}
