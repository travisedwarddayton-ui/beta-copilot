/**
 * The development extract: what ProClient would return, until it returns it.
 *
 * This is not client data and it is not a demonstration prop. ProClient is the
 * system of record and the read connector is the first workstream, so until
 * that connector is accepted there is no book to load. Rather than let the
 * client carry a literal in its own source, which is where it was, the extract
 * lives here behind the same loadBook boundary the real connector will use.
 * When the connector lands, this file is deleted and nothing above it changes.
 *
 * Every figure traces to the specification rather than to invention:
 *   class rates and the mix          S3.4
 *   the worked account and its range S6.2.2
 *   segment priority for injection   S3.5
 * Names beyond the one the specification works through are placeholders and are
 * marked as such, because a plausible invented client name is the kind of thing
 * that gets read back as real.
 */
import type { Account, Prospect, AdapterPayloads } from "../../core/src/domain.js";

/** Lyon and its ring, the territory the specification's worked day runs over. */
const GEO: Record<string, { lat: number; lon: number }> = {
  a0: { lat: 45.764, lon: 4.836 }, a1: { lat: 45.782, lon: 4.872 },
  a2: { lat: 45.731, lon: 4.812 }, b0: { lat: 45.702, lon: 4.901 },
  b1: { lat: 45.812, lon: 4.781 }, b2: { lat: 45.688, lon: 4.845 },
  c0: { lat: 45.799, lon: 4.918 }, c1: { lat: 45.671, lon: 4.773 },
};

/**
 * SEED. Placeholder names, real structure: the A/B/C mix and the visit debt
 * spread are what the planner is being asked to reason over, and those come
 * from S3.4. Garage Dupont is the specification's own worked account, S6.2.2.
 */
const ROWS: (Account & { geo: { lat: number; lon: number } })[] = [
  { id: "a0", repId: "carlini", name: "Garage Dupont", klass: "A", visitsYtd: 4, geo: GEO["a0"]! },
  { id: "a1", repId: "carlini", name: "SEED Carrosserie Bellecour", klass: "A", visitsYtd: 7, geo: GEO["a1"]! },
  { id: "a2", repId: "carlini", name: "SEED Auto Service Gerland", klass: "A", visitsYtd: 2, geo: GEO["a2"]! },
  { id: "b0", repId: "carlini", name: "SEED Meca Rhone", klass: "B", visitsYtd: 1, geo: GEO["b0"]! },
  { id: "b1", repId: "carlini", name: "SEED Garage du Parc", klass: "B", visitsYtd: 3, geo: GEO["b1"]! },
  { id: "b2", repId: "carlini", name: "SEED Point Auto Vaise", klass: "B", visitsYtd: 0, geo: GEO["b2"]! },
  { id: "c0", repId: "carlini", name: "SEED Pieces Est", klass: "C", visitsYtd: 0, geo: GEO["c0"]! },
  { id: "c1", repId: "carlini", name: "SEED Atelier Ouest", klass: "C", visitsYtd: 2, geo: GEO["c1"]! },
] as (Account & { geo: { lat: number; lon: number } })[];

/** Prospects sit off the book by definition, and carry the segment R3 ranks on. */
const PROSPECTS: Prospect[] = [
  { id: "p1", name: "SEED Atelier Neuf Croix-Rousse", segment: "atelier", segmentPriority: 9, geo: { lat: 45.771, lon: 4.858 }, signal: "SEED" },
  { id: "p2", name: "SEED Carrosserie Part-Dieu", segment: "carrosserie", segmentPriority: 6, geo: { lat: 45.745, lon: 4.889 }, signal: "SEED" },
  { id: "p3", name: "SEED Concession Nord", segment: "concession", segmentPriority: 3, geo: { lat: 45.820, lon: 4.740 }, signal: "SEED" },
];

/** The rows a real loadBook would receive from the connector. */
export function seedRows(): Account[] {
  // The geocode travels with the account. It used to be looked up by id in a
  // table only this file knew, so any book that did not come from here had
  // every stop collapse onto one point and a tour of zero minutes.
  return ROWS.map((a) => ({ ...a }));
}

/** Geocodes, in the same order as the rows, because the matrix is positional. */
export function seedGeocodes(ids: string[]): { lat: number; lon: number }[] {
  return ids.map((id) => GEO[id] ?? GEO["a0"]!);
}

export function seedProspects(): Prospect[] {
  return PROSPECTS;
}

/** True when the product is running on the seed rather than on a connector. */
export const RUNNING_ON_SEED = true;

/**
 * The product master, as SAP would return it, P8.
 *
 * Grounding is checked against this list, so what is missing here is refused
 * on the visit screen. That is the intended behaviour and it is also why the
 * list is short: a wide list makes the gate agreeable and useless. Freinage is
 * the specification's own worked range, S6.2.2; the rest are marked SEED and
 * carry no claim about Beta's actual catalogue.
 */
export function seedProducts(): NonNullable<AdapterPayloads["products"]> {
  return [
    { ref: "freinage", family: "chassis" },
    { ref: "cliquet", family: "outillage" },
    { ref: "SEED filtration", family: "moteur" },
    { ref: "SEED suspension", family: "chassis" },
    { ref: "SEED batterie", family: "electrique" },
  ];
}

/** Everything the grounding gate is allowed to consult for this rep. */
export function seedSources(accounts: Account[]): AdapterPayloads {
  return { products: seedProducts(), accounts };
}
