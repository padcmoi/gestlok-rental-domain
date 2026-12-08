/**
 * WHERE IS THE PROPERTY? Cross-checking the address across all documents.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY THIS FILE EXISTS (file 6381, 2026-08-04)
 *
 * The deed read « 13 Avenue Lavoisier », but the 13 was CROSSED OUT BY HAND and
 * replaced with 15. The application kept the 13, while the PNO insurance and
 * the tax record both said 15.
 *
 * A handwritten correction on a deed is common and perfectly valid.
 * We cannot expect the engine to always see it on a photo; we can,
 * however, CONFRONT what it read with what the other documents say.
 * That is what a real estate professional does.
 *
 * ⚠ NOT EVERY ADDRESS IS ABOUT THE PROPERTY. The one on the identity card
 * and the one on the RIB are the landlord's HOME: he does not necessarily live in the
 * dwelling he lets. Mixing them up would show a disagreement
 * where there is none. Only the documents that describe THE
 * DWELLING count here.
 *
 * ⚠ THIS MODULE CORRECTS NOTHING ON ITS OWN. It confronts and it warns.
 */

// ⚠ TWO FUNCTIONS WITH THE SAME NAME, AND THEY DO NOT DO THE SAME THING. The one in
// this file reads the number AT THE START of an address (« 11 bis avenue… »), to
// fill in a silent deed. The one in `address-equivalence` looks for the number that TOUCHES the
// street type, wherever it sits in the line: that is the one needed to
// compare two spellings of the same place.
import { areEquivalentAddresses, addressTokens, streetNumberInTokens } from "./address-equivalence";

/** An address found on a document, with its weight as evidence. */
export type AddressEvidence = {
  /** Address as written on the document. */
  adresse: string;
  /** What the manager will read: « la fiche des impôts », « l'assurance ». */
  source: string;
  poids: number;
};

/**
 * Weight by document type.
 *
 * ⚠ NEVER add the identity card or the RIB here: they carry the
 * landlord's home, not the property's address.
 */
export const ADDRESS_EVIDENCE_WEIGHTS = {
  /** DGFiP « informations sur un bien » record: the address of the premises. */
  ficheBien: 4,
  /** The « propriétés bâties » block of the tax notice designates the taxed property. */
  taxe: 3,
  /** The non-occupying owner insurance covers THIS dwelling. */
  pno: 3,
  /** The lease describes the let dwelling. */
  bail: 3,
  /** The service charge statement is drawn up for the building. */
  charges: 2,
} as const;

/** The street number of an address, if there is one. */
export function streetNumber(address: string | null | undefined) {
  const m = (address ?? "").trim().match(/^\s*(\d+)\s*(bis|ter|quater)?\b/i);
  if (!m) return null;
  return [m[1], m[2]].filter(Boolean).join(" ");
}

export type PropertyAddressVerdict = {
  /** The address that emerges from the file. */
  consensus: string | null;
  /** The documents that carry it. */
  appuis: AddressEvidence[];
  /** The documents that carry another one. */
  divergents: AddressEvidence[];
  /** True when the deed gives an address that nothing else confirms. */
  desaccord: boolean;
  alerte: string | null;
  /**
   * Street number the deed does not give and that the other documents
   * confirm. Null when the deed carries one, or when nothing agrees.
   *
   * The case comes from file 6381: the engine does not see the crossed-out number
   * on the photo of the deed and writes no digit. The PNO insurance and the
   * tax record both say « 15 ». Filling an EMPTY field from
   * agreeing documents is not bypassing the reading: it is
   * what the application already does with the DPE surface.
   */
  numeroComplete: string | null;
  /** How many documents carry this number. One alone is not enough. */
  numeroAppuyePar: number;
};

/**
 * Confronts the address read in the deed with those of the other documents.
 *
 * `adresseActe`: what the deed gives, address and city together.
 * `indices`: one entry per document that describes THE DWELLING.
 */
export function crossCheckPropertyAddress(deedAddress: string | null | undefined, evidence: AddressEvidence[]) {
  const usable = evidence.filter((i) => (i.adresse ?? "").trim().length > 3);
  if (usable.length === 0) {
    return {
      consensus: null,
      appuis: [],
      divergents: [],
      desaccord: false,
      alerte: null,
      numeroComplete: null,
      numeroAppuyePar: 0,
    };
  }

  // Grouping by place. `areEquivalentAddresses` already knows that a different
  // street number means another place: that is the whole point here.
  const groups: Array<{ adresse: string; membres: AddressEvidence[]; poids: number }> = [];
  for (const item of usable) {
    const g = groups.find((x) => areEquivalentAddresses(x.adresse, item.adresse));
    if (g) {
      g.membres.push(item);
      g.poids += item.poids;
      // Keep the most complete spelling, which will be offered to the
      // manager.
      if (item.adresse.length > g.adresse.length) g.adresse = item.adresse;
    } else {
      groups.push({ adresse: item.adresse, membres: [item], poids: item.poids });
    }
  }
  groups.sort((a, b) => b.poids - a.poids || b.membres.length - a.membres.length);

  const strongest = groups[0];
  const trimmedDeedAddress = (deedAddress ?? "").trim();
  const deedAgrees = !trimmedDeedAddress || areEquivalentAddresses(trimmedDeedAddress, strongest.adresse);
  const divergent = groups.slice(1).flatMap((g) => g.membres);

  /* ------------------------------------------------------------------
     THE STREET NUMBER MISSING FROM THE DEED.

     On file 6381, the engine does not see the crossed-out number on the
     photo and writes no digit. Two items say « 15 ».

     ⚠ AT LEAST TWO ITEMS, AND ALL IN AGREEMENT. A single item is not enough
     to write a number into a mandate, and two items that contradict each
     other even less so: in that case nothing is filled in.
     ------------------------------------------------------------------ */
  let completedNumber: string | null = null;
  let numberSupportCount = 0;
  if (!streetNumber(trimmedDeedAddress)) {
    const numbers = strongest.membres.map((m) => streetNumber(m.adresse)).flatMap((n) => (n ? [n] : []));
    const distinct = new Set(numbers);
    if (numbers.length >= 2 && distinct.size === 1) {
      completedNumber = numbers[0]!;
      numberSupportCount = numbers.length;
    }
  }

  if (deedAgrees) {
    return {
      consensus: strongest.adresse,
      appuis: strongest.membres,
      divergents: divergent,
      desaccord: false,
      alerte: null,
      numeroComplete: completedNumber,
      numeroAppuyePar: numberSupportCount,
    };
  }

  const sources = strongest.membres.map((m) => m.source);
  const sourceList = sources.length === 1 ? sources[0] : `${sources.slice(0, -1).join(", ")} et ${sources[sources.length - 1]}`;
  const n = strongest.membres.length;

  return {
    consensus: strongest.adresse,
    appuis: strongest.membres,
    divergents: divergent,
    desaccord: true,
    alerte:
      `L'acte indique « ${trimmedDeedAddress} », mais ${n} autre${n > 1 ? "s" : ""} ` +
      `pièce${n > 1 ? "s" : ""} du dossier ` +
      `${n > 1 ? "portent" : "porte"} « ${strongest.adresse} » ` +
      `(${sourceList}). Vérifiez l'acte : une correction manuscrite sur ` +
      `le numéro de voie est fréquente et fait foi.`,
    numeroComplete: completedNumber,
    numeroAppuyePar: numberSupportCount,
  };
}

/* ═══════════════════════════════════════════════════════════════════════
   GROUP THE SPELLINGS OF THE SAME ADDRESS (the agency's request, 17/08/2026)

   « Je veux que tu fasses une synthèse lorsqu'il y a des adresses
   concordantes […] donc tu mets 1 adresse et tous les documents qui la
   mentionnent. »

   THE OBSERVED DEFECT (file 6273): the property address choice box
   displayed NINE lines, one per document, of which SEVEN named the same place
   spelled differently (« 17 Rue des Saules 99123 Villeneuve-les-Essais », « 17 B RUE
   DES SAULES », « 17B RUE DES SAULES »…). The manager had to compare seven
   variants by eye to find the only TWO that really referred to
   somewhere else: the managing agent's address on the charges statement, and the
   owner's address on their identity document.

   ⚠ NO NEW COMPARISON IS WRITTEN HERE. It is `areEquivalentAddresses`
   that decides, as everywhere else in the domain. A second algorithm
   would diverge from the first at the first fix, and two modules that do not
   give the same answer to the same question are worse than a single imperfect one.
   ═══════════════════════════════════════════════════════════════════════ */

/** A group of spellings that designate the same place. */
export type AddressGroup = {
  /**
   * The most complete spelling of the group: the one that will be displayed, and therefore
   * the one that will go into the mandate.
   */
  retenue: string;
  /** All the spellings of the group, in their order of arrival. */
  membres: string[];
};

/**
 * The first short number of the address, i.e. its street number IN THE SENSE
 * OF `areEquivalentAddresses` (a five-digit number is a postcode).
 *
 * ⚠ This is NOT a second comparison: it is the same rule that
 * `areEquivalentAddresses` already applies between two addresses, reread here to
 * be able to set it against a whole GROUP. `streetNumber` does not fit
 * this use: it takes « 17 B » as 17 and « 17 bis » as « 17 bis », while
 * the business comparison treats both as 17. Using it
 * would separate two spellings the business recognises as one.
 */
function comparisonStreetNumber(address: string) {
  // ⚠ SAME RULE AS `areEquivalentAddresses`, and it had to be fixed in both
  // places: the street number is the one touching the street type, not the
  // first number found. A Swiss postcode has four digits: « EXEMPELDORF
  // (SUISSE) (9999), 7 impasse des Glycines » returned 9999, and this false number
  // prevented grouping with « 7 IMPASSE DES GLYCINES CH 9999
  // EXEMPELDORF ». Two diverging rules are a defect that comes back through the
  // back door.
  return streetNumberInTokens(addressTokens(address));
}

/** Does the address carry a postcode? */
function hasPostcode(address: string) {
  return addressTokens(address).some((t) => /^\d{5}$/.test(t));
}

/**
 * How to rank the spellings of a group from least to most complete.
 *
 * The agency, 17/08/2026: the displayed line must be « celle qui porte le numéro,
 * le complément, le code postal et la ville », not the first one found, because
 * it is the one that goes into the mandate. Raw length is not enough: a
 * verbose spelling without a postcode would beat a complete address,
 * and the mandate would lose the postcode, on which the rent-controlled zone
 * and the fee cap depend.
 *
 * Criteria, in order: carries a street number, carries a postcode, then
 * number of distinct words (this is where the building, the stairwell and the city
 * count), then raw length.
 */
function completeness(address: string) {
  return [
    comparisonStreetNumber(address) ? 1 : 0,
    hasPostcode(address) ? 1 : 0,
    new Set(addressTokens(address)).size,
    address.trim().length,
  ];
}

/** Is the first spelling more complete than the second? */
function isMoreCompleteThan(candidate: string, incumbent: string) {
  const a = completeness(candidate);
  const b = completeness(incumbent);
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  // On a strict tie, the first arrival stays: two runs on the same
  // file must offer the same address to the manager.
  return false;
}

/**
 * Does this spelling belong in this group?
 *
 * ⚠ IT IS COMPARED WITH EVERY MEMBER, NOT ONLY WITH THE KEPT SPELLING. « 17B RUE
 * DES SAULES » (property tax notice, without city) does not reach the two
 * significant words the comparison requires against « 17 B RUE DES SAULES 99123
 * VILLENEUVE-LES-ESSAIS », but reaches them against « 17 B Rue des Saules ». Confronting it
 * only with the group representative would leave it alone on its line while two
 * other documents of the file recognise it.
 */
function accepts(group: string[], value: string) {
  // ⚠ A DIFFERENT STREET NUMBER FORBIDS THE GROUP, EVEN WHEN A PARTIAL
  // SPELLING AGREES. `areEquivalentAddresses` already refuses two different
  // numbers; this check only extends its refusal to the whole group, which
  // the partial spelling could otherwise link step by step. On 6273,
  // the service charge statement carries « 6 rue Capitaine Pierre Lavigne », which is the
  // head office of the SYNDIC: merging it into the property's group would erase the
  // only clue that this document is about something else.
  const streetNo = comparisonStreetNumber(value);
  if (streetNo) {
    for (const member of group) {
      const other = comparisonStreetNumber(member);
      if (other && other !== streetNo) return false;
    }
  }
  return group.some((m) => m === value || areEquivalentAddresses(m, value));
}

/**
 * The street number of a group.
 *
 * It is unique by construction: `accueille` refuses to let in a
 * spelling that carries another one. Null when no member gives one.
 */
function groupStreetNumber(group: Array<{ valeur: string }>) {
  for (const m of group) {
    const n = comparisonStreetNumber(m.valeur);
    if (n) return n;
  }
  return null;
}

/**
 * Groups the spellings that designate the same place.
 *
 * Returns one group per place, in order of appearance, each group carrying
 * the most complete spelling of its members. Every value received
 * comes out, exactly once: the caller rebuilds its screen without
 * losing anything, and no document disappears from the provenance.
 */
export function groupMatchingAddresses(values: string[]) {
  // The order of arrival is kept on each spelling: the screen lines
  // must not reorder before the manager's eyes because two
  // groups merged.
  const groups: Array<Array<{ rang: number; valeur: string }>> = [];

  values.forEach((value, rank) => {
    const candidates = groups.filter((g) =>
      accepts(
        g.map((e) => e.valeur),
        value
      )
    );
    if (candidates.length === 0) {
      groups.push([{ rang: rank, valeur: value }]);
      return;
    }

    const target = candidates[0];
    target.push({ rang: rank, valeur: value });

    /* ⚠ ONE SPELLING CAN JOIN TWO OTHERS THAT DID NOT RECOGNISE EACH OTHER,
       AND THAT IS THE HEART OF CASE 6273. « 17B RUE DES SAULES » (tax notice, no
       city) does not reach the two significant words required against the
       full spellings, but reaches them against « 17 B Rue des Saules »: the
       day the latter arrives, the two lines become one.

       ⚠⚠ EXCEPT ON THE STREET NUMBER, WHICH IS NEVER CROSSED. Two groups
       bearing two different numbers designate two places, and nothing
       joins them: this is what keeps the managing agent's office (« 6 rue Capitaine
       Pierre Lavigne ») out of the property's group, even if a partial spelling
       seemed able to act as a bridge. */
    let streetNo = groupStreetNumber(target);
    for (const other of candidates.slice(1)) {
      const otherNumber = groupStreetNumber(other);
      if (streetNo && otherNumber && streetNo !== otherNumber) continue;
      target.push(...other);
      streetNo = streetNo ?? otherNumber;
      groups.splice(groups.indexOf(other), 1);
    }
  });

  return groups.map((group) => {
    const members = [...group].sort((a, b) => a.rang - b.rang).map((e) => e.valeur);
    let chosen = members[0];
    for (const m of members) if (isMoreCompleteThan(m, chosen)) chosen = m;
    return { retenue: chosen, membres: members };
  });
}

/**
 * The requirements whose value IS an address, and for which agreeing
 * spellings are grouped into a single choice line.
 *
 * ⚠ TWO KEYS ONLY, AND ON PURPOSE. Grouping « what looks alike » on
 * a name, a surface or a rate would apply to values that are not
 * addresses a comparison written for addresses. A test checks that these
 * two keys still exist in MANDATE_REQUIREMENTS: renaming a requirement without
 * touching this would silently disable the grouping.
 */
export const ADDRESS_VALUED_NEEDS = new Set(["adresseBien", "domicileMandant"]);
