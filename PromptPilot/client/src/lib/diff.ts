export type DiffOp = { type: "same" | "del" | "add"; text: string };

/** Line diff via longest common subsequence. Very large inputs fall back to "everything replaced" rather than freezing the page. */
export function diffLines(a: string, b: string, maxCells = 4_000_000): DiffOp[] {
  const x = a.split("\n"), y = b.split("\n");
  if (x.length * y.length > maxCells) return [...x.map(text => ({ type: "del" as const, text })), ...y.map(text => ({ type: "add" as const, text }))];
  const w = y.length + 1, t = new Uint32Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i * w + j] = x[i] === y[j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  const out: DiffOp[] = []; let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { out.push({ type: "same", text: x[i] }); i++; j++; }
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) out.push({ type: "del", text: x[i++] });
    else out.push({ type: "add", text: y[j++] });
  }
  while (i < x.length) out.push({ type: "del", text: x[i++] });
  while (j < y.length) out.push({ type: "add", text: y[j++] });
  return out;
}
export const diffStats = (ops: DiffOp[]) => ({ added: ops.filter(o => o.type === "add").length, removed: ops.filter(o => o.type === "del").length, same: ops.filter(o => o.type === "same").length });
