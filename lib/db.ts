import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { getDomain } from "tldts";
import { publicDemoEnabled } from "./public-demo";
import { demoLeads } from "./demo";
import { defaultTemplate, normalizeEmail, type Campaign, type History, type Lead, type Mode, type Template } from "./model";

const file = publicDemoEnabled() ? ":memory:" : resolve(process.env.DATABASE_PATH || "data/trade-desk.sqlite");
if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
const db = new DatabaseSync(file);
db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS leads (mode TEXT, id TEXT, data TEXT, PRIMARY KEY(mode,id));
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS campaigns (mode TEXT, id TEXT, data TEXT, pdf BLOB, PRIMARY KEY(mode,id));
CREATE TABLE IF NOT EXISTS suppression (mode TEXT, email TEXT, PRIMARY KEY(mode,email));
CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY, mode TEXT, campaign TEXT, recipient TEXT, subject TEXT, date TEXT, result TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS reservations (mode TEXT, campaign TEXT, recipient TEXT, state TEXT, PRIMARY KEY(mode,campaign,recipient));
`);
export { db };
export function transaction<T>(run: () => T) {
  db.exec("BEGIN IMMEDIATE");
  try { const result = run(); db.exec("COMMIT"); return result; }
  catch (error) { db.exec("ROLLBACK"); throw error; }
}
export function getSetting<T>(key: string, fallback: T): T {
  const row = db.prepare("SELECT value FROM settings WHERE key=?").get(key);
  return row ? JSON.parse(String(row.value)) : fallback;
}
export function putSetting(key: string, value: unknown) {
  db.prepare("INSERT OR REPLACE INTO settings VALUES (?,?)").run(key, JSON.stringify(value));
}
function putLead(mode: Mode, lead: Lead) {
  db.prepare("INSERT INTO leads VALUES (?,?,?) ON CONFLICT(mode,id) DO UPDATE SET data=excluded.data").run(mode, lead.id, JSON.stringify(lead));
}
transaction(() => {
  if (!getSetting("demo-seeded", false)) {
    demoLeads().forEach(lead => putLead("demo", lead));
    putSetting("demo-seeded", true);
  }
});
export function leads(mode: Mode): Lead[] {
  return db.prepare("SELECT data FROM leads WHERE mode=? ORDER BY rowid").all(mode).map(r => JSON.parse(String(r.data)));
}
function domain(website: string) {
  try {
    const host = new URL(website).hostname.replace(/^www\./, "");
    return getDomain(host, { allowPrivateDomains: true }) || host;
  } catch { return ""; }
}
export function upsert(mode: Mode, incoming: Lead[], editing = false) {
  return transaction(() => {
    const saved = leads(mode);
    let merged = 0;
    for (const item of incoming) {
      const matches = new Set<Lead>();
      const domains = new Set([domain(item.website)].filter(Boolean));
      const sources = new Set(item.evidence.map(e => e.url).filter(Boolean));
      const emails = new Set(item.contacts.map(c => normalizeEmail(c.email)).filter(Boolean));
      let changed = true;
      while (changed) {
        changed = false;
        for (const old of saved) {
          if (matches.has(old)) continue;
          if (old.id !== item.id && !domains.has(domain(old.website)) && !old.contacts.some(c => emails.has(normalizeEmail(c.email))) && !(item.company.toLowerCase() === old.company.toLowerCase() && old.evidence.some(e => sources.has(e.url)))) continue;
          matches.add(old);
          if (domain(old.website)) domains.add(domain(old.website));
          old.evidence.forEach(e => { if (e.url) sources.add(e.url); });
          old.contacts.forEach(c => { if (c.email) emails.add(normalizeEmail(c.email)); });
          changed = true;
        }
      }
      const prior = [...matches];
      const edit = editing ? prior.find(l => l.id === item.id) : undefined;
      const primary = edit ? item : prior[0] || item;
      const result: Lead = {
        ...primary, id: primary.id || randomUUID(), website: primary.website || item.website,
        evidence: [...new Map([primary, ...prior, item].flatMap(l => l.evidence).map(e => [JSON.stringify(e), e])).values()],
        contacts: [],
      };
      for (const lead of [primary, ...prior.filter(l => l !== edit), item]) {
        for (const c of lead.contacts) {
          const same = result.contacts.find(x => c.email ? normalizeEmail(x.email) === normalizeEmail(c.email) : !x.email && x.phone === c.phone && x.name === c.name);
          if (same) {
            same.name ||= c.name;
            same.phone ||= c.phone;
            same.source ||= c.source;
          } else if (c.name || c.phone || c.email) result.contacts.push({ ...c });
        }
      }
      if (prior.length && !edit) merged++;
      for (const old of prior) {
        saved.splice(saved.indexOf(old), 1);
        if (old.id !== result.id) db.prepare("DELETE FROM leads WHERE mode=? AND id=?").run(mode, old.id);
      }
      putLead(mode, result);
      saved.push(result);
    }
    return { imported: incoming.length - merged, merged };
  });
}
export function campaigns(mode: Mode): Campaign[] {
  return db.prepare("SELECT data FROM campaigns WHERE mode=? ORDER BY rowid DESC").all(mode).map(r => JSON.parse(String(r.data)));
}
export function history(mode: Mode): History[] {
  return db.prepare("SELECT campaign,recipient,subject,date,result,detail FROM history WHERE mode=? ORDER BY id DESC").all(mode) as History[];
}
export function suppression(mode: Mode): string[] {
  return db.prepare("SELECT email FROM suppression WHERE mode=? ORDER BY email").all(mode).map(r => String(r.email));
}
export function snapshot(mode: Mode) {
  const blank = { ...defaultTemplate, sender: "", address: "" };
  return {
    leads: leads(mode), campaigns: campaigns(mode), history: history(mode), suppression: suppression(mode),
    template: getSetting<Template>("template:" + mode, mode === "demo" ? defaultTemplate : blank),
    gmail: getSetting<{ email: string } | null>("gmail", null)?.email || "",
    gmailConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.APP_URL),
    searchConfigured: Boolean(process.env.BRAVE_SEARCH_API_KEY),
  };
}
