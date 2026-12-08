import { describe, expect, it } from "vitest";
import { ownerChecklistKeys, type DocumentChecklistItem } from "../../src/owner-file/owner-file-completeness";
import {
  countOwnerFileDocuments,
  buildMissingDocumentsRequest,
  stripTemplateBraces,
} from "../../src/owner-file/missing-documents-request";

/**
 * ⚠⚠ THIS TEXT GOES TO THE LANDLORD. It goes into `step_2_comments`, which
 * GP1's M3 email sends verbatim. An error here is not a display error: it is a
 * wrong request sent to a client.
 *
 * ⚠ AND IT IS THE AGENCY'S TEXT, written by the agency on 05/09/2026. These tests lock it
 * sentence by sentence: a style "improvement" would fail the suite, which is
 * exactly what we want.
 */

const makeBox = (c: Partial<DocumentChecklistItem>) =>
  ({
    cle: "x",
    libelle: "Un document",
    famille: "Le bien",
    etat: "absent",
    motif: "",
    pieces: [],
    exige: true,
    ...c,
  }) satisfies DocumentChecklistItem;

const FILE_6455 = {
  cases: [
    makeBox({
      // ⚠ The checklist key is "descriptifBien", not "ficheBienImpots".
      cle: "descriptifBien",
      libelle: "Numéro fiscal du logement (avis des impôts)",
      etat: "absent",
      motif: "Aucune pièce du dossier ne porte ce document.",
    }),
    makeBox({
      cle: "titrePropriete",
      libelle: "Titre de propriété (acte ou attestation)",
      etat: "illisible",
      motif:
        "Seule une attestation notariée a été déposée : elle prouve la propriété, mais ne " +
        "porte ni la profession, ni le régime matrimonial. L'acte complet est à demander au bailleur.",
    }),
    makeBox({ cle: "rib", etat: "complet", motif: "Document présent et lu." }),
    makeBox({ cle: "kbis", etat: "complet", motif: "Document présent et lu." }),
  ],
};

describe("the message written by the agency", () => {
  it("⚠⚠ opens with the good news, with the file's three figures", () => {
    const m = buildMissingDocumentsRequest(FILE_6455, [], {
      attendues: 8,
      traitees: 6,
      natureBien: "maison",
    });
    expect(m.texte).toContain(
      "votre dossier est presque complet : sur les 8 pièces attendues, " +
        "6 ont déjà été traitées, et nous allons pouvoir rédiger votre mandat dès que vous " +
        "nous aurez envoyé les 2 documents manquants."
    );
  });

  /**
   * ⚠⚠ THE LAYOUT REQUESTED ON 05/09/2026: "put bonne nouvelle at the top, on its
   * own, a bit larger and bold". It is not decoration: these two words change
   * the tone of the whole request, and they are the first thing the landlord
   * sees.
   */
  it("⚠⚠ 'Bonne nouvelle,' stands ALONE at the top, bold and larger", () => {
    // ⚠ Two requests out of eight expected: the file is close to done, the case
    // where encouragement is deserved.
    const m = buildMissingDocumentsRequest(FILE_6455, [], { attendues: 8, traitees: 6 });
    expect(m.texte).toContain('<p><strong style="font-size: 18px;">Bonne nouvelle,</strong></p>');
    // ⚠ The next sentence continues the opening: it starts in lowercase and does
    // not repeat "Bonne nouvelle".
    expect(m.texte).toContain("<p>votre dossier est presque complet");
    expect(m.texte).not.toContain("Bonne nouvelle, votre dossier");
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ "IT IS NOT ALWAYS GOOD NEWS."
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The agency's finding, 08/09/2026, on file 6718: "it is not always good news 🙂
   * [...] that many missing is a lot, you must adapt your email accordingly."
   *
   * ⚠ The message opened with "Bonne nouvelle, votre dossier est presque
   * complet" while requesting a large part of the file. The landlord read a
   * courtesy formula where he should read an effort to make, and "presque
   * complet" was simply false.
   *
   * ⚠ THE THRESHOLD IS ONE THIRD, and the tone stays courteous on both sides:
   * what changes is the opening and the "final stretch" promise.
   */
  it("⚠⚠ beyond one third missing, we do NOT say 'bonne nouvelle'", () => {
    // Five requests out of eleven expected: close to half the file remains to be done.
    const m = buildMissingDocumentsRequest(
      FILE_6455,
      [
        { libelle: "Diagnostic amiante", motif: "Le bien est antérieur à 1997." },
        { libelle: "État des risques", motif: "La commune a un plan de prévention." },
        { libelle: "Constat de risque d'exposition au plomb", motif: "Le bien est antérieur à 1949." },
      ],
      { attendues: 11, traitees: 6 }
    );
    expect(m.texte).not.toContain("Bonne nouvelle");
    expect(m.texte).not.toContain("presque complet");
    expect(m.texte).not.toContain("dernière ligne droite");
    expect(m.texte).toContain('<p><strong style="font-size: 18px;">Votre dossier avance,</strong></p>');
    expect(m.texte).toContain("sur les 11 pièces attendues, 6 ont déjà été traitées");
    expect(m.texte).toContain("Il nous manque encore 5 documents");
    // ⚠ The tone changes, the request stays whole: the five lines are there.
    expect(m.texte).toContain("Diagnostic amiante");
    expect(m.texte).toContain("État des risques");
    expect(m.texte).toContain("Constat de risque d'exposition au plomb");
  });

  /**
   * ⚠ EXACTLY AT ONE THIRD, IT IS STILL GOOD NEWS. A threshold is tested on its
   * edge, otherwise we do not know which way it leans.
   */
  it("⚠ the one-third threshold: two missing out of six is still good news", () => {
    const m = buildMissingDocumentsRequest(FILE_6455, [], { attendues: 6, traitees: 4 });
    expect(m.texte).toContain("Bonne nouvelle");
    // Three out of six, however, tips over.
    const tooMany = buildMissingDocumentsRequest(
      FILE_6455,
      [{ libelle: "Diagnostic amiante", motif: "Le bien est antérieur à 1997." }],
      { attendues: 6, traitees: 3 }
    );
    expect(tooMany.texte).not.toContain("Bonne nouvelle");
  });

  /**
   * ⚠ AND AGREEMENT FOLLOWS IN BOTH TONES. "sur les 1 pièces attendues, 0 ont
   * déjà été traitées" is the sentence an unagreed variable always ends up
   * producing.
   */
  it("⚠ the count summary agrees, including with zero processed", () => {
    const m = buildMissingDocumentsRequest(FILE_6455, [], { attendues: 2, traitees: 0 });
    expect(m.texte).toContain("sur les 2 pièces attendues, aucune n'a encore été traitée");
    const single = buildMissingDocumentsRequest({ cases: [FILE_6455.cases[0]] }, [], {
      attendues: 1,
      traitees: 1,
    });
    expect(single.texte).toContain("sur la pièce attendue");
    expect(single.texte).not.toContain("les 1 pièces");
  });

  it("⚠ a single missing document is phrased in the singular", () => {
    const m = buildMissingDocumentsRequest({ cases: [FILE_6455.cases[0]] }, [], { attendues: 8, traitees: 7 });
    expect(m.texte).toContain("le document manquant.");
    // ⚠ Never "les 1 document": the article agrees, and the "1" is left out.
    expect(m.texte).not.toContain("les 1 ");
  });

  /**
   * ═══════════════════════════════════════════════════════════════════════════
   * ⚠⚠ THE CASE OF FILE 6312, AND IT WAS PLAIN TO SEE.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The message announced that every expected document had already been
   * processed AND requested the risk statement, in the same paragraph. The
   * agency: "if you say every document has been processed, you say everything is
   * done, which is not the case: something is still to be sent."
   *
   * ⚠ THE CAUSE: the landlord had submitted an informative Géorisques report
   * where the regulatory ERP is required. The box was filled, the request stayed
   * whole, and the box count said "processed".
   */
  it("⚠⚠ 'processed' cannot equal 'expected' while documents remain to provide", () => {
    const m = buildMissingDocumentsRequest({ cases: [FILE_6455.cases[0]] }, [], {
      // What the page announced on file 6312: everything filled.
      attendues: 5,
      traitees: 5,
    });
    expect(m.texte).toContain("sur les 5 pièces attendues, 4 ont déjà été traitées");
    expect(m.texte).not.toContain("5 ont déjà été traitées");
  });

  it("⚠ and the announced count is kept when it holds", () => {
    const m = buildMissingDocumentsRequest(FILE_6455, [], { attendues: 9, traitees: 4 });
    // Two requests out of nine expected: 4 processed is plausible, left untouched.
    expect(m.texte).toContain("sur les 9 pièces attendues, 4 ont déjà été traitées");
  });

  it("⚠⚠ each document carries ITS title and ITS explanation, written for the landlord", () => {
    const m = buildMissingDocumentsRequest(FILE_6455);
    expect(m.texte).toContain("Le numéro fiscal de votre logement");
    expect(m.texte).toContain("Gérer mes biens immobiliers");
    expect(m.texte).toContain("Votre acte de propriété complet");
    expect(m.texte).toContain("Vous nous avez adressé une attestation notariée : elle établit bien que vous êtes propriétaire.");
  });

  it("⚠⚠ the box reason, written for the MANAGER, is never sent as is", () => {
    // "L'acte complet est à demander au bailleur" speaks of him in the third
    // person, in an email addressed to him.
    const m = buildMissingDocumentsRequest(FILE_6455);
    expect(m.texte).not.toContain("à demander au bailleur");
    expect(m.texte).not.toContain("régime matrimonial");
  });

  it("closes with the final stretch, the kind of property and the signature", () => {
    const m = buildMissingDocumentsRequest(FILE_6455, [], {
      // ⚠ "the final stretch" is only said when it is true: two missing out of
      // eight.
      attendues: 8,
      traitees: 6,
      natureBien: "maison",
      signature: { nom: "Gwendoline", fonction: "Gestionnaire locative" },
    });
    expect(m.texte).toContain("On est dans la dernière ligne droite");
    expect(m.texte).toContain("mise en location de votre maison.");
    expect(m.texte).toContain("Je vous remercie d'avance pour votre retour rapide");
    expect(m.texte).toContain("Gwendoline");
    expect(m.texte).toContain("Gestionnaire locative");
  });

  it("⚠ without a known kind of property, we write 'votre bien' and invent nothing", () => {
    const m = buildMissingDocumentsRequest(FILE_6455);
    expect(m.texte).toContain("mise en location de votre bien.");
  });

  it("⚠ NEVER requests a document not required for this file", () => {
    const m = buildMissingDocumentsRequest({
      cases: [makeBox({ cle: "kbis", etat: "absent", exige: false })],
    });
    expect(m.rienAReclamer).toBe(true);
    expect(m.texte).toBe("");
  });

  /**
   * ⚠⚠ THE DISTINCTION THAT MATTERS MOST. A document that WE could not read is
   * not requested again: asking him for a document he already sent discredits
   * every other request in the list.
   */
  it("⚠⚠ a document that OUR reading did not return is not sent to the landlord", () => {
    const m = buildMissingDocumentsRequest({
      cases: [
        makeBox({
          cle: "statuts",
          libelle: "Statuts de la société",
          etat: "illisible",
          motif:
            "Le dossier porte bien ce document : il a été lu et payé, mais avant que cette " +
            "pièce ait son propre type. Une relecture suffit à le reclasser, ne le redemandez " +
            "pas au bailleur.",
        }),
      ],
    });
    expect(m.pourLaGestionnaire).toHaveLength(1);
    expect(m.rienAReclamer).toBe(true);
    expect(m.texte).toBe("");
  });

  it("the missing diagnostics, which come from another screen, are included too", () => {
    const m = buildMissingDocumentsRequest(
      { cases: [] },
      [{ libelle: "Diagnostic amiante", motif: "Le bien est antérieur à 1997." }],
      { attendues: 8, traitees: 7 }
    );
    expect(m.texte).toContain("Diagnostic amiante");
    expect(m.texte).toContain("le document manquant.");
    // ⚠ Never "les 1 document": the article agrees, and the "1" is left out.
    expect(m.texte).not.toContain("les 1 ");
  });

  it("a complete file produces no message", () => {
    const m = buildMissingDocumentsRequest({
      cases: [makeBox({ etat: "complet", motif: "Document présent et lu." })],
    });
    expect(m.rienAReclamer).toBe(true);
  });

  /**
   * ⚠⚠ GP1 INTERPRETS OUR TEXT AS A TEMPLATE before sending it. A double brace
   * would be replaced with nothing, silently, in an email already sent.
   */
  it("⚠⚠ no double brace survives", () => {
    const m = buildMissingDocumentsRequest({ cases: [] }, [
      { libelle: "Pièce {{ suspecte }}", motif: "Motif avec {{ variable }} dedans." },
    ]);
    expect(m.texte).not.toContain("{{");
    expect(m.texte).not.toContain("}}");
    expect(stripTemplateBraces("a {{ b }} c")).toBe("a ( b ) c");
  });

  it("⚠ a label's HTML does not break the email", () => {
    const m = buildMissingDocumentsRequest({ cases: [] }, [{ libelle: "Acte <b>", motif: "a < b & c" }]);
    expect(m.texte).toContain("&lt;b&gt;");
    expect(m.texte).toContain("&amp;");
  });

  it("without any completeness, there is nothing to say", () => {
    expect(buildMissingDocumentsRequest(null).rienAReclamer).toBe(true);
  });
});

/**
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ EVERY CHECKLIST DOCUMENT HAS ITS TEXT, UNDER ITS REAL KEY.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * This test exists because I wrote a key FROM MEMORY: "ficheBienImpots" instead
 * of "descriptifBien". Nothing caught it: neither the compiler (it is a
 * dictionary index) nor the tests of the time. The defect only showed when
 * file 6455 was replayed on the server, where the line came out with the bare
 * box label and NO explanation, in an email meant for a client.
 *
 * ⚠ It runs on the REAL checklist, not on a copy: the day a box is added, it
 * demands its text instead of letting a gap through.
 */
/**
 * ═════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE DOCUMENT COUNT: TWO SCREENS, ONE SINGLE SUM.
 * ═════════════════════════════════════════════════════════════════════════
 *
 * The agency's finding, 08/09/2026: "it is not always the same number of documents,
 * here we saw there were more."
 *
 * ⚠ THE EMAIL ANNOUNCED THE COUNT OF THE BOXES ONLY and requested, in the same
 * list, diagnostics that fit in no box. The total was therefore always too
 * small, and so was "processed".
 */
describe("the document count adds up both screens", () => {
  it("⚠⚠ the required diagnostics are included in the announced total", () => {
    // A file with 9 required boxes of which 7 green, 3 required diagnostics none
    // of which is in the file. The landlord does expect 12 documents, not 9.
    expect(countOwnerFileDocuments({ exigees: 9, vertes: 7 }, { exiges: 3, manquants: 3 })).toEqual({
      attendues: 12,
      traitees: 7,
    });
  });

  it("⚠ a diagnostic ALREADY in the file is credited to the landlord", () => {
    expect(countOwnerFileDocuments({ exigees: 8, vertes: 6 }, { exiges: 4, manquants: 1 })).toEqual({
      attendues: 12,
      traitees: 9,
    });
  });

  /**
   * ⚠⚠ AN EXPIRED DIAGNOSTIC DOES NOT COUNT AS PROCESSED. It is in the file, yet
   * must be redone: `manquants` carries the absent AND the expired ones, and the
   * acquired count is derived from it, never from "present", which would count
   * the expired one as work done.
   */
  it("⚠⚠ an expired one is not credited, it is among the missing", () => {
    // 4 required diagnostics, 4 in the file, but the DPE is expired: it is in
    // `manquants`, so only 3 acquired.
    expect(countOwnerFileDocuments({ exigees: 5, vertes: 5 }, { exiges: 4, manquants: 1 })).toEqual({
      attendues: 9,
      traitees: 8,
    });
  });

  /**
   * ⚠⚠ NOR DOES AN INCOMPLETE REPORT (the agency, 14/09/2026: "create an alert for an
   * incomplete diagnostic"). File 6587's DPE, cut down to part of its
   * pages, is in the file, yet the full report is needed: it goes into
   * `manquants` like an expired one, and the credit is derived from the missing.
   */
  it("⚠⚠ an incomplete report is not credited, it is among the missing", () => {
    // 4 required diagnostics, 4 in the file, but the DPE is cut short: it is in
    // `manquants`, so only 3 acquired.
    expect(countOwnerFileDocuments({ exigees: 5, vertes: 5 }, { exiges: 4, manquants: 1 })).toEqual({
      attendues: 9,
      traitees: 8,
    });
    // Two reports to request (one expired, one incomplete): two fewer credited.
    expect(countOwnerFileDocuments({ exigees: 5, vertes: 5 }, { exiges: 4, manquants: 2 })).toEqual({
      attendues: 9,
      traitees: 7,
    });
  });

  it("without any diagnostics, the count stays that of the boxes", () => {
    expect(countOwnerFileDocuments({ exigees: 8, vertes: 6 }, null)).toEqual({
      attendues: 8,
      traitees: 6,
    });
  });

  it("⚠ no count exceeds its total, whatever it is given", () => {
    // An upstream inconsistency must never produce "12 processed out of 8".
    expect(countOwnerFileDocuments({ exigees: 8, vertes: 12 }, { exiges: 2, manquants: 5 })).toEqual({
      attendues: 10,
      traitees: 8,
    });
  });
});

/**
 * ⚠⚠ AND THE ANNOUNCED TOTAL CAN NEVER BE SMALLER THAN THE LIST. It is the
 * generator's safeguard: even if the caller is wrong, no sentence such as "sur
 * les 3 pièces attendues" goes out above a list of four documents.
 */
describe("the announced total always covers what is listed", () => {
  it("⚠⚠ never fewer expected documents than requested documents", () => {
    const m = buildMissingDocumentsRequest(
      FILE_6455,
      [
        { libelle: "Diagnostic amiante", motif: "Le bien est antérieur à 1997." },
        { libelle: "État des risques", motif: "La commune a un plan de prévention." },
      ],
      { attendues: 3, traitees: 3 }
    );
    expect(m.texte).toContain("sur les 4 pièces attendues");
    expect(m.texte).not.toContain("sur les 3 pièces attendues");
  });
});

describe("the explanations dictionary follows the checklist", () => {
  it("⚠⚠ every requirable box has its title and explanation for the landlord", () => {
    const missing: string[] = [];
    for (const key of ownerChecklistKeys()) {
      const c = makeBox({ cle: key, libelle: `Libellé de ${key}`, etat: "absent" });
      const m = buildMissingDocumentsRequest({ cases: [c] });
      const line = m.aFournir[0];
      // Without a dedicated text, the generator falls back on the box label and
      // leaves the explanation empty: that is the gap we refuse.
      if (!line || line.libelle === c.libelle || line.motif === "") missing.push(key);
    }
    expect(missing).toEqual([]);
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ THE EQUIPMENT CONFIRMATION, IN THE FINAL REQUEST (the agency, 11/09/2026).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * "In your final request you should also ask for confirmation of the dwelling's
 * private equipment, the manager will decide on the final message."
 */
describe("the equipment confirmation in the message", () => {
  const CONFIRMATION = {
    libelle: "La confirmation des équipements de votre logement",
    motif: "D'après les pièces de votre dossier, votre logement comporte : Chaudière gaz.",
  };

  it("⚠⚠ comes AFTER the documents, under its own sentence, and does not count among them", () => {
    const m = buildMissingDocumentsRequest(FILE_6455, [], {
      attendues: 8,
      traitees: 6,
      confirmations: [CONFIRMATION],
    });
    // The document count stays that of the documents: 2, not 3.
    expect(m.documentsReclames).toBe(2);
    expect(m.texte).toContain("les 2 documents manquants");
    expect(m.texte).not.toContain("3 documents");
    // The confirmation is there, after the documents, announced as an answer.
    expect(m.texte).toContain("Et une réponse, qui ne demande aucun document :");
    expect(m.texte).toContain("La confirmation des équipements de votre logement");
    const documentPos = m.texte.indexOf("Votre acte de propriété complet");
    const confirmationPos = m.texte.indexOf("La confirmation des équipements");
    expect(documentPos).toBeGreaterThan(-1);
    expect(confirmationPos).toBeGreaterThan(documentPos);
    // And before the closing.
    expect(confirmationPos).toBeLessThan(m.texte.indexOf("Dès réception"));
    expect(m.aConfirmer).toEqual([CONFIRMATION]);
  });

  it("⚠ a complete file with a single confirmation: the message exists, with no missing document", () => {
    const complete = {
      cases: [makeBox({ cle: "rib", etat: "complet" }), makeBox({ cle: "kbis", etat: "complet" })],
    };
    const m = buildMissingDocumentsRequest(complete, [], {
      attendues: 2,
      traitees: 2,
      natureBien: "villa",
      confirmations: [CONFIRMATION],
    });
    expect(m.rienAReclamer).toBe(false);
    expect(m.documentsReclames).toBe(0);
    expect(m.texte).toContain("votre dossier est complet : sur les 2 pièces attendues, 2 ont déjà été traitées.");
    expect(m.texte).toContain("Il ne nous reste qu'une confirmation à vous demander");
    expect(m.texte).not.toContain("document manquant");
    expect(m.texte).not.toContain("Et une réponse, qui ne demande aucun document");
    expect(m.texte).toContain("Une simple réponse à ce message suffit.");
    expect(m.texte).toContain("mise en location de votre villa");
  });

  it("⚠ with no confirmation and no document, nothing is sent: the file is complete", () => {
    const complete = { cases: [makeBox({ cle: "rib", etat: "complet" })] };
    const m = buildMissingDocumentsRequest(complete, [], { confirmations: [] });
    expect(m.rienAReclamer).toBe(true);
    expect(m.texte).toBe("");
    expect(m.aConfirmer).toEqual([]);
  });

  it("⚠ a confirmation without a label is ignored: no empty block is produced", () => {
    const m = buildMissingDocumentsRequest(FILE_6455, [], {
      confirmations: [{ libelle: "   ", motif: "rien" }],
    });
    expect(m.aConfirmer).toEqual([]);
    expect(m.texte).not.toContain("Et une réponse");
  });

  /**
   * ⚠ The agency, 11/09/2026: "put the equipment items one below the other, as a
   * list, as checkboxes". One line per box, with `<br>`: GP1's editor keeps line
   * breaks, it strips lists.
   */
  it("⚠⚠ a list renders one line per box, then the following sentence", () => {
    const m = buildMissingDocumentsRequest(FILE_6455, [], {
      confirmations: [
        {
          libelle: "La confirmation des équipements de votre logement",
          motif: "Merci de cocher ceux qu'il comporte :",
          lignes: ["☐ Climatisation", "☑ Chaudière gaz (d'après le DPE)", "☐ VMC"],
          apres: "Le mandat décrit le bien tel que vous nous le confirmez.",
        },
      ],
    });
    expect(m.texte).toContain("<p>☐ Climatisation<br>☑ Chaudière gaz (d'après le DPE)<br>☐ VMC</p>");
    const listPos = m.texte.indexOf("☐ Climatisation");
    const afterPos = m.texte.indexOf("Le mandat décrit le bien");
    expect(listPos).toBeGreaterThan(m.texte.indexOf("Merci de cocher"));
    expect(afterPos).toBeGreaterThan(listPos);
    // And never a double brace or a tag coming from a line.
    expect(m.texte).not.toContain("<ul>");
  });

  /**
   * ⚠⚠ AND A DOCUMENT REQUEST CAN CARRY ITS LIST TOO (the agency, 14/09/2026): an
   * incomplete report is requested with, below the reason, the pages received
   * and what is missing, as the diagnostics screen renders them
   * (`lignesBailleur`). The lines come BELOW the reason, in the document's block,
   * and count as a single document.
   */
  it("⚠⚠ the list lines of a requested document come below its reason", () => {
    const m = buildMissingDocumentsRequest(
      { cases: [] },
      [
        {
          libelle: "DPE",
          motif:
            "Vous nous avez bien transmis votre DPE, mais le document déposé n'en contient qu'une partie : " +
            "4 pages sur les 9 que compte le rapport. Il nous faut le rapport complet, tel que votre " +
            "diagnostiqueur vous l'a remis, toutes pages comprises.",
          lignes: ["Pages reçues : 1 à 4 sur 9", "Il manque au moins 5 pages après la page 4 sur 9"],
        },
      ],
      { attendues: 10, traitees: 9 }
    );
    expect(m.documentsReclames).toBe(1);
    expect(m.texte).toContain(
      "<p><strong>DPE</strong><br>Vous nous avez bien transmis votre DPE, mais le document déposé n'en contient qu'une partie"
    );
    expect(m.texte).toContain("<p>Pages reçues : 1 à 4 sur 9<br>Il manque au moins 5 pages après la page 4 sur 9</p>");
    const reasonPos = m.texte.indexOf("Vous nous avez bien transmis votre DPE");
    const linesPos = m.texte.indexOf("Pages reçues : 1 à 4 sur 9");
    expect(linesPos).toBeGreaterThan(reasonPos);
    expect(linesPos).toBeLessThan(m.texte.indexOf("Dès réception"));
  });
});

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ⚠⚠ WHOSE IDENTITY DOCUMENT (the agency, 14/09/2026, file 6587).
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * "An ID card is missing and you request it in your email, and you are right,
 * but you must specify that it is Madame's ID card. It is a rule you must always
 * apply: give details in the missing documents." Monsieur BRUNET had provided
 * his card; the email said "Votre pièce d'identité", and the landlord could not
 * know which one was missing.
 */
describe("⚠⚠ the requested identity document names the person", () => {
  const cardOf = (person: DocumentChecklistItem["personne"]) =>
    makeBox({
      cle: "pieceIdentite#1",
      libelle: "Pièce d'identité de Antoinette Louise LAMBERT",
      famille: "Le propriétaire",
      etat: "absent",
      motif: "Manque pièce d'identité : aucune au nom de cette personne.",
      personne: person,
    });

  it("⚠⚠ FILE 6587: 'Madame Antoinette Louise BRUNET, née LAMBERT'", () => {
    const m = buildMissingDocumentsRequest({
      cases: [
        cardOf({
          civilite: "Madame",
          prenom: "Antoinette Louise",
          nom: "Antoinette Louise BRUNET",
          nomNaissance: "LAMBERT",
          gerantDe: null,
        }),
      ],
    });
    expect(m.aFournir).toHaveLength(1);
    expect(m.aFournir[0].libelle).toBe("La pièce d'identité de Madame Antoinette Louise BRUNET, née LAMBERT");
    expect(m.aFournir[0].motif).toContain("Recto et verso");
    expect(m.texte).toContain("La pièce d'identité de Madame Antoinette Louise BRUNET, née LAMBERT");
    expect(m.texte).not.toContain("Votre pièce d'identité");
  });

  it("without an established title, the name alone and 'nom de naissance': nothing is invented", () => {
    const m = buildMissingDocumentsRequest({
      cases: [
        cardOf({
          civilite: null,
          prenom: "Nadine",
          nom: "Nadine BOISSONNADE",
          nomNaissance: "BONNET",
          gerantDe: null,
        }),
      ],
    });
    expect(m.aFournir[0].libelle).toBe("La pièce d'identité de Nadine BOISSONNADE (nom de naissance BONNET)");
  });

  it("for a man known under a single name: 'Monsieur Hugo BRUNET', with no birth mention", () => {
    const m = buildMissingDocumentsRequest({
      cases: [cardOf({ civilite: "Monsieur", prenom: "Hugo", nom: "Hugo BRUNET", nomNaissance: null, gerantDe: null })],
    });
    expect(m.aFournir[0].libelle).toBe("La pièce d'identité de Monsieur Hugo BRUNET");
  });

  it("for a company: the manager's card, and of which company", () => {
    const m = buildMissingDocumentsRequest({
      cases: [cardOf({ civilite: null, prenom: null, nom: "Delphine DE LA", nomNaissance: null, gerantDe: "SCI HDV" })],
    });
    expect(m.aFournir[0].libelle).toBe("La pièce d'identité de Delphine DE LA, gérant de SCI HDV");
  });

  it("⚠ a box without a person (file with no known principal) keeps the old sentence", () => {
    const m = buildMissingDocumentsRequest({ cases: [cardOf(undefined)] });
    expect(m.aFournir[0].libelle).toBe("Votre pièce d'identité");
  });
});
