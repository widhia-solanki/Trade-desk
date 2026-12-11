import { publicDemoEnabled } from "@/lib/public-demo";
import { randomUUID, createHash } from "node:crypto";
import { parse } from "csv-parse/sync";
import { campaigns, db, getSetting, leads, putSetting, snapshot, suppression, transaction, upsert } from "@/lib/db";
import { classify, discover, validateEmail, webUrl } from "@/lib/discovery";
import { gmailSend, sendingAccount } from "@/lib/gmail";
import { buyerTypes, defaultTarget, normalizeEmail, personalize, readyContact, validEmail, type Contact, type Lead, type Mode, type Template } from "@/lib/model";

export const runtime = "nodejs";
const string = (value: unknown, limit = 500) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const isMode = (value: unknown): Mode => value === "live" ? "live" : "demo";
const target = (data: Record<string, unknown>, defaults = defaultTarget) => ({
  product: string(data.product) || defaults.product, country: string(data.country) || defaults.country,
  region: string(data.region), city: string(data.city),
});

async function makeLead(data: Record<string, unknown>, mode: Mode, old?: Lead): Promise<Lead> {
  const company = string(data.company, 180);
  if (!company) throw new Error("Company name is required.");
  const website = webUrl(string(data.website));
  if (data.website && !website) throw new Error("Enter a valid company website.");
  const source = webUrl(string(data.source)) || website;
  if (data.source && !webUrl(string(data.source))) throw new Error("Enter a valid source URL.");
  const contactInputs = Array.isArray(data.contacts) ? data.contacts.slice(0, 50) : [data];
  const contacts: Contact[] = await Promise.all(contactInputs.map(async input => {
    const email = normalizeEmail(string(input.email, 254));
    const stable = old?.contacts.find(c => c.email === email);
    return { name: string(input.name || input.contact_name), phone: string(input.phone), email,
      source: webUrl(string(input.source)) || source, validation: stable && !data.recheck ? stable.validation : await validateEmail(email, mode) };
  }));
  const note = string(data.evidence, 1200);
  const evidence = old?.evidence.slice() || [];
  if (note || data.source || (!old && website)) {
    const entry = { url: source, note: note || "Source supplied for manual review.", direct: Boolean(source) && (data.direct === true || data.direct === "true") };
    if (!evidence.some(e => JSON.stringify(e) === JSON.stringify(entry))) evidence.push(entry);
  }
  return {
    ...target(data, old || defaultTarget), id: old?.id || randomUUID(), company, website, contacts, evidence,
    buyerType: buyerTypes.find(t => t === data.buyerType || t === data.buyer_type) || old?.buyerType || "Unclassified",
    classification: ["Business","Individual","Unclear"].find(value => value === data.classification) || old?.classification || "Unclear",
    rationale: string(data.rationale, 1500) || old?.rationale || "Review the source and classify this lead.",
    reviewed: data.reviewed === true
  };
}

function template(data: Record<string, unknown>): Template {
  const value = { subject: string(data.subject, 250), message: string(data.message, 12000), sender: string(data.sender), address: string(data.address), optout: string(data.optout, 1000) };
  if (Object.values(value).some(v => !v)) throw new Error("Fill in the subject, message, sender, mailing address and opt-out text.");
  return value;
}

async function send(mode: Mode, data: Record<string, unknown>) {
  if (data.confirmed !== true) throw new Error("Confirm the selected recipients before sending.");
  const campaign = campaigns(mode).find(c => c.id === data.campaign);
  if (!campaign) throw new Error("Save a campaign and attach a PDF first.");
  const row = db.prepare("SELECT pdf FROM campaigns WHERE mode=? AND id=?").get(mode, campaign.id);
  if (!row?.pdf) throw new Error("A catalog PDF is required.");
  const pdf = Buffer.from(row.pdf as Uint8Array);
  const ids = Array.isArray(data.ids) ? [...new Set(data.ids)] : [];
  if (!ids.length || ids.length > 20) throw new Error("Select between 1 and 20 recipients.");
  const selected = leads(mode).filter(lead => ids.includes(lead.id));
  const suppressed = suppression(mode);
  const recipients = selected.map(lead => ({ lead, contact: readyContact(lead, suppressed) }));
  if (recipients.length !== ids.length || recipients.some(({lead,contact}) => !lead.reviewed || lead.classification !== "Business" || !contact)) throw new Error("A selected recipient is no longer eligible. Review the selection.");
  const signature = createHash("sha256").update(JSON.stringify(recipients.map(({lead,contact}) => [lead.id, contact?.email, contact?.name, lead.company, lead.product, lead.city]))).digest("hex");
  if (data.signature !== signature) throw new Error("Recipient details changed. Refresh the preview and confirm again.");
  const account = mode === "live" ? await sendingAccount() : null;
  let sent = 0, failed = 0, skipped = 0;
  for (const {lead, contact} of recipients) {
    if (!contact) continue;
    const recipient = normalizeEmail(contact.email);
    const subject = personalize(campaign.subject, lead, contact);
    const body = [personalize(campaign.message, lead, contact), campaign.sender, campaign.address, campaign.optout].join("\n\n");
    const claimed = transaction(() => {
      if (suppression(mode).includes(recipient)) return null;
      const reservation = db.prepare(`INSERT INTO reservations VALUES (?,?,?,'Pending') ON CONFLICT(mode,campaign,recipient)
        DO UPDATE SET state='Pending' WHERE state='Failed'`).run(mode, campaign.id, recipient);
      if (!reservation.changes) return null;
      return db.prepare("INSERT INTO history(mode,campaign,recipient,subject,date,result,detail) VALUES (?,?,?,?,?,?,?)")
        .run(mode,campaign.name,recipient,subject,new Date().toISOString(),"Pending","Reserved · acceptance has not been recorded").lastInsertRowid;
    });
    if (claimed === null) { skipped++; continue; }
    const outcome = account ? await gmailSend(account, recipient, subject, body, pdf, campaign.filename) : { result: "Simulated", detail: "Demo · no email was transmitted" };
    transaction(() => {
      db.prepare("UPDATE history SET result=?,detail=? WHERE id=?").run(outcome.result,outcome.detail,claimed);
      db.prepare("UPDATE reservations SET state=? WHERE mode=? AND campaign=? AND recipient=?").run(outcome.result, mode, campaign.id, recipient);
    });
    if (["Sent","Simulated"].includes(outcome.result)) sent++; else failed++;
  }
  return { sent, failed, skipped };
}

export async function GET(request: Request) {
  if (publicDemoEnabled()) return new Response("This public demo runs in your browser.", { status: 404 });
  return Response.json(snapshot(isMode(new URL(request.url).searchParams.get("mode"))), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (publicDemoEnabled()) return new Response("This public demo runs in your browser.", { status: 404 });
  try {
    const origin = request.headers.get("origin");
    const site = request.headers.get("sec-fetch-site");
    if ((site && site !== "same-origin" && site !== "none") || (origin && !site && new URL(origin).host !== request.headers.get("host"))) return Response.json({ error: "Open the workspace directly to make changes." }, { status: 403 });
    if (Number(request.headers.get("content-length")) > 8_000_000) throw new Error("Upload is too large.");
    const data = await request.json();
    const mode = isMode(data.mode);
    let result: unknown;
    switch (data.action) {
      case "discover": {
        const config = target(data);
        if (!string(data.product) || !string(data.country)) throw new Error("Product and country are required.");
        const { items, queries, warnings } = await discover(config, mode);
        if (warnings.length === queries.length) throw new Error("Live search failed. " + warnings[0]);
        result = { ...upsert(mode, items), queries, warnings, found: items.length };
        break;
      }
      case "save": {
        const old = leads(mode).find(l => l.id === data.id);
        if (data.id && !old) throw new Error("This lead has already been merged. Refresh the list.");
        const lead = await makeLead(data, mode, old);
        if (data.recheck && old) {
          const current = leads(mode).find(l => l.id === old.id);
          if (JSON.stringify(old) !== JSON.stringify(current)) throw new Error("Lead changed during validation. Open it again and retry.");
        }
        result = upsert(mode, [lead], !!old);
        break;
      }
      case "classify": {
        const old = leads(mode).find(l => l.id === data.id);
        if (!old) throw new Error("Lead unavailable.");
        result = await classify(old, mode);
        break;
      }
      case "import": {
        const csv = string(data.csv, 1_000_000);
        const records = parse(csv, { columns: (headers: string[]) => headers.map(h => h.trim().toLowerCase()), skip_empty_lines: true, bom: true, trim: true }) as Record<string, unknown>[];
        if (!records.length || records.length > 500) throw new Error("Import a CSV with 1–500 lead rows.");
        const csvLeads = [];
        for (let index = 0; index < records.length; index += 10) {
          csvLeads.push(...await Promise.all(records.slice(index, index + 10).map((record, offset) => makeLead(record, mode).catch(error => {
            throw new Error("CSV row " + (index + offset + 2) + " · " + error.message);
          }))));
        }
        result = upsert(mode, csvLeads);
        break;
      }
      case "template":
        putSetting("template:" + mode, template(data));
        break;
      case "campaign": {
        const name = string(data.name, 120);
        const filename = string(data.filename, 160);
        const pdf = Buffer.from(string(data.pdf, 7_000_000), "base64");
        if (!name) throw new Error("Enter a campaign name.");
        if (pdf.length > 5_000_000 || pdf.subarray(0, 5).toString() !== "%PDF-" || !filename.toLowerCase().endsWith(".pdf")) throw new Error("Attach a valid PDF under 5 MB.");
        const id = randomUUID();
        const fields = template(data);
        transaction(() => {
          if (campaigns(mode).some(c => c.name.toLowerCase() === name.toLowerCase())) throw new Error("That campaign name already exists. Select it from saved campaigns.");
          db.prepare("INSERT INTO campaigns VALUES (?,?,?,?)").run(mode,id,JSON.stringify({ ...fields,id,name,catalog:id,filename }),pdf);
        });
        result = { id };
        break;
      }
      case "preview": {
        const ids = Array.isArray(data.ids) ? data.ids : [];
        const suppressed = suppression(mode);
        const selected = leads(mode).filter(l => ids.includes(l.id));
        if (!selected.length || selected.length !== new Set(ids).size || selected.length > 20) throw new Error("Select 1–20 current leads.");
        const recipients = selected.map(lead => ({lead, contact: readyContact(lead, suppressed)}));
        if (recipients.some(({lead, contact}) => !lead.reviewed || lead.classification !== "Business" || !contact)) throw new Error("A selected lead is no longer eligible.");
        const signature = createHash("sha256").update(JSON.stringify(recipients.map(({lead,contact}) => [lead.id,contact?.email,contact?.name,lead.company,lead.product,lead.city]))).digest("hex");
        result = { signature, recipients };
        break;
      }
      case "suppress": {
        const email = normalizeEmail(string(data.email));
        if (!validEmail(email)) throw new Error("Enter a valid email address.");
        if (data.remove === true) db.prepare("DELETE FROM suppression WHERE mode=? AND email=?").run(mode, email);
        else db.prepare("INSERT OR IGNORE INTO suppression VALUES (?,?)").run(mode,email);
        break;
      }
      case "send": result = await send(mode,data); break;
      default: throw new Error("Unknown workspace action.");
    }
    return Response.json({ result, ...snapshot(mode) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "The request failed." }, { status: 400 });
  }
}
