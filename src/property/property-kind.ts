/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHAT THE PROPERTY IS, AS GP1 SAYS IT, KNOWN BEFORE THE DEED IS EVEN OPENED.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER, 08/09/2026, on file 6094: « je me rends compte d'un
 * problème. Ce dossier est un parking à louer, donc il y a beaucoup moins de
 * documents requis, et tu ne l'as pas vu alors que c'est dans GP. Tu vas devoir
 * indiquer le type de bien à louer dès la lecture de GP, AVANT l'acte. »
 *
 * ⚠ AND GP1 SAYS IT THREE TIMES, without the slightest ambiguity. Recorded on 6094:
 *
 *     location_type   « Stationnement »
 *     type_of_lease   « Stationnement »
 *     dpe             « Non Applicable »
 *
 * The information was there, free, from the first second of the journey, and
 * the screen still asked the landlord for a DPE, a living area measurement and
 * the diagnostics of a dwelling for a car space.
 *
 * ⚠⚠ WHY IT WAS NOT SEEN, although it was READ. `location_type` did reach the
 * domain (`bien.nature`, gp1-reprise.ts), but only one place used it: the last
 * sentence of the email to the landlord, with a filter that knew neither
 * « stationnement » nor « parking » and therefore returned null. It is the
 * « computed, never stored » defect in its most costly form: the data is
 * there, paid for, accurate, and no decision relies on it.
 *
 * ⚠ THIS FILE DECIDES NOTHING ABOUT DOCUMENTS. It only says WHAT THE PROPERTY
 * IS. What follows from it (which diagnostics become inapplicable) is a
 * regulatory call that belongs to the agency, and it is coded elsewhere once it
 * has made it (rule 22: observe, never decide).
 */

/** What a let property can be, from the point of view of obligations. */
export type PropertyKind =
  /** Flat, house, studio: the residential lease and its diagnostics. */
  | "logement"
  /** Parking space, box, garage let ON ITS OWN: neither dwelling nor business premises. */
  | "stationnement"
  /** Commercial or professional premises, office. */
  | "local"
  /** Land, garden, undeveloped plot. */
  | "terrain"
  /** Cellar, storeroom, attic let on its own. */
  | "annexe"
  /** GP1 says nothing, or says something we cannot classify. */
  | "inconnue";

/**
 * ⚠⚠ THE WORDS GP1 ACTUALLY USES, recorded on the files of the portfolio:
 * « Appartement T3 », « Maison », « Maison individuelle », « Stationnement ».
 *
 * ⚠ ORDER MATTERS, THE FIRST PATTERN WINS. « Local commercial » and « local
 * d'habitation » start the same way: dwelling therefore comes first, and
 * « local » only picks up what remains.
 *
 * ⚠ WE DO NOT GUESS. An unknown label returns « inconnue », never « logement »
 * by default: assuming a dwelling would request diagnostics wrongly, and
 * assuming a parking space would FORGET some, which is worse. A doubt is stated.
 */
const GP1_WORDINGS: Array<{ motif: RegExp; nature: PropertyKind }> = [
  {
    motif: /appartement|maison|studio|villa|duplex|loft|chambre|logement|habitation|t[1-9]\b|f[1-9]\b/i,
    nature: "logement",
  },
  { motif: /stationnement|parking|garage|box\b|emplacement/i, nature: "stationnement" },
  { motif: /terrain|parcelle|jardin|lot\s*[àa]\s*b[âa]tir/i, nature: "terrain" },
  { motif: /cave|cellier|grenier|combles?\b|remise/i, nature: "annexe" },
  { motif: /local|commerce|commercial|bureau|professionnel|entrep[ôo]t|atelier/i, nature: "local" },
];

/**
 * THE KIND OF PROPERTY, FROM WHAT GP1 WRITES.
 *
 * @param label GP1 `location_type`, as is (« Stationnement », « Appartement T3 »...)
 */
export function propertyKindFromGp1(label: string | null | undefined) {
  const text = (label ?? "").trim();
  if (!text) return "inconnue";
  for (const r of GP1_WORDINGS) if (r.motif.test(text)) return r.nature;
  return "inconnue";
}

/**
 * ⚠⚠ IS THE PROPERTY A DWELLING? This question, and it alone, drives the
 * obligations of the residential lease.
 *
 * ⚠ RETURNS `null` WHEN WE DO NOT KNOW, and certainly not `false`: an « I do
 * not know » treated as a « no » would silently drop the DPE and the
 * diagnostics of a real dwelling. Three answers, not two.
 */
export function isDwelling(label: string | null | undefined) {
  const n = propertyKindFromGp1(label);
  if (n === "inconnue") return null;
  return n === "logement";
}

/** The word to write in a sentence: « la mise en location de votre ... ». */
export function propertyKindNoun(label: string | null | undefined) {
  const WORDS: Record<PropertyKind, string | null> = {
    logement: null, // ⚠ GP1's label is kept, it is more precise: « maison », « appartement ».
    stationnement: "emplacement de stationnement",
    local: "local",
    terrain: "terrain",
    annexe: "local annexe",
    inconnue: null,
  };
  const n = propertyKindFromGp1(label);
  if (n === "logement") {
    // ⚠ GP1 writes « Appartement T3 »: only the first word, the one that is
    // spoken, is kept. « la mise en location de votre Appartement T3 » would
    // read like a catalogue reference.
    const first =
      (label ?? "")
        .trim()
        .split(/[\s,]+/)[0]
        ?.toLowerCase() ?? "";
    return first || null;
  }
  return WORDS[n];
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE MANDATE NEEDS THAT DO NOT APPLY WHEN IT IS NOT A DWELLING.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠ THE AGENCY'S FINDING, 08/09/2026, SCREEN IN FRONT OF IT: « j'ai toujours
 * l'ancienne version. » The agency did have the new one (the property type was shown,
 * the tax record was set aside) but the BOTTOM of the screen still asked for
 * the DPE, the property tax number and « les équipements du logement », and
 * the alert at the top mentioned lead and asbestos surveys. For a parking space.
 *
 * ⚠⚠ ALWAYS THE SAME DEFECT: the rule set on one path, missing from the
 * others. The checkboxes and the diagnostics knew; the mandate needs did not.
 * This list therefore lives in ONE place only, and every path calls it.
 *
 * ⚠ WHAT IS STILL REQUESTED, AND IT DESERVES A SECOND LOOK: the address, the
 * description of the lots, the co-ownership, the managing agent, the shares,
 * the rent, the charges, the security deposit, the identity, the bank
 * details, the insurance. A parking space is let with a contract, a rent and
 * a security deposit like anything else.
 *
 * ⚠⚠ AND THE TAX IDENTIFIER, WHICH I HAD WRONGLY SET ASIDE. The agency's
 * correction of 08/09/2026: « pour tous les biens il faut l'identifiant
 * fiscal, ici tu ne réclames pas. » EVERY land-registered unit has one, a
 * garage as much as a flat, and MyNotary expects it. I had concluded from the
 * record's title (« informations sur un bien », with living area and number
 * of rooms) that it only covered dwellings: that was reasoning on the label,
 * not on the rule.
 *
 * ⚠ AND « meubleEtTypeBail » STAYS, on purpose: a parking space let on its own
 * is not governed by the 1989 act, but MyNotary still expects an answer on
 * that field, and it is for the property manager to give it, not for me to
 * guess it.
 */
const INAPPLICABLE_OUTSIDE_DWELLINGS: Record<Exclude<PropertyKind, "logement" | "inconnue">, string[]> = {
  stationnement: [
    // The living area is a statement of the residential lease.
    "surfaceHabitable",
    // The DPE only covers residential or tertiary buildings.
    "dpe",
    // The construction year only serves to decide lead and asbestos.
    "anneeConstruction",
    // The DWELLING's equipment: boiler, ventilation, septic tank...
    "equipementsLogement",
  ],
  annexe: ["surfaceHabitable", "dpe", "anneeConstruction", "equipementsLogement"],
  terrain: [
    "surfaceHabitable",
    "dpe",
    "anneeConstruction",
    "equipementsLogement",
    // Bare land has no building co-ownership, no managing agent, no equipment.
    "syndic",
  ],
  /**
   * ⚠ COMMERCIAL OR PROFESSIONAL PREMISES ARE NOT A DWELLING, BUT THEY HAVE A
   * DPE: the diagnostic covers residential AND tertiary buildings. Only what
   * concerns housing itself is set aside here.
   */
  local: ["surfaceHabitable", "equipementsLogement"],
};

/**
 * THE NEED KEYS THAT DO NOT APPLY TO THIS PROPERTY.
 *
 * ⚠ RETURNS AN EMPTY SET for a dwelling, for an unknown kind and for a missing
 * kind: a question is never dropped on a doubt.
 */
export function inapplicableNeedKeys(label: string | null | undefined) {
  const n = propertyKindFromGp1(label);
  if (n === "logement" || n === "inconnue") return new Set<string>();
  return new Set(INAPPLICABLE_OUTSIDE_DWELLINGS[n] ?? []);
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE WORD THE PROPERTY MANAGER SEES IN GP1, WHICH IS NOT ALWAYS THE ONE
 * THE API SENDS US.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠ THE AGENCY'S ORDER, 08/09/2026, with a GP1 screenshot: « c'est GP1 qui te le
 * donne et qui indique garage/parking, c'est ce que tu dois reprendre. »
 *
 * ⚠⚠ AND THERE IS INDEED A GAP, CHECKED ON SEVERAL FILES OF THE PORTFOLIO:
 *
 *     what the API returns     what the GP1 screen shows
 *     « Stationnement »        « Garage / Parking »
 *     « Appartement T3 »       « Appartement T3 »   (identical)
 *     « Villa T2 »             « Villa T2 »         (identical)
 *
 * The field is the same (`location_type`): GP1's interface translates the
 * stored value into a dropdown label. The API returns the raw value.
 *
 * ⚠ WHY THE SCREEN WORD IS USED: the property manager reads GP1 on one side
 * and our screen on the other. Two words for the same thing make her wonder
 * whether it is the same file, and that is exactly the kind of hesitation
 * that gets a document reopened for nothing.
 *
 * ⚠⚠ ONLY VERIFIED WORDS ARE TRANSLATED. A label missing from this table is
 * shown AS IS, never reworded: inventing a translation would put on screen a
 * word GP1 uses nowhere.
 */
const AS_GP1_SHOWS_IT: Record<string, string> = {
  stationnement: "Garage / Parking",
};

/**
 * THE LABEL TO SHOW, in GP1's vocabulary.
 *
 * @param label `location_type` as the API returns it
 */
export function gp1PropertyKindLabel(label: string | null | undefined) {
  const raw = (label ?? "").trim();
  if (!raw) return null;
  return AS_GP1_SHOWS_IT[raw.toLowerCase()] ?? raw;
}

/**
 * WHAT TO TELL THE PROPERTY MANAGER, as soon as the file is opened.
 *
 * ⚠ IT IS ANNOUNCED BEFORE THE DEED, as the agency asked: it explains why the list
 * of expected documents will be short, and it keeps her from looking for a
 * DPE that will never exist.
 *
 * ⚠ IT DOES NOT SAY what is set aside: this file observes the kind, it does
 * not decide the obligations.
 */
export function propertyKindNotice(label: string | null | undefined) {
  const n = propertyKindFromGp1(label);
  const raw = (label ?? "").trim();
  if (n === "logement" || !raw) return null;
  if (n === "inconnue") {
    return (
      `GP1 annonce un bien de type « ${raw} », que je ne sais pas ranger parmi les natures ` +
      `connues. Les pièces réclamées sont donc celles d'un logement : vérifiez que c'en est bien un.`
    );
  }
  const WHAT: Record<PropertyKind, string> = {
    stationnement: "un emplacement de stationnement",
    local: "un local qui n'est pas un logement",
    terrain: "un terrain",
    annexe: "un local annexe",
    logement: "",
    inconnue: "",
  };
  return `GP1 annonce « ${raw} » : ce bien est ${WHAT[n]}, pas un logement.`;
}
