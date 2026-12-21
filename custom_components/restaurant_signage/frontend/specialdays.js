// Sondertage: aufeinanderfolgende Tage mit gleichen Zeiten und gleicher Notiz zu einem Zeitraum zusammenfassen
// (wie engine.upcoming_special_days; ein Zeitraum läuft auch über das Listenfenster hinaus).
// all/days: [{ x, d }] (alle Sondertage bzw. die im Fenster, sortiert), info(x): Vergleichstext (Zeiten + Notiz)
export function groupSpecialDays(all, days, info) {
  const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const byDay = new Map(all.map(({ x, d }) => [key(d), x]));
  const out = [];
  for (const { x, d } of days) {
    if (out.length && out[out.length - 1].end >= d) continue;
    const sig = info(x);
    let end = d;
    for (;;) {
      const n = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1), nx = byDay.get(key(n));
      if (!nx || info(nx) !== sig) break;
      end = n;
    }
    out.push({ x, d, end });
  }
  return out;
}
// „Di, 24.08. – Di, 14.09.2027“ bzw. ein Tag „Di, 24.08.2027“; lbl(d, mitJahr)
export const rangeLabel = (g, lbl) => +g.end === +g.d ? lbl(g.d, true) : `${lbl(g.d, g.d.getFullYear() !== g.end.getFullYear())} – ${lbl(g.end, true)}`;
