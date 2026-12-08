import { describe, expect, it } from "vitest";
import { MANDATE_REQUIREMENTS } from "../../src/mandate/mandate-requirements";
import {
  ANSWER_SUBFIELDS_BY_REQUIREMENT,
  composeSubfieldAnswer,
  splitSubfieldAnswer,
  managerInputRequests,
  unansweredInputRequests,
  canSendGivenInputRequests,
  missingRequiredSubfields,
  type InputRequestHint,
  type ManagerInput,
} from "../../src/mandate/manager-input-requests";

const requirement = (key: string) => MANDATE_REQUIREMENTS.find((candidate) => candidate.cle === key)!;

function requestInput(key: string, hints: InputRequestHint[] = [], readWithoutResult = false) {
  return { besoin: requirement(key), indices: hints, pieceLueSansResultat: readWithoutResult };
}

describe("why we ask", () => {
  it("says « aucune pièce ne le porte » when nothing was found", () => {
    const requests = managerInputRequests({ besoins: [requestInput("teom")] });
    expect(requests[0].motif).toBe("absente");
  });

  it("tells « lu sans résultat » apart from « aucune pièce »", () => {
    // ⚠ Mixing them up would ask again for a document already present: the
    // manager would look for the property tax notice he already uploaded.
    const requests = managerInputRequests({ besoins: [requestInput("teom", [], true)] });
    expect(requests[0].motif).toBe("illisible");
  });

  it("says « à relever à la main » when nothing can produce the field", () => {
    // ⚠ NO REQUIREMENT OF THE TABLE IS IN THIS CASE ANY MORE since 2026-08-15:
    // the shares, which I had put there, can in fact be read. The reason is
    // still needed - an extractor may be missing tomorrow - so it is checked on
    // a requirement built for the occasion rather than assumed gone.
    const outOfReach = { ...requirement("tantiemes"), moteurSaitLire: false };
    const requests = managerInputRequests({
      besoins: [{ besoin: outOfReach, indices: [], pieceLueSansResultat: false }],
    });
    expect(requests[0].motif).toBe("horsPortee");
    expect(requests[0].explication).toContain("rien ne sait en tirer");
  });

  it("calls a choice a choice when two documents contradict each other", () => {
    const requests = managerInputRequests({
      besoins: [
        requestInput("domicileMandant", [
          { valeur: "5 rue des Lilas", provenance: "titre de propriété" },
          { valeur: "7 rue des Lilas", provenance: "attestation PNO" },
        ]),
      ],
    });
    expect(requests[0].motif).toBe("contradictoire");
    expect(requests[0].explication).toContain("c’est un choix");
  });

  it("asks for confirmation when a single source carries the value", () => {
    const requests = managerInputRequests({
      besoins: [requestInput("professionMandant", [{ valeur: "retraitée", provenance: "acte" }])],
    });
    expect(requests[0].motif).toBe("douteuse");
  });
});

describe("what is shown with the question", () => {
  it("shows every value seen, never just one", () => {
    // The agency's instruction on the address: show both and have one ticked.
    const requests = managerInputRequests({
      besoins: [
        requestInput("adresseBien", [
          { valeur: "5 rue des Lilas", provenance: "acte" },
          { valeur: "7 rue des Lilas", provenance: "DPE" },
        ]),
      ],
    });
    expect(requests[0].indices).toHaveLength(2);
  });

  it("does NOT prefill when the documents contradict each other", () => {
    // ⚠ Offering one of the two would amount to deciding on the sly, while
    // giving the manager the impression of having merely confirmed.
    const requests = managerInputRequests({
      besoins: [
        requestInput("adresseBien", [
          { valeur: "5 rue des Lilas", provenance: "acte" },
          { valeur: "7 rue des Lilas", provenance: "DPE" },
        ]),
      ],
    });
    expect(requests[0].proposition).toBeUndefined();
  });

  it("prefills when a single reading exists", () => {
    const requests = managerInputRequests({
      besoins: [requestInput("professionMandant", [{ valeur: "retraitée", provenance: "acte" }])],
    });
    expect(requests[0].proposition).toBe("retraitée");
  });

  it("reuses the course of action written in the requirements table", () => {
    // (surfaceCarrez left the table on 2026-08-16: the safeguard is checked
    // on the shares, whose course of action is just as distinctive.)
    const requests = managerInputRequests({ besoins: [requestInput("tantiemes")] });
    expect(requests[0].explication).toContain("On ne déduit JAMAIS des tantièmes");
  });
});

describe("order and sending", () => {
  it("puts the blocking ones first", () => {
    // A manager who gives up halfway through the list must have answered what
    // prevents sending.
    const requests = managerInputRequests({
      besoins: [requestInput("tantiemes"), requestInput("identiteMandant"), requestInput("teom")],
    });
    expect(requests[0].cle).toBe("identiteMandant");
    expect(requests[0].bloquant).toBe(true);
  });

  it("prevents sending while a blocking one is unanswered", () => {
    const requests = managerInputRequests({ besoins: [requestInput("identiteMandant"), requestInput("teom")] });
    const verdict = canSendGivenInputRequests(requests, {});
    expect(verdict.possible).toBe(false);
    expect(verdict.manquants.map((request) => request.cle)).toEqual(["identiteMandant"]);
  });

  it("allows sending once the blocking ones are filled in", () => {
    const requests = managerInputRequests({ besoins: [requestInput("identiteMandant"), requestInput("teom")] });
    const inputs: Record<string, ManagerInput> = {
      identiteMandant: {
        cle: "identiteMandant",
        // ⚠ THE FIVE ITEMS, not just « VIAL »: see the next test.
        valeur: "HADDOUCHE | Samira Karima | 1985-06-15 | Villefictive | française",
        quand: "2026-08-14",
      },
    };
    expect(canSendGivenInputRequests(requests, inputs).possible).toBe(true);
    // The non-blocking one stays visible as « à compléter ».
    expect(unansweredInputRequests(requests, inputs).map((request) => request.cle)).toEqual(["teom"]);
  });

  it("does not take an empty answer for an answer", () => {
    const requests = managerInputRequests({ besoins: [requestInput("identiteMandant")] });
    const inputs: Record<string, ManagerInput> = {
      identiteMandant: { cle: "identiteMandant", valeur: "   ", quand: "2026-08-14" },
    };
    expect(canSendGivenInputRequests(requests, inputs).possible).toBe(false);
  });
});

describe("the question shape travels with the request", () => {
  it("asks the identity and the company item by item", () => {
    const requests = managerInputRequests({ besoins: [requestInput("identiteMandant"), requestInput("societeMandante")] });
    const identity = requests.find((request) => request.cle === "identiteMandant")!;
    expect(identity.forme).toBe("sousChamps");
    // The five items the required-field count expects, not one fewer.
    expect(identity.sousChamps!.filter((subfield) => subfield.obligatoire)).toHaveLength(5);

    const company = requests.find((request) => request.cle === "societeMandante")!;
    expect(company.forme).toBe("sousChamps");
    // Company name, legal form, SIREN: a mandate in the name of an SCI cannot
    // make do with the name.
    expect(company.sousChamps!.filter((subfield) => subfield.obligatoire).map((subfield) => subfield.cle)).toEqual([
      "denomination",
      "formeJuridique",
      "siren",
    ]);
  });

  it("picks the lease type from a closed list of four values", () => {
    // ⚠ « Étudiant » and « Mobilité » could not be expressed as free text.
    const requests = managerInputRequests({ besoins: [requestInput("meubleEtTypeBail")] });
    expect(requests[0].forme).toBe("liste");
    expect(requests[0].options!.map((option) => option.valeur)).toEqual(["nu", "meuble", "etudiant", "mobilite"]);
  });

  it("asks closed questions as yes/no", () => {
    for (const key of ["bienActuellementLoue", "permisLouer", "encadrementLoyer", "dispositifFiscal", "proceduresEnCours"]) {
      const requests = managerInputRequests({ besoins: [requestInput(key)] });
      expect(requests[0].forme, key).toBe("ouiNon");
      expect(requests[0].options!.map((option) => option.valeur)).toEqual(["Oui", "Non"]);
    }
  });

  it("keeps the free field for everything else", () => {
    const requests = managerInputRequests({ besoins: [requestInput("teom"), requestInput("coordonneesBancaires")] });
    for (const request of requests) expect(request.forme, request.cle).toBe("texte");
  });
});

describe("a multi-item answer", () => {
  const subfields = ANSWER_SUBFIELDS_BY_REQUIREMENT.identiteMandant;

  it("is composed into a readable string and read back identically", () => {
    const answer = composeSubfieldAnswer(subfields, {
      nom: "HADDOUCHE",
      prenoms: "Samira Karima",
      dateNaissance: "1985-06-15",
      lieuNaissance: "Villefictive",
      nationalite: "française",
    });
    expect(answer).toBe("HADDOUCHE | Samira Karima | 1985-06-15 | Villefictive | française");
    const readBack = splitSubfieldAnswer(subfields, answer);
    expect(readBack.nom).toBe("HADDOUCHE");
    expect(readBack.dateNaissance).toBe("1985-06-15");
    expect(readBack.nationalite).toBe("française");
    // The optional item left empty does not make up a value.
    expect(readBack.nomNaissance).toBe("");
  });

  it("keeps positions when a middle item is empty", () => {
    // ⚠ Otherwise the birth city would become the nationality.
    const answer = composeSubfieldAnswer(subfields, {
      nom: "HADDOUCHE",
      prenoms: "",
      dateNaissance: "1985-06-15",
      lieuNaissance: "Villefictive",
      nationalite: "française",
    });
    const readBack = splitSubfieldAnswer(subfields, answer);
    expect(readBack.prenoms).toBe("");
    expect(readBack.lieuNaissance).toBe("Villefictive");
    expect(readBack.nationalite).toBe("française");
  });

  it("a vertical bar typed into a value does not break the rereading", () => {
    const answer = composeSubfieldAnswer(subfields, {
      nom: "HADDOUCHE | épouse LECLERC",
      prenoms: "Samira",
      dateNaissance: "1985-06-15",
      lieuNaissance: "Villefictive",
      nationalite: "française",
    });
    const readBack = splitSubfieldAnswer(subfields, answer);
    expect(readBack.nom).toBe("HADDOUCHE / épouse LECLERC");
    expect(readBack.nationalite).toBe("française");
  });

  it("« LECLERC » alone NO LONGER closes the blocking requirement", () => {
    // ⚠⚠ THE DEFECT FOUND: a single word turned the identity green, and the
    // mandate left without birth date, birth city or nationality.
    const requests = managerInputRequests({ besoins: [requestInput("identiteMandant")] });
    const inputs: Record<string, ManagerInput> = {
      identiteMandant: { cle: "identiteMandant", valeur: "LECLERC", quand: "2026-08-17" },
    };
    const verdict = canSendGivenInputRequests(requests, inputs);
    expect(verdict.possible).toBe(false);
    expect(verdict.manquants.map((request) => request.cle)).toEqual(["identiteMandant"]);
    expect(
      missingRequiredSubfields(ANSWER_SUBFIELDS_BY_REQUIREMENT.identiteMandant, "LECLERC").map((subfield) => subfield.cle)
    ).toEqual(["prenoms", "dateNaissance", "lieuNaissance", "nationalite"]);
  });

  it("OPTIONAL items do not hold back sending", () => {
    // A missing birth name or capital does not stop a mandate from leaving:
    // only the required-field count blocks.
    const requests = managerInputRequests({ besoins: [requestInput("societeMandante")] });
    const inputs: Record<string, ManagerInput> = {
      societeMandante: {
        cle: "societeMandante",
        valeur: "MIRABEL | SCI | 876543216",
        quand: "2026-08-17",
      },
    };
    expect(canSendGivenInputRequests(requests, inputs).possible).toBe(true);
  });
});
