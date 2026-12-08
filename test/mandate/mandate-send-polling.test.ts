import { describe, expect, it } from "vitest";
import {
  MANDATE_SEND_POLL_DELAYS_MS,
  isNewMandateSend,
  preSendBaselineFromSendStatus,
  mandateSendSucceededMessage,
  mandateSendInProgressMessage,
  noNewMandateSendMessage,
} from "../../src/mandate/mandate-send-polling";

describe("polling /envois: is the returned send NEW? (review of 21/09/2026, one reader for both screens)", () => {
  const V1 = { operationId: 1000000, version: 1 };
  const V2 = { operationId: 1000001, version: 2 };

  it("baseline V1, status V1: not the attempt's send (false)", () => {
    expect(isNewMandateSend(V1, null, V1)).toBe(false);
    // Same operation, same version returned as a string: always false.
    expect(isNewMandateSend(V1, null, { operationId: "1000000", version: 1 })).toBe(false);
  });

  it("baseline V1, status V2 (other operation): new (true); same operation with a higher version: new too", () => {
    expect(isNewMandateSend(V1, null, V2)).toBe(true);
    expect(isNewMandateSend(V1, null, { operationId: 1000000, version: 2 })).toBe(true);
    // An unknown version on the same operation: nothing proves it is new.
    expect(isNewMandateSend(V1, null, { operationId: 1000000 })).toBe(false);
  });

  it("baseline without an operation (nothing sent before the click): any returned send is new", () => {
    expect(isNewMandateSend({ operationId: null, version: null }, null, V1)).toBe(true);
  });

  it("an operation seen in progress during polling decides, by equality, baseline or not", () => {
    expect(isNewMandateSend(V1, 1000001, V2)).toBe(true);
    expect(isNewMandateSend(V1, "1000001", V2)).toBe(true);
    expect(isNewMandateSend(V1, 1000001, V1)).toBe(false);
    expect(isNewMandateSend(null, 1000001, V2)).toBe(true);
    // An operation seen « en cours » but empty does not count as seen.
    expect(isNewMandateSend(null, "", V2)).toBeNull();
  });

  it("no baseline (the pre-click read failed) and no operation seen: no conclusion (null)", () => {
    expect(isNewMandateSend(null, null, V2)).toBeNull();
    expect(isNewMandateSend(undefined, null, V2)).toBeNull();
  });

  it("the baseline is read from /envois: the last SUCCESSFUL send only", () => {
    expect(preSendBaselineFromSendStatus({ dejaEnvoye: true, operationId: 1000000, version: 1 })).toEqual({
      operationId: 1000000,
      version: 1,
    });
    expect(preSendBaselineFromSendStatus({ dejaEnvoye: false, operationId: 1000000, version: 1 })).toEqual({
      operationId: null,
      version: null,
    });
    expect(preSendBaselineFromSendStatus(null)).toEqual({ operationId: null, version: null });
    expect(preSendBaselineFromSendStatus({ dejaEnvoye: true, operationId: 1000000, version: "2" })).toEqual({
      operationId: 1000000,
      version: null,
    });
  });

  it("the delays: the first right away, five minutes at most", () => {
    expect(MANDATE_SEND_POLL_DELAYS_MS[0]).toBe(0);
    expect(MANDATE_SEND_POLL_DELAYS_MS.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(300_000);
  });

  it("the texts: succeeded (after a 504, or after an in-progress), in progress (with or without operation), no new send", () => {
    expect(mandateSendSucceededMessage(V2, "réponse 504")).toBe(
      "La réponse n'est pas revenue à temps (réponse 504), mais L'ENVOI A BIEN ABOUTI : l'opération 1000001 existe chez MyNotary (version V2). Ne renvoyez pas, vous créeriez un second mandat : ouvrez le rapport de conformité (suivi des mandats) pour le détail des étapes."
    );
    expect(mandateSendSucceededMessage({ operationId: 1000001 })).toBe(
      "L'envoi qui était en cours a abouti : l'opération 1000001 existe chez MyNotary (version V?). Ne renvoyez pas, vous créeriez un second mandat : ouvrez le rapport de conformité (suivi des mandats) pour le détail des étapes."
    );
    expect(mandateSendInProgressMessage(1000001)).toBe(
      "un envoi de ce mandat est en cours côté serveur (opération 1000001) : ne renvoyez pas, l'écran attend sa fin."
    );
    // Without an operation: the server lock, the chain is at the records;
    // said in plain French, without the word « chaîne » (review of 21/09/2026).
    expect(mandateSendInProgressMessage(null, "réponse 504")).toBe(
      "La réponse n'est pas revenue à temps (réponse 504) ; un envoi de ce mandat est en cours côté serveur (l'envoi en est aux fiches des personnes et du bien, aucune opération n'est encore créée) : ne renvoyez pas, l'écran attend sa fin."
    );
    expect(
      noNewMandateSendMessage({
        message: "réponse 504",
        vuEnCours: true,
        dernierEtat: null,
        repere: V1,
        operationVueEnCours: null,
      })
    ).toBe(
      "La réponse n'est pas revenue à temps (réponse 504). L'envoi qui était en cours ne s'est pas terminé par un contrat : ouvrez le rapport de conformité (suivi des mandats), puis renvoyez si le mandat n'y est pas."
    );
    expect(noNewMandateSendMessage({ vuEnCours: false, dernierEtat: V1, repere: V1, operationVueEnCours: null })).toBe(
      "L'envoi n'a pas été retrouvé côté serveur (aucune nouvelle opération inscrite) : ouvrez le rapport de conformité (suivi des mandats), puis renvoyez si le mandat n'y est pas."
    );
    // Without a marker: a mandate exists, without telling whether it is the attempt's.
    expect(noNewMandateSendMessage({ vuEnCours: false, dernierEtat: V1, repere: null, operationVueEnCours: null })).toBe(
      "L'envoi n'a pas été retrouvé côté serveur (aucune nouvelle opération inscrite) : ouvrez le rapport de conformité (suivi des mandats), puis renvoyez si le mandat n'y est pas. Un mandat existe chez MyNotary (opération 1000000, version V1), sans que l'écran puisse dire si c'est celui qui vient de partir (l'état d'avant le clic n'a pas pu être lu)."
    );
    // No text bears an em dash (rule 27).
    for (const t of [
      mandateSendSucceededMessage(V2, "x"),
      mandateSendInProgressMessage(null),
      noNewMandateSendMessage({ vuEnCours: true, dernierEtat: null, repere: null, operationVueEnCours: null }),
    ]) {
      expect(t).not.toContain(String.fromCharCode(0x2014));
    }
  });
});
