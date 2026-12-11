import { parse } from "csv-parse/browser/esm/sync";
import { getDomain } from "tldts";
import { demoSearch, demoSnapshot } from "./demo";
import { buyerTypes, defaultTarget, normalizeEmail, personalize, readyContact, validEmail, type Contact, type Lead, type Snapshot, type Target, type Template } from "./model";

type State = Snapshot & { files: Record<string, Blob>; sent: string[] };
const fresh = (): State => ({ ...demoSnapshot(), files: {}, sent: [] });
let connection: Promise<IDBDatabase> | undefined;
function database() {
  connection ??= new Promise((resolve, reject) => {
    const open = indexedDB.open("trade-desk-public-demo", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("workspace");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(new Error("Browser storage is unavailable."));
  });
  return connection;
}
async function store<T>(fn: (state: State) => T, write = false): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("workspace", write ? "readwrite" : "readonly");
    const records = tx.objectStore("workspace");
    const request = records.get("demo");
    let result: T;
    request.onsuccess = () => {
      const state = (request.result as State | undefined) || fresh();
      try {
        result = fn(state);
        if (write) records.put(state, "demo");
      } catch (error) { reject(error); tx.abort(); }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error || new Error("Could not save the browser workspace."));
  });
}
const publicState = ({leads,campaigns,history,suppression,template,gmail,gmailConfigured,searchConfigured}: State) =>
  ({leads,campaigns,history,suppression,template,gmail,gmailConfigured,searchConfigured});
export const loadDemo = () => store(publicState);
export const loadCatalog = (id: string) => store(state => state.files[id]);
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

function url(value: unknown) {
  const input = text(value);
  if (!input) return "";
  const parsed = new URL(input.includes("://") ? input : "https://" + input);
  if (!["https:", "http:"].includes(parsed.protocol) || !parsed.hostname.includes(".") || parsed.username || parsed.password) throw new Error("Enter a valid website or source URL.");
  return parsed.href;
}

function checkContact(data: Record<string, unknown>, source: string): Contact {
  const email = normalizeEmail(text(data.email));
  const validation = !email ? "Missing email" : !validEmail(email) ? "Invalid syntax" : email.endsWith(".example") ? "Demo address" : "Demo · syntax only";
  return { name: text(data.name || data.contact_name), phone: text(data.phone), email, source: url(data.source) || source, validation };
}

function newLead(data: Record<string, unknown>, old?: Lead): Lead {
  const company = text(data.company);
  if (!company) throw new Error("Company name is required.");
  const website = url(data.website);
  const source = url(data.source) || website;
  const contacts = (Array.isArray(data.contacts) ? data.contacts : [data]).map(c => checkContact(c, source)).filter(c => c.email || c.name || c.phone);
  const note = text(data.evidence);
  const evidence = old?.evidence.slice() || [];
  if (note || data.source || (!old && website)) evidence.push({ url: source, note: note || "Source supplied for manual review.", direct: !!source && (data.direct === true || data.direct === "true") });
  return {
    id: old?.id || crypto.randomUUID(), company, website, contacts, evidence,
    product: text(data.product) || defaultTarget.product, country: text(data.country) || defaultTarget.country,
    region: text(data.region), city: text(data.city), rationale: text(data.rationale) || "Review the source and classify this lead.",
    buyerType: buyerTypes.find(t => t === (data.buyerType || data.buyer_type)) || "Unclassified",
    classification: ["Business","Individual","Unclear"].find(c => c === data.classification) || "Unclear",
    reviewed: data.reviewed === true
  };
}
function key(website: string) {
  if (!website) return "";
  const host = new URL(website).hostname.replace(/^www\./, "");
  return getDomain(host, {allowPrivateDomains:true}) || host;
}
function merge(state: State, incoming: Lead[], editing = false) {
  let merged = 0;
  for (const lead of incoming) {
    const matches = new Set<Lead>();
    const domains = new Set([key(lead.website)].filter(Boolean));
    const emails = new Set(lead.contacts.map(c => c.email).filter(Boolean));
    const sources = new Set(lead.evidence.map(e => e.url).filter(Boolean));
    let changed = true;
    while (changed) {
      changed = false;
      for (const old of state.leads) {
        if (matches.has(old)) continue;
        const sameSource = old.company.toLowerCase() === lead.company.toLowerCase() && old.evidence.some(e => sources.has(e.url));
        if (old.id !== lead.id && !domains.has(key(old.website)) && !old.contacts.some(c => emails.has(c.email)) && !sameSource) continue;
        matches.add(old); changed = true;
        if (old.website) domains.add(key(old.website));
        old.contacts.forEach(c => { if (c.email) emails.add(c.email); });
        old.evidence.forEach(e => { if (e.url) sources.add(e.url); });
      }
    }
    if (!matches.size) { state.leads.push(lead); continue; }
    if (!editing) merged++;
    const first = [...matches][0];
    const primary = editing ? lead : first;
    const evidence = [...new Map([lead, ...matches].flatMap(l => l.evidence).map(e => [JSON.stringify(e),e])).values()];
    const contacts: Contact[] = [];
    for (const group of [primary, ...[...matches].filter(l => !editing || l.id !== lead.id), lead]) {
      for (const contact of group.contacts) {
        const same = contacts.find(c => contact.email ? c.email === contact.email : !c.email && c.name === contact.name && c.phone === contact.phone);
        if (same) {
          same.name ||= contact.name; same.phone ||= contact.phone; same.source ||= contact.source;
        } else contacts.push({...contact});
      }
    }
    state.leads = state.leads.flatMap(l => l === first ? [{ ...primary, website: primary.website || lead.website, contacts, evidence }] : matches.has(l) ? [] : [l]);
  }
  return { imported: incoming.length - merged, merged };
}

const fields = (data: Record<string, unknown>): Template => {
  const template = { subject: text(data.subject), message: text(data.message), sender: text(data.sender), address: text(data.address), optout: text(data.optout) };
  if (Object.values(template).some(v => !v)) throw new Error("Fill in the subject, message, sender, mailing address and opt-out text.");
  return template;
};
function recipients(state: State, ids: unknown) {
  const wanted = Array.isArray(ids) ? new Set(ids) : new Set();
  const selected = state.leads.filter(lead => wanted.has(lead.id)).map(lead => ({lead,contact:readyContact(lead,state.suppression)}));
  if (!wanted.size || wanted.size > 20 || selected.length !== wanted.size || selected.some(({lead,contact}) => !lead.reviewed || lead.classification !== "Business" || !contact)) throw new Error("Select 1–20 eligible business recipients.");
  const valid = selected as { lead: Lead; contact: Contact }[];
  const signature = JSON.stringify(valid.map(({lead,contact}) => [lead.id,contact.email,contact.name,lead.company,lead.product,lead.city]));
  return { recipients: valid, signature };
}

export function runDemo(action: string, data: Record<string, unknown>) {
  return store(state => {
    let result: unknown;
    switch (action) {
      case "discover": {
        const target = Object.fromEntries(Object.keys(defaultTarget).map(k => [k,text(data[k])])) as Target;
        if (!target.product || !target.country) throw new Error("Product and country are required.");
        const {items,queries,warnings} = demoSearch(target);
        result = {...merge(state,items),found:items.length,queries,warnings};
        break;
      }
      case "save": {
        const old = state.leads.find(l => l.id === data.id);
        if (data.id && !old) throw new Error("Lead unavailable.");
        result = merge(state,[newLead(data,old)],!!old);
        break;
      }
      case "import": {
        const records = parse(text(data.csv), {columns: (headers: string[]) => headers.map(h=>h.trim().toLowerCase()),skip_empty_lines:true,bom:true,trim:true}) as Record<string,unknown>[];
        if (!records.length || records.length > 500) throw new Error("Import a CSV with 1–500 lead rows.");
        result = merge(state,records.map(newRecord => newLead(newRecord)));
        break;
      }
      case "classify": {
        const lead = state.leads.find(l => l.id === data.id);
        if (!lead) throw new Error("Lead unavailable.");
        const evidence = lead.evidence.map(e => e.note).join(" ");
        const signals = [[/distribut/i,"Distributor"],[/wholesale/i,"Wholesaler"],[/wellness|sound bath|studio/i,"Wellness store"],[/store|shop|retail|catalog/i,"Retailer"]] as const;
        const match = signals.find(([pattern]) => pattern.test(evidence));
        result = { classification:match?"Business":"Unclear", buyerType:match?.[1] || lead.buyerType,
          rationale:match?"Rules · source text indicates a "+match[1].toLowerCase()+". "+evidence.slice(0,240):"Rules · available evidence lacks a clear business-category signal." };
        break;
      }
      case "template": state.template = fields(data); break;
      case "campaign": {
        const name = text(data.name), filename = text(data.filename), contents = atob(text(data.pdf));
        if (!name) throw new Error("Enter a campaign name.");
        if (state.campaigns.some(c => c.name.toLowerCase() === name.toLowerCase())) throw new Error("That campaign name already exists. Select it from saved campaigns.");
        if (!filename.toLowerCase().endsWith(".pdf") || !contents.startsWith("%PDF-") || contents.length > 5_000_000) throw new Error("Attach a valid PDF under 5 MB.");
        const id = crypto.randomUUID();
        state.files[id] = new Blob([Uint8Array.from(contents,c=>c.charCodeAt(0))],{type:"application/pdf"});
        state.campaigns.unshift({...fields(data),id,catalog:id,name,filename});
        result = {id};
        break;
      }
      case "preview": result = recipients(state,data.ids); break;
      case "send": {
        if (data.confirmed !== true) throw new Error("Confirm the selected recipients before sending.");
        const campaign = state.campaigns.find(c => c.id === data.campaign);
        if (!campaign || !state.files[campaign.catalog]) throw new Error("Save a campaign and attach a PDF first.");
        const review = recipients(state,data.ids);
        if (review.signature !== data.signature) throw new Error("Recipient details changed. Refresh the preview and confirm again.");
        let sent = 0;
        let skipped = 0;
        for (const {lead,contact} of review.recipients) {
          const recipient = normalizeEmail(contact.email);
          const key = JSON.stringify([campaign.id,recipient]);
          if (state.sent.includes(key)) { skipped++; continue; }
          state.sent.push(key);
          state.history.unshift({campaign:campaign.name,recipient,subject:personalize(campaign.subject,lead,contact),date:new Date().toISOString(),result:"Simulated",detail:"Public demo · no email was transmitted"});
          sent++;
        }
        result = {sent,failed:0,skipped};
        break;
      }
      case "suppress": {
        const email = normalizeEmail(text(data.email));
        if (!validEmail(email)) throw new Error("Enter a valid email address.");
        state.suppression = data.remove === true ? state.suppression.filter(e=>e!==email) : [...new Set([...state.suppression,email])].sort();
        break;
      }
      default: throw new Error("Unknown demo action.");
    }
    return {result,...publicState(state)};
  }, !["preview","classify"].includes(action));
}
