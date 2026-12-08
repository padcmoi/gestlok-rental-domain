/**
 * ═══════════════════════════════════════════════════════════════════════════
 * EVERYTHING AN IDENTITY DOCUMENT CARRIES AS A NAME, IN ONE PLACE.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER OF 05/09/2026, AND IT IS ABSOLUTE: « je t'avais demandé de
 * lire systématiquement les pièces avant de les traiter, et je vois que ça
 * n'était pas fait ! Je t'ordonne de coder ce point comme une règle absolue.
 * JE VEUX DE LA FIABILITÉ et de l'automatisation SANS ERREUR. »
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHAT TRIGGERED IT, AND IT IS DAMNING
 *
 * Mrs KEO's card (file 6312) carries, under printed labels:
 *
 *     NOM / Surname ................ KEO
 *     Prénoms / Given names ........ Sophea
 *     LIEU DE NAISSANCE ............ VILLEFICTIVE
 *     NOM D'USAGE / Alternate name . ép. FAURE
 *
 * The reading had ALREADY picked it up: `nomUsage = "FAURE"`, measured in the
 * server's kept reading. No more expensive model was at fault, no second reading
 * was needed: the engine had done its job.
 *
 * ⚠⚠ IT WAS THE CROSS-CHECKS THAT DID NOT LOOK AT THIS FIELD. Four
 * places compared an identity on `nom`, `nomNaissance` and `prenoms`, and
 * stopped there, while two others (`identite-trois-lectures`,
 * `controles-identite`) did read the married name. This DIVERGENCE is what
 * makes the error invisible: the code works somewhere, so one believes
 * it works everywhere.
 *
 * Consequence: Mrs KEO Sophea, married name FAURE, whom GP1 knows as « Sophea
 * FAURE », was not recognised on her own card. And I hacked together
 * heuristics to rebuild information already extracted, stored in the right
 * place, and paid for.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHAT THIS FILE GUARANTEES
 *
 * ⚠ ONE SINGLE PLACE GATHERS WHAT A DOCUMENT CARRIES. The day the reading
 * returns one more name field, adding it HERE will be enough for it to count
 * in ALL cross-checks. Nobody will have to think about it, and that is
 * exactly what « automatisation sans erreur » means.
 *
 * ⚠ A TEST PINS THE LIST (`noms-portes-par-la-piece.test.ts`): it fails as soon
 * as a name field of the schema is not listed here.
 */

/** The fields of an identity document reading that carry a SURNAME. */
export const SURNAME_FIELDS = ["nom", "nomNaissance", "nomUsage"] as const;

/** The fields that carry a GIVEN NAME. */
export const GIVEN_NAME_FIELDS = ["prenoms"] as const;

type IdCardReading = Record<string, unknown> | null | undefined;

function text(v: unknown) {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

/**
 * The surnames this card carries: surname, birth name, married name.
 *
 * ALL THREE COUNT EQUALLY. A married woman is known to her bank and her agency
 * by her married name, and to the civil registry by her birth name: both
 * designate her, neither prevails.
 */
export function documentSurnames(idCard: IdCardReading) {
  if (!idCard) return [];
  return SURNAME_FIELDS.map((c) => text(idCard[c])).filter((v) => v !== null);
}

/** The given names this card carries. */
export function documentGivenNames(idCard: IdCardReading) {
  if (!idCard) return [];
  return GIVEN_NAME_FIELDS.map((c) => text(idCard[c])).filter((v) => v !== null);
}

/**
 * EVERYTHING the card carries as identity, in one block.
 *
 * THIS IS THE FUNCTION THE MATCHERS CALL, never a hand-copied list of fields.
 * A copied list always ends up diverging from its neighbour, and that is what
 * happened on 05/09/2026.
 */
export function identityCarriedByDocument(idCard: IdCardReading) {
  return [...documentSurnames(idCard), ...documentGivenNames(idCard)].join(" ");
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHAT THE DOCUMENT CARRIES, IN ONE LINE, FOR THE SCREEN.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S ORDER, 07/09/2026, and it adds: « on a déjà dit 100 fois de
 * lire la pièce et de ne pas tenir compte du nom du fichier. »
 *
 * ⚠ WHAT TRIGGERED IT: RULE 20 CAUGHT OUT BY MY OWN
 * SCREEN. File 6094 uploads `piece_identite_Marta_elenaFERRAGUT_MASSOT.pdf`.
 * The document holds the passport of JAVIER PERE FERRAGUT, an elderly man.
 * All the files of this case carry that same name, including the property tax
 * notice, which itself says « FERRAGUT CARBONELL JAVIER ».
 *
 * The screen showed the FILE NAME under « pièce au nom d'une autre
 * personne ». So it confirmed the error instead of correcting it: the
 * property manager read « Marta elena FERRAGUT MASSOT » and rightly concluded,
 * given what she was shown, that it was the wrong document.
 *
 * ⚠ THE FILE NAME IS NEVER INFORMATION. It only serves to find
 * the document in GP1, so it comes AFTER what the document says about itself.
 *
 * ⚠ WE INVENT NOTHING: if the card returned neither surname nor first name, we return null and
 * the screen falls back on the file name, for lack of better (and says so).
 */
export function documentIdentitySummary(idCard: IdCardReading) {
  if (!idCard) return null;
  const surname = text(idCard.nomNaissance) ?? text(idCard.nom);
  const marriedName = text(idCard.nomUsage);
  const givenNames = text(idCard.prenoms);
  if (!surname && !givenNames) return null;

  const identity = [givenNames, surname].filter(Boolean).join(" ");
  const parts = [marriedName && surname && marriedName !== surname ? `${identity} (usage : ${marriedName})` : identity];

  const birthDate = text(idCard.dateNaissance);
  if (birthDate) {
    // The date reads the French way for the manager, without changing the
    // stored value: this is display, not a data conversion.
    const [year, month, day] = birthDate.split("-");
    parts.push(year && month && day ? `né(e) le ${day}/${month}/${year}` : `né(e) le ${birthDate}`);
  }
  const type = text(idCard.typeDocument);
  const country = text(idCard.paysEmetteur);
  const header = [type, country && country !== "FRA" ? `(${country})` : null].filter(Boolean).join(" ");
  return header ? `${header} : ${parts.join(", ")}` : parts.join(", ");
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ TWO SIDES OF THE SAME CARD THAT DO NOT SAY THE SAME THING.
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 12/09/2026, file 6963: the front is read « née le
 * 14/03/1986 », the back « née le 14/03/1996 », and the screen lined up two
 * documents, each with its buttons. « C'est peu compréhensible d'indiquer 2
 * pièces puisque c'est la même. Indique problème de lecture sur la CNI sur la
 * date de naissance, une lecture 14/03/1986, et une lecture 14/03/1996. Comme
 * ça le gestionnaire comprendra mieux et pourra rectifier à la main si
 * besoin. »
 *
 * ⚠ WE COMPARE WHAT EACH SIDE RETURNED, field by field, and we STATE the gap
 * with both readings and each side's file: that is what lets one
 * correct the right side. We do not decide which one is right: the machine
 * readable zone on the back has its check digits, but the property manager is the one who
 * opens the card. An empty side on a field is not a gap: the front
 * carries the place of birth, the back does not.
 */
export function cardSideDiscrepancies(sides: Array<{ nomFichier: string; cni: IdCardReading }>) {
  if (sides.length < 2) return [];
  const fields: Array<{
    cle: "dateNaissance" | "nom" | "nomNaissance" | "prenoms";
    libelle: string;
    lisible: (v: string) => string;
    meme: (a: string, b: string) => boolean;
  }> = [
    {
      cle: "dateNaissance",
      libelle: "la date de naissance",
      lisible: (v) => {
        const [year, month, day] = v.split("-");
        return year && month && day ? `${day}/${month}/${year}` : v;
      },
      meme: (a, b) => a === b,
    },
    { cle: "nom", libelle: "le nom", lisible: (v) => v, meme: sameWord },
    { cle: "nomNaissance", libelle: "le nom de naissance", lisible: (v) => v, meme: sameWord },
    { cle: "prenoms", libelle: "les prénoms", lisible: (v) => v, meme: sameWord },
  ];
  const discrepancies: string[] = [];
  for (const field of fields) {
    const readings = sides.flatMap((f) => {
      const fichier = f.nomFichier;
      const valeur = text(f.cni?.[field.cle]);
      return valeur !== null ? [{ fichier, valeur }] : [];
    });
    if (readings.length < 2) continue;
    const first = readings[0];
    const different = readings.find((x) => !field.meme(x.valeur, first.valeur));
    if (!different) continue;
    discrepancies.push(
      `Problème de lecture sur la carte d'identité, sur ${field.libelle} : ` +
        `une lecture ${field.lisible(first.valeur)} (${first.fichier}), ` +
        `une lecture ${field.lisible(different.valeur)} (${different.fichier}). ` +
        `Ouvrez la carte, puis corrigez la lecture fausse à la main ou validez celle qui est juste.`
    );
  }
  return discrepancies;
}

/** Two spellings of the same word: ignoring accents, case and punctuation. */
function sameWord(a: string, b: string) {
  const simplify = (s: string) =>
    s
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, " ")
      .trim();
  return simplify(a) === simplify(b);
}

/**
 * The spellings under which this person may be known.
 *
 * ONE PER SURNAME, with the given names: "KEO Sophea" AND "FAURE Sophea". GP1
 * often carries one, the card the other, and both must be recognised without
 * guessing anything.
 */
export function personNameVariants(idCard: IdCardReading) {
  const givenNames = documentGivenNames(idCard).join(" ");
  if (!givenNames) return documentSurnames(idCard);
  return documentSurnames(idCard).map((surname) => `${givenNames} ${surname}`);
}
