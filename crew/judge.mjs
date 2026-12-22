// Pure baseline comparison: a conversion is judged only on the issues it ADDS compared with the original .js.

/** Count items per rule. Language prefixes (javascript:S1 vs typescript:S1) are ignored so .js and .ts compare. */
export function countByRule(items, ruleOf = (i) => i.ruleId ?? i.rule ?? "parse") {
  const counts = {};
  for (const item of items) {
    const rule = String(ruleOf(item)).replace(/^(javascript|typescript|jsts|js|ts):/, "");
    counts[rule] = (counts[rule] ?? 0) + 1;
  }
  return counts;
}

/** Rules whose count went up: [{ rule, before, after }]. */
export function regressions(before = {}, after = {}) {
  return Object.entries(after)
    .filter(([rule, n]) => n > (before[rule] ?? 0))
    .map(([rule, n]) => ({ rule, before: before[rule] ?? 0, after: n }));
}

export const describeRegressions = (rs) => rs.map((r) => `${r.rule}: ${r.before} -> ${r.after}`).join(", ");

/**
 * SonarCloud verdict. The conversion passes when it adds no issues per rule versus the .js baseline.
 * A failing gate is never hidden: if the conversion added nothing, the note says the gate failed for
 * inherited code and names the failing conditions.
 */
export function judgeSonar({ gate, issues, baselineCounts }) {
  const added = regressions(baselineCounts, countByRule(issues, (i) => i.rule));
  const gateOk = gate?.ok === true;
  const conditions = gate?.failed?.length ? gate.failed.join(", ") : "no condition listed";
  let gateNote;
  if (!gateOk) {
    gateNote = added.length
      ? `gate ${gate?.status}: failing conditions ${conditions}; the conversion added issues (${describeRegressions(added)})`
      : `gate ${gate?.status} for inherited code, not this conversion: failing conditions ${conditions}; the conversion added no issues versus the .js`;
  }
  return { ok: added.length === 0, regressions: added, gateNote };
}
