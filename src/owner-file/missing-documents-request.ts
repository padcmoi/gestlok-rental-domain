import { tenantFileRequestText, paymentProofRequestText } from "../lease/sitting-tenant-requirements";
import type { DocumentChecklistItem, OwnerFileCompleteness } from "./owner-file-completeness";
import type { EmploymentSituationKey } from "../lease/sitting-tenant-documents-by-employment-status";

/**
 * ═════════════════════════════════════════════════════════════════════════
 * THE MESSAGE THAT REQUESTS THE MISSING DOCUMENTS, READY FOR GP1.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE TEXT IS THE AGENCY'S, 05/09/2026. The agency wrote it itself after reading my
 * first version: "I find this text very technical, it does not make you want to
 * take it on and see the request positively. Picture an owner who already finds
 * building this whole file tedious and whom you are asking for even more. Speak
 * to him less robotically, without sinking into pathos, but phrase the request
 * positively."
 *
 * What follows is THEREFORE NOT A PROPOSAL: it is the agency's wording, transposed word
 * for word, with only the variables that change from one file to another. It is
 * not to be "rephrased" or "improved".
 *
 * ═════════════════════════════════════════════════════════════════════════
 * WHAT IS VARIABLE, AND NOTHING ELSE
 * ═════════════════════════════════════════════════════════════════════════
 *
 *   N   expected documents          ← the required boxes of the file
 *   P   those already processed     ← the acquired boxes
 *   M   missing documents           ← what the list below enumerates
 *   xxx kind of property            ← house, flat, commercial premises...
 *
 * ⚠⚠ EACH DOCUMENT HAS ITS TITLE AND EXPLANATION, WRITTEN FOR THE LANDLORD.
 * The box reason is written for the MANAGER: it speaks of the landlord in the
 * third person ("the full deed must be requested from the landlord") and uses
 * our vocabulary. Copying it into an email addressed to him was the main fault
 * of the first version.
 *
 * ═════════════════════════════════════════════════════════════════════════
 * WHERE THIS TEXT LANDS, AND WHAT THAT IMPOSES
 * ═════════════════════════════════════════════════════════════════════════
 *
 * In `step_2_comments`, the only variable of GP1's "M3" email
 * (`folder_email_celery(pk, 2)`, template `emails_html/mail-03.html`).
 *
 * 1. **The HTML is rendered as is**: the field is a rich text editor.
 * 2. ⚠⚠ **NEVER DOUBLE BRACES.** Our text is itself interpreted as a Django
 *    template before sending: `{{ x }}` would be replaced with nothing,
 *    silently, in an email already sent.
 * 3. **9,990 characters** at most on the GP1 side.
 *
 * ⚠ GP1'S TEMPLATE ALREADY SAYS, ABOVE OUR TEXT: "Bonjour" then "Votre dossier
 * est incomplet, des pièces supplémentaires doivent être fournies pour le
 * compléter". The agency's text opens with "Bonne nouvelle, votre dossier est
 * presque complet": the two contradict each other. Reported to the agency on
 * 05/09/2026: it is the agency's call, GP1's fixed text is not ours.
 */

/** One line of the message: what is missing, told to the landlord. */
export type RequestedDocumentLine = {
  /** The document title, as the landlord will recognise it. */
  libelle: string;
  /** The explanation, written for him. */
  motif: string;
  /**
   * ⚠ A LIST BELOW THE EXPLANATION, one line per entry, when the request is one
   * (the equipment checkboxes, the agency, 11/09/2026: "put the equipment items one
   * below the other, as a list"). Ten names in a row in a sentence cannot be read.
   */
  lignes?: string[];
  /** The sentence after the list, if any. */
  apres?: string;
};

export type MissingDocumentsRequest = {
  /** The documents that no file document carries. */
  aFournir: RequestedDocumentLine[];
  /** The documents received, readable, but not sufficient. */
  aCompleter: RequestedDocumentLine[];
  /** The documents submitted but unusable: to be sent again. */
  aRedeposer: RequestedDocumentLine[];
  /**
   * ⚠ WHAT IS NOT SENT TO THE LANDLORD: the documents the file carries and that
   * our reading did not return. They are reread in one click, and he has
   * nothing to do about them.
   */
  pourLaGestionnaire: RequestedDocumentLine[];
  /**
   * ⚠ WHAT WE ASK TO CONFIRM, WITH NO DOCUMENT TO SUBMIT: the dwelling's
   * equipment (the agency, 11/09/2026). These lines do not count among the missing
   * documents, and come after them.
   */
  aConfirmer: RequestedDocumentLine[];
  /**
   * How many DOCUMENTS the message requests, across all screens (boxes,
   * diagnostics, certificates). Zero with a confirmation: the file is complete,
   * only an answer is still needed.
   */
  documentsReclames: number;
  /** The message body, ready to paste into GP1. Empty when there is nothing. */
  texte: string;
  /** True when there is nothing to request or confirm: the file is complete. */
  rienAReclamer: boolean;
};

export type MissingDocumentsRequestContext = {
  /** How many documents the file expects, and how many are acquired. */
  attendues?: number;
  traitees?: number;
  /**
   * The kind of property, as written to the landlord: "maison", "appartement",
   * "local commercial". ⚠ When empty, we write "bien": we do not invent what is
   * being let.
   */
  natureBien?: string | null;
  /** Who signs, and in which role. */
  signature?: { nom: string; fonction: string } | null;
  /**
   * ⚠⚠ THE SITTING TENANT'S STATUS, when GP1 provides it (`app_tenant.status_pro`).
   * When known, the tenant file request lists only HIS documents instead of
   * enumerating the eight statuses.
   */
  statutLocataire?: EmploymentSituationKey | null;
  /**
   * ⚠⚠ WHAT WE ASK THE LANDLORD TO CONFIRM, without making him submit anything.
   *
   * The agency's request, 11/09/2026: "in your final request you should also ask for
   * confirmation of the dwelling's private equipment, the manager will decide on
   * the final message."
   *
   * ⚠ A confirmation is not a document: it counts neither in "the N missing
   * documents" nor in the expected documents. The email's figure stays exact,
   * and the request comes after the documents, under its own sentence.
   */
  confirmations?: RequestedDocumentLine[];
};

/**
 * ⚠ DOES THIS REASON SAY THAT OUR READING FAILED?
 *
 * Three reasons from `owner-file-completeness` point to work that is ours: an
 * interrupted reading, a document read before a type existed, a value to
 * reread. The landlord has nothing to do in these three cases.
 */
function isOurReadingIssue(reason: string) {
  return /relecture|relire|relanc|interrompue|n'est pas encore connu|le Kbis qui le nomme/i.test(reason);
}

/**
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ HOW MANY DOCUMENTS THIS FILE REALLY EXPECTS.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * ⚠⚠ THE AGENCY'S FINDING, 08/09/2026: "it is not always the same number of
 * documents, here we saw there were more."
 *
 * ⚠ THE CAUSE, AND IT WAS IN THE DATA PATH: the announced count came ONLY from
 * the table boxes (`computeOwnerFileCompleteness().exigees`), while the email
 * also lists the DIAGNOSTICS, which come from another screen and fit in no box.
 * The message therefore announced the box count as the expected documents
 * while requesting documents that were not among those boxes. Two screens, two
 * counts, and a sum nobody made.
 *
 * ⚠ AND THE SAME DEFECT SKEWED "PROCESSED": the diagnostics already in the file
 * did not count either, so the landlord was credited with less work than he had
 * done.
 *
 * ⚠⚠ AN EXPIRED DIAGNOSTIC DOES NOT COUNT AS PROCESSED. It is in the file, but
 * must be redone: we request it, so we cannot credit it to the landlord. That is
 * why the count of acquired diagnostics is derived from the MISSING ones (absent
 * AND expired), never from the "present" ones.
 *
 * ⚠ THIS FUNCTION IS THE ONLY PLACE WHERE THIS TOTAL IS COMPUTED. The screen
 * calls it rather than adding up itself: two sums would diverge, like the two
 * counts just brought together.
 */
export function countOwnerFileDocuments(
  boxes: { exigees: number; vertes: number } | null | undefined,
  diagnostics: { exiges: number; manquants: number } | null | undefined
) {
  const requiredBoxCount = Math.max(0, boxes?.exigees ?? 0);
  const greenBoxCount = Math.max(0, Math.min(boxes?.vertes ?? 0, requiredBoxCount));
  const requiredDiagnostics = Math.max(0, diagnostics?.exiges ?? 0);
  const missingDiagnostics = Math.max(0, Math.min(diagnostics?.manquants ?? 0, requiredDiagnostics));
  return {
    attendues: requiredBoxCount + requiredDiagnostics,
    traitees: greenBoxCount + (requiredDiagnostics - missingDiagnostics),
  };
}

/** The minimal cleanup GP1 requires: never double braces. */
export function stripTemplateBraces(text: string) {
  return text.replace(/\{\{/g, "(").replace(/\}\}/g, ")");
}

/** Escapes what would break the email's HTML. */
function toHtml(text: string) {
  return stripTemplateBraces(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * ═════════════════════════════════════════════════════════════════════════
 * WHAT WE TELL THE LANDLORD, DOCUMENT BY DOCUMENT.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * ⚠ TWO TEXTS PER DOCUMENT, BECAUSE THERE ARE TWO SITUATIONS: it was not found
 * at all (`absent`), or it was received and is not sufficient (`approchant`).
 * The two are not requested the same way, and that is exactly the nuance the agency
 * wrote for the deed: "Vous nous avez adressé une attestation notariée : elle
 * établit bien que vous êtes propriétaire. Mais certaines mentions présentes
 * dans l'acte sont nécessaires pour la rédaction du mandat."
 *
 * ⚠ WE SAY WHERE TO FIND THE DOCUMENT when we know it from a reliable source,
 * and never otherwise. The property's tax number is on impots.gouv.fr, section
 * "Gérer mes biens immobiliers"; I did not check that it also appears on the
 * property tax notice, so we do not write it.
 */
const LANDLORD_TEXTS: Record<string, { titre: string; absent: string; approchant?: string }> = {
  titrePropriete: {
    titre: "Votre acte de propriété complet",
    absent: "Il établit que vous êtes propriétaire du bien, et porte les mentions " + "que le mandat doit reprendre.",
    approchant:
      "Vous nous avez adressé une attestation notariée : elle établit bien que vous " +
      "êtes propriétaire. Mais certaines mentions présentes dans l'acte sont " +
      "nécessaires pour la rédaction du mandat.",
  },
  /**
   * ⚠ THE KEY IS `descriptifBien`, NOT "ficheBienImpots". I had written it from
   * memory: when file 6455 was replayed on the server, the line came out with
   * the bare box label and NO explanation. A dictionary whose keys match nothing
   * shows neither in the compiler nor in the tests, only on screen, and only if
   * someone looks.
   */
  descriptifBien: {
    titre: "Le numéro fiscal de votre logement",
    absent:
      "Vous le trouverez sur impots.gouv.fr, dans « Gérer mes biens immobiliers ». " +
      "Il indique la référence fiscale de votre bien, à mentionner obligatoirement " +
      "dans les baux à venir.",
  },
  taxeFonciere: {
    titre: "Votre dernier avis de taxe foncière",
    absent:
      "Il nous donne le montant de la taxe d'enlèvement des ordures ménagères, " +
      "la seule part récupérable sur votre locataire.",
  },
  decompteCharges: {
    titre: "Votre dernier décompte de charges de copropriété",
    absent: "Il nous permet de calculer la provision pour charges à demander au " + "locataire, au plus juste.",
  },
  assurancePno: {
    titre: "Votre attestation d'assurance propriétaire non occupant",
    absent: "Elle est obligatoire dès la mise en location, et nous devons pouvoir en " + "justifier.",
  },
  rib: {
    titre: "Vos coordonnées bancaires",
    absent: "C'est sur ce compte que nous vous reverserons les loyers encaissés.",
  },
  kbis: {
    titre: "L'extrait Kbis de votre société",
    absent: "Le bien étant détenu par une société, le mandat doit reprendre son " + "immatriculation et le nom de son gérant.",
  },
  statuts: {
    titre: "Les statuts de votre société",
    absent: "Ils indiquent qui peut engager la société : c'est cette personne qui " + "signera le mandat.",
  },
  bail: {
    titre: "Le bail en cours",
    absent: "Le logement étant déjà loué, nous en reprenons les conditions pour " + "assurer la continuité avec votre locataire.",
    /**
     * ⚠⚠ THE LEASE IS THERE, BUT NOT IN FULL. The agency's order of 09/09/2026:
     * "you must request the full lease". On file 6718, the submission only had
     * the first and the last page of the contract.
     *
     * ⚠ WE SAY WE RECEIVED IT, otherwise he will send the same document again:
     * same rule as for an expired diagnostic.
     */
    approchant:
      "Vous nous avez bien transmis votre bail, mais le document déposé ne contient " +
      "qu'une partie des pages du contrat. Il nous manque le corps du bail, celui qui " +
      "porte la durée, les conditions et les clauses particulières. Pourriez-vous nous " +
      "envoyer le contrat complet, toutes pages comprises ?",
  },
  etatDesLieux: {
    titre: "L'état des lieux d'entrée du locataire en place",
    absent: "Il nous servira de référence le jour où votre locataire quittera le " + "logement.",
  },
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE TWO CASES OF AN ALREADY LET PROPERTY (the agency, 09/09/2026).
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The texts live in `sitting-tenant-requirements.ts`, with the rule: the list
   * of documents by status is derived there from
   * `sitting-tenant-documents-by-employment-status.ts`, never copied. A document
   * added there shows up here on its own.
   */
  preuvePaiementLoyers: {
    titre: "La preuve du paiement de vos 6 derniers loyers",
    absent: paymentProofRequestText(),
  },
  dossierLocataire: {
    titre: "Le dossier de votre locataire en place",
    absent: tenantFileRequestText(),
  },
};

/** The identity document is per person: its key carries a number. */
function forLandlord(c: DocumentChecklistItem, context: MissingDocumentsRequestContext = {}) {
  const key = c.cle.split("#")[0] ?? c.cle;
  const entry = LANDLORD_TEXTS[key];
  const isApproaching = c.etat === "illisible";

  /**
   * ⚠ THE TENANT FILE IS REQUESTED FOR HIS STATUS, when known. GP1 stores it in
   * its tenants table; listing the eight statuses only makes sense when it is
   * missing.
   */
  if (key === "dossierLocataire" && context.statutLocataire) {
    return {
      titre: LANDLORD_TEXTS.dossierLocataire.titre,
      texte: tenantFileRequestText(context.statutLocataire),
    };
  }

  if (key === "pieceIdentite") {
    /**
     * ═══════════════════════════════════════════════════════════════════════
     * ⚠⚠ WHOSE IDENTITY DOCUMENT: THE EMAIL SAYS IT (the agency, 14/09/2026).
     * ═══════════════════════════════════════════════════════════════════════
     *
     * "An ID card is missing and you request it in your email, and you are
     * right, but you must specify that it is Madame's ID card. It is a rule you
     * must always apply: give details in the missing documents, add these
     * details to your email." On file 6587, Monsieur had provided his card and
     * the email said "Votre pièce d'identité": the landlord could not know that
     * his wife's was the one missing.
     *
     * The person comes from the box (`personne` structure), never from a
     * re-split label. "Madame" is written only when two sources say so (see
     * `civiliteDe`); otherwise the name alone tells who it is, and "née X"
     * removes the ambiguity of a married woman known under two names.
     */
    const p = c.personne;
    if (p) {
      const fullName = [p.civilite, p.nom].filter(Boolean).join(" ");
      // ⚠ The gender agreement follows the established title; without it, we do not invent one.
      const bornAs = !p.nomNaissance
        ? ""
        : p.civilite === "Madame"
          ? `, née ${p.nomNaissance}`
          : p.civilite === "Monsieur"
            ? `, né ${p.nomNaissance}`
            : ` (nom de naissance ${p.nomNaissance})`;
      const title = p.gerantDe
        ? `La pièce d'identité de ${fullName}${bornAs}, gérant de ${p.gerantDe}`
        : `La pièce d'identité de ${fullName}${bornAs}`;
      return {
        titre: title,
        texte: "Recto et verso, en cours de validité. Le mandat reprend l'état civil " + "exactement tel qu'il y figure.",
      };
    }
    return {
      titre: "Votre pièce d'identité",
      texte: "Recto et verso, en cours de validité. Le mandat reprend votre état civil " + "exactement tel qu'il y figure.",
    };
  }
  if (!entry) {
    /**
     * ⚠ NO TEXT WRITTEN FOR THIS DOCUMENT: we reuse the box label rather than
     * invent an explanation. A bare label is better than a wrong sentence, and
     * the gap shows, which is what will get it filled.
     */
    return { titre: c.libelle, texte: "" };
  }
  return {
    titre: entry.titre,
    texte: (isApproaching ? (entry.approchant ?? entry.absent) : entry.absent) ?? "",
  };
}

/**
 * THE MESSAGE TO HAND OVER TO THE MANAGER.
 *
 * @param completeness what the box table established
 * @param extraLines   what the other screens request (diagnostics have their
 *                     own, and they do not go through the boxes)
 * @param context      the figures and the kind of property, for the opening sentence
 */
export function buildMissingDocumentsRequest(
  completeness: Pick<OwnerFileCompleteness, "cases"> | null,
  extraLines: RequestedDocumentLine[] = [],
  context: MissingDocumentsRequestContext = {}
) {
  const boxes = completeness?.cases ?? [];

  /** ⚠ ONLY WHAT IS REQUIRED FOR THIS PARTICULAR FILE IS REQUESTED. */
  const requiredBoxes = boxes.filter((c: DocumentChecklistItem) => c.exige);

  const toLine: (c: DocumentChecklistItem) => RequestedDocumentLine = (c) => {
    const { titre: title, texte: text } = forLandlord(c, context);
    return { libelle: title, motif: text };
  };

  const toProvide = requiredBoxes.filter((c) => c.etat === "absent").map(toLine);

  const unreadable = requiredBoxes.filter((c) => c.etat === "illisible");
  const forManager: RequestedDocumentLine[] = unreadable
    .filter((c) => isOurReadingIssue(c.motif))
    .map((c) => ({ libelle: c.libelle, motif: c.motif }));

  /**
   * ⚠⚠ "UNUSABLE" AND "INSUFFICIENT" ARE NOT REQUESTED THE SAME WAY. A document
   * that COMES CLOSE to the expected one was read without trouble: telling him
   * "submit it again in better quality" would make him submit the same thing.
   */
  const isInsufficient = (reason: string) =>
    /s'en approche|acte complet|ne porte ni|pas exactement ce document|à demander au bailleur/i.test(reason);
  const remaining = unreadable.filter((c) => !isOurReadingIssue(c.motif));
  const toComplete = remaining.filter((c) => isInsufficient(c.motif)).map(toLine);
  const toResubmit = remaining.filter((c) => !isInsufficient(c.motif)).map(toLine);

  const requests = [...toProvide, ...toComplete, ...toResubmit, ...extraLines];
  const toConfirm = (context.confirmations ?? []).filter((l) => l.libelle.trim());
  const nothingToRequest = requests.length === 0 && toConfirm.length === 0;
  if (nothingToRequest) {
    const emptyRequest: MissingDocumentsRequest = {
      aFournir: toProvide,
      aCompleter: toComplete,
      aRedeposer: toResubmit,
      pourLaGestionnaire: forManager,
      aConfirmer: toConfirm,
      documentsReclames: 0,
      texte: "",
      rienAReclamer: nothingToRequest,
    };
    return emptyRequest;
  }

  /**
   * ⚠ THE TOTAL CANNOT BE SMALLER THAN WHAT WE LIST. Announcing "3 expected
   * documents" above a list of 4 is plain to see, and it happened as long as
   * diagnostics were left out of the total. The right count is made upstream, by
   * `countOwnerFileDocuments`; this is only the safeguard that keeps an absurd
   * sentence from reaching a client.
   */
  const expected = Math.max(context.attendues ?? requiredBoxes.length, requests.length);

  /**
   * ⚠ AGREEMENT APPLIES TO THE WHOLE GROUP, article included, and the "1" is
   * left out: "les 2 documents manquants", but "le document manquant". Writing
   * "les 1 document manquant" would sound like a mail merge, which is precisely
   * what this message tries not to be.
   */
  const n = requests.length;

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE THREE FIGURES MUST BE CONSISTENT WITH EACH OTHER.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ THE AGENCY'S FINDING, 05/09/2026, ON FILE 6312: "if you say every document
   * has been processed, you say everything is done, which is not the case:
   * something is still to be sent." The message announced that all the expected
   * documents had already been processed AND requested the risk statement, in
   * the same paragraph.
   *
   * ⚠ THE CAUSE: a box whose document is SUBMITTED counts as processed, even when
   * what was submitted does not fit. On this file, the landlord provided an
   * informative Géorisques report where the regulatory ERP is required: the box
   * is filled, the request stays whole.
   *
   * ⚠ WE DO NOT FIX THE BOX COUNT, WE MAKE THE MESSAGE CONSISTENT WITH ITSELF.
   * What we request, we do not have: "processed" therefore cannot exceed what is
   * left once the requests are removed. It is the rule "every total must be
   * provable", applied to a sentence rather than a table.
   */
  const announcedProcessed = context.traitees ?? requiredBoxes.filter((c) => c.etat === "complet" || c.etat === "annote").length;
  const processed = Math.max(0, Math.min(announcedProcessed, expected - n));

  const propertyKind = (context.natureBien ?? "").trim() || "bien";
  const signature = context.signature ?? null;
  const missingGroup = n > 1 ? `les ${n} documents manquants` : "le document manquant";
  /**
   * ⚠ THE SAME AGREEMENT, IN THE OTHER PHRASING. "Il nous manque encore 1
   * document" would sound like a mail merge just as much as "les 1 documents
   * manquants": the "1" is left out here too.
   */
  const remainingToSubmit = n > 1 ? `${n} documents` : "un document";
  /**
   * ⚠ THE COUNT SUMMARY, WITH AGREEMENT. "sur les 1 pièces attendues, 0 ont déjà
   * été traitées" is the sentence an unagreed variable always ends up producing:
   * it will not be sent.
   */
  const expectedGroup = expected > 1 ? `les ${expected} pièces attendues` : "la pièce attendue";
  const countSummary =
    processed === 0
      ? `sur ${expectedGroup}, aucune n'a encore été traitée`
      : processed === 1
        ? `sur ${expectedGroup}, une a déjà été traitée`
        : `sur ${expectedGroup}, ${processed} ont déjà été traitées`;

  /**
   * ⚠ A LIST IS RENDERED LINE BY LINE, with `<br>` and not `<ul>`: GP1's field is
   * a rich text editor that strips lists on paste, and the manager's plain-text
   * email thus keeps one line per box. Each line is escaped like the rest.
   */
  const blockOf = (l: RequestedDocumentLine) =>
    `<p><strong>${toHtml(l.libelle)}</strong>` +
    (l.motif ? `<br>${toHtml(l.motif)}` : "") +
    `</p>` +
    (l.lignes?.length ? `\n<p>${l.lignes.map(toHtml).join("<br>")}</p>` : "") +
    (l.apres ? `\n<p>${toHtml(l.apres)}</p>` : "");

  const blocks = requests.map(blockOf).join("\n");

  /**
   * ⚠⚠ "BONNE NOUVELLE," STANDS ALONE AT THE TOP, larger and bold, as the agency
   * asked on 05/09/2026: "change the layout, put bonne nouvelle at the top, on
   * its own, a bit larger and bold".
   *
   * ⚠ The style is INLINE, on a `<strong>`, not in a heading: GP1's field is a
   * rich text editor, and this is the form an editor most reliably keeps on
   * paste. An `<h2>` or a stylesheet would be stripped without anyone noticing.
   *
   * ⚠ And the following sentence starts in LOWERCASE: it continues the opening,
   * it does not start over.
   */
  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ "BONNE NOUVELLE" IS NOT SAID WHEN A LARGE PART OF THE FILE IS MISSING.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * ⚠ THE AGENCY'S FINDING, 08/09/2026, ON FILE 6718: "it is not always good news.
   * Here that many missing is a lot, you must adapt your email accordingly." The
   * message opened with "Bonne nouvelle, votre dossier est presque complet" while
   * requesting a large share of the expected documents: the landlord reads a
   * courtesy formula where he should read an effort to make.
   *
   * ⚠ THE THRESHOLD IS ONE THIRD, and it is justified: below it, the file is
   * indeed on track and the encouragement is deserved; above it, real work
   * remains, and saying so plainly achieves more than a formula that rings false.
   *
   * ⚠ WE DO NOT DRAMATISE EITHER. The tone stays courteous and the message ends
   * the same way: what changes is the opening and the "presque complet", which
   * becomes false above one third.
   */
  const missingShare = expected > 0 ? n / expected : 1;
  const almostComplete = missingShare <= 1 / 3;

  /**
   * ⚠ NOTHING TO SUBMIT, ONE CONFIRMATION TO GIVE. The file is complete, only the
   * equipment description remains to be confirmed: we say so as is, with no
   * "missing document" and no submit button, which would serve no purpose.
   */
  const confirmOnly = n === 0;

  const opening = confirmOnly
    ? `<p><strong style="font-size: 18px;">Bonne nouvelle,</strong></p>` +
      `\n<p>votre dossier est complet : ` +
      `${expected > 0 ? countSummary : "toutes les pièces attendues ont été traitées"}. ` +
      `Il ne nous reste qu'une confirmation à vous demander avant de rédiger votre mandat.</p>`
    : almostComplete
      ? `<p><strong style="font-size: 18px;">Bonne nouvelle,</strong></p>` +
        `\n<p>votre dossier est presque complet : ${countSummary}, ` +
        `et nous allons pouvoir rédiger votre ` +
        `mandat dès que vous nous aurez envoyé ${missingGroup}.</p>`
      : `<p><strong style="font-size: 18px;">Votre dossier avance,</strong></p>` +
        `\n<p>${countSummary}. ` +
        `Il nous manque encore ${remainingToSubmit} avant que nous puissions rédiger votre ` +
        `mandat : les voici, avec ce qu'il faut savoir pour chacun.</p>`;

  /**
   * ⚠⚠ THE CONFIRMATION COMES AFTER THE DOCUMENTS, UNDER ITS OWN SENTENCE. Slipped
   * among the documents, it would pass for one more document to submit, and the
   * count announced above would be off by one.
   */
  const confirmationBlocks = toConfirm.length
    ? (n > 0 ? `<p>Et une réponse, qui ne demande aucun document :</p>\n` : "") + toConfirm.map(blockOf).join("\n")
    : "";

  const closing = confirmOnly
    ? `<p>Une simple réponse à ce message suffit.<br>` +
      `Dès réception, nous pourrons vous envoyer le mandat pour signature, et lancer la ` +
      `mise en location de votre ${toHtml(propertyKind)}.</p>`
    : almostComplete
      ? `<p>On est dans la dernière ligne droite, ce dépôt ne prend que quelques minutes en ` +
        `cliquant sur le bouton ci-dessous.<br>` +
        `Dès réception, nous pourrons vous envoyer le mandat pour signature, et lancer la ` +
        `mise en location de votre ${toHtml(propertyKind)}.</p>`
      : `<p>Vous pouvez tout déposer d'un coup en cliquant sur le bouton ci-dessous.<br>` +
        `Dès réception, nous pourrons vous envoyer le mandat pour signature, et lancer la ` +
        `mise en location de votre ${toHtml(propertyKind)}.</p>`;

  const text = [
    opening,
    blocks,
    confirmationBlocks,
    closing,
    `<p>Je vous remercie d'avance pour votre retour rapide,<br>Cordialement</p>`,
    signature ? `<p>${toHtml(signature.nom)}<br>${toHtml(signature.fonction)}</p>` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const request: MissingDocumentsRequest = {
    aFournir: toProvide,
    aCompleter: toComplete,
    aRedeposer: toResubmit,
    pourLaGestionnaire: forManager,
    aConfirmer: toConfirm,
    documentsReclames: n,
    texte: text,
    rienAReclamer: nothingToRequest,
  };
  return request;
}
