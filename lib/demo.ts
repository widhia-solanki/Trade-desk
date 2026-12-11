import { defaultTarget, defaultTemplate, type Lead } from "./model";

const fixtures = [
  ["Bayou Resonance", "Retailer", "bayouresonance", "Houston", "Sound instruments catalog lists hand-hammered singing bowls.", "1", "1"],
  ["Juniper Sound & Wellness", "Wellness store", "junipersound", "Houston", "Sound bath shop lists Tibetan singing bowls.", "1", "0"],
  ["Gulf Meridian Imports", "Potential importer", "gulfmeridian", "Houston", "Wholesale home décor catalog lists meditation accessories.", "0", "0"],
  ["Stillwater Meditation Supply", "Wholesaler", "stillwatermeditation", "Sugar Land", "Wholesale catalog includes bronze singing bowl sets.", "1", "1"],
  ["Magnolia Ritual Goods", "Retailer", "magnoliaritual", "Houston", "Gift shop carries cushions and meditation accessories.", "0", "0"],
  ["Oak & Om Studio Shop", "Wellness store", "oakandom", "Katy", "Studio shop lists a seven-bowl sound therapy set.", "1", "1"],
  ["Blue Heron Wellness Supply", "Distributor", "blueheronwellness", "Pearland", "Regional distributor offers sound therapy accessories.", "0", "0"],
  ["Cypress Moon Market", "Retailer", "cypressmoon", "Cypress", "Store directory describes a mindfulness and gift retailer.", "0", "0"],
  ["Pecan Grove Sound Supply", "Wholesaler", "pecangrovesound", "Houston", "Trade catalog lists singing bowl gift sets.", "1", "1"],
  ["Brazos Quiet Goods", "Retailer", "brazosquiet", "Richmond", "Gift directory describes a home wellness shop.", "0", "0"],
  ["Galveston Harmonic Shop", "Retailer", "galvestonharmonic", "Galveston", "Product page lists small brass singing bowls.", "1", "1"],
  ["Clear Lake Mindful Market", "Wellness store", "clearlakemindful", "Webster", "Shop directory lists meditation and aromatherapy goods.", "0", "0"],
];
export function demoLeads(): Lead[] {
  return fixtures.map(([company,buyerType,slug,city,note,direct,reviewed], index) => {
    const website = "https://" + slug + ".example";
    const source = website + "/catalog";
    const email = [4,7,11].includes(index) ? "" : (index % 2 === 0 ? "hello@" : "orders@") + slug + ".example";
    return {
      ...defaultTarget, id: slug, company, buyerType, website, city,
      contacts: [{ name: index === 0 ? "Maya Patel" : "", email, phone: index % 3 === 1 ? "" : "+1 713-555-01" + String(10 + index), source, validation: email ? "Demo address" : "Missing email" }],
      evidence: [{ url: source, note, direct: direct === "1" }], classification: "Business",
      rationale: "Demo fixture describes a named storefront, catalog, or distribution business.", reviewed: reviewed === "1",
    };
  });
}

export function demoSnapshot(): import("./model").Snapshot {
  return {
    leads: demoLeads(), campaigns: [], history: [], suppression: [],
    template: { ...defaultTemplate }, gmail: "", gmailConfigured: false, searchConfigured: false
  };
}

export function demoSearch(target: import("./model").Target) {
  const same = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim();
  const queries = ["retailer", "wellness store", "wholesaler", "distributor", "importer"]
    .map(category => [target.product, category, target.city, target.region, target.country].filter(Boolean).join(" "));
  const items = same(target.product, defaultTarget.product) && same(target.country, defaultTarget.country) &&
    (!target.region || same(target.region, "Texas") || same(target.region, "TX"))
    ? demoLeads().filter(lead => !target.city || same(target.city, "Houston") || same(target.city, lead.city))
    : [];
  return { items, queries, warnings: [] as string[] };
}
