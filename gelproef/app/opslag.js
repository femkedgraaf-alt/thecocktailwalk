// Bewaart altijd in deze browser. Draait de app als Claude-artifact, dan ook in de
// privé-opslag van de kijker, zodat telefoon en laptop dezelfde scores tonen.
const SLEUTEL = "gelproef:v1";

export function lees() {
  try {
    const d = JSON.parse(localStorage.getItem(SLEUTEL));
    if (d && typeof d === "object") return { instellingen: d.instellingen ?? null, logs: Array.isArray(d.logs) ? d.logs : [] };
  } catch { /* geblokkeerd of beschadigd: begin leeg */ }
  return { instellingen: null, logs: [] };
}

function schrijfLokaal(data) {
  try { localStorage.setItem(SLEUTEL, JSON.stringify(data)); return true; } catch { return false; }
}

let kast = null;
let rij = Promise.resolve();
const opKast = (werk) => (rij = rij.then(() => kast && werk(kast)).then(() => true, () => false));

/** Geeft de gesynchroniseerde stand terug, of null als die er niet is. */
export async function verbind() {
  const use = globalThis.claude?.use;
  if (!use) return null;
  try {
    const [db, user] = await Promise.all([use("db"), use("user")]);
    if (!db || !user) return null;
    const id = await user.id();
    if (!id) return null;
    const k = db.collection("data/users/" + id);
    const snap = await k.get();
    if (snap.metadata?.fromCache) return null;
    kast = k;
    const docs = snap.docs.map((d) => [d.id, d.data()]);
    return {
      instellingen: docs.find(([i]) => i === "instellingen")?.[1] ?? null,
      logs: docs.filter(([i]) => i.startsWith("loop-")).map(([, d]) => d),
    };
  } catch { return null; }
}

export function bewaarInstellingen(data) {
  const ok = schrijfLokaal(data);
  const kopie = structuredClone(data.instellingen);
  opKast((k) => k.doc("instellingen").set(kopie));
  return ok;
}

/** Lost op met true zodra de score ergens veilig staat. */
export async function bewaarLog(data, week) {
  const ok = schrijfLokaal(data);
  const log = data.logs.find((l) => l.week === week);
  const doc = "loop-" + week;
  const wolk = kast ? await opKast((k) => (log ? k.doc(doc).set({ ...log }) : k.doc(doc).delete())) : false;
  return ok || wolk;
}
