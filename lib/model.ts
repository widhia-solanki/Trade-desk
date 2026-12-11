export const buyerTypes = ["Retailer", "Wellness store", "Wholesaler", "Distributor", "Potential importer", "Unclassified"] as const;
export type Mode = "demo" | "live";
export type Target = { product: string; country: string; region: string; city: string };
export type Evidence = { url: string; note: string; direct: boolean };
export type Contact = { name: string; email: string; phone: string; source: string; validation: string };
export type Lead = Target & {
  id: string; company: string; website: string; buyerType: string; contacts: Contact[];
  evidence: Evidence[]; classification: string; rationale: string; reviewed: boolean;
};
export type Template = { subject: string; message: string; sender: string; address: string; optout: string };
export type Campaign = Template & { id: string; name: string; catalog: string; filename: string };
export type History = { campaign: string; recipient: string; subject: string; date: string; result: string; detail: string };
export const defaultTarget = { product: "Singing bowls", country: "United States", region: "Texas", city: "Houston" };
export const defaultTemplate = {
  subject: "Singing bowl catalog for {{company}}",
  message: "Hello {{greeting}},\n\nI’m reaching out to introduce our singing bowls from India. I’ve attached our product catalog for your buying team. If you’re interested, I’d be happy to share pricing and order quantities.\n\nBest regards,",
  sender: "Ananya Rao · Monsoon Craft Exports",
  address: "Demo address · Jaipur, Rajasthan, India",
  optout: "If you’d prefer no further emails, please reply with “opt out”."
};
export function normalizeEmail(email: string) { return email.trim().toLowerCase(); }
export function validEmail(email: string) { return /^[a-z\d.!#$%&'*+/=?^_`{|}~-]+@[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)+$/i.test(email) && !email.includes("..") && !email.startsWith(".") && !email.includes(".@"); }
export function readyContact(lead: Lead, suppressed: string[]) {
  return lead.contacts.find(c => validEmail(c.email) && ["Mail records found", "Demo address"].includes(c.validation) && !suppressed.includes(normalizeEmail(c.email)));
}
export function leadStatus(lead: Lead, suppressed: string[], history: History[]) {
  if (lead.contacts.some(c => c.email && history.some(h => h.recipient === normalizeEmail(c.email) && ["Sent", "Simulated"].includes(h.result)))) return "Contacted";
  if (lead.contacts.some(c => c.email) && lead.contacts.filter(c => c.email).every(c => suppressed.includes(normalizeEmail(c.email)))) return "Suppressed";
  return lead.reviewed && lead.classification === "Business" && readyContact(lead, suppressed) ? "Ready" : "Needs review";
}
export function personalize(value: string, lead: Lead, contact: Contact) {
  const tokens: Record<string,string> = { company: lead.company, name: contact.name, greeting: contact.name || lead.company + " team", product: lead.product, city: lead.city };
  return value.replace(/\{\{(\w+)\}\}/g, (match, key: string) => tokens[key] ?? match);
}

export type Snapshot = {
  leads: Lead[]; campaigns: Campaign[]; history: History[]; suppression: string[];
  template: Template; gmail: string; gmailConfigured: boolean; searchConfigured: boolean;
};
