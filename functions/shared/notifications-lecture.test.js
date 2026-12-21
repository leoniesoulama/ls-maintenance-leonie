import { describe, it, expect } from "vitest";
import { aControler, parPersonne, messageRappelLecture, messageLectureDirection, enRetardDeLecture, MODULE_LECTURE } from "./notifications-lecture.js";

const H = 3600e3;
const now = Date.UTC(2026, 11, 22, 9, 0);

describe("Confirmation de lecture des notifications", () => {
  const notifs = [
    { id: "a", titre: "Panne", module: "maintenance", at: now - 25 * H, uids: ["u1", "u2", "dg"], lus: { u2: now - 20 * H } },
    { id: "b", titre: "Pas encore 24 h", at: now - 23 * H, uids: ["u1"], lus: {} },
    { id: "c", titre: "Déjà contrôlée", at: now - 30 * H, uids: ["u1"], lus: {}, lectureControle: now - H },
    { id: "d", titre: "Rappel", module: MODULE_LECTURE, at: now - 30 * H, uids: ["u1"], lus: {} },
    { id: "e", titre: "Trop ancienne", at: now - 5 * 24 * H, uids: ["u1"], lus: {} },
    { id: "f", titre: "Bon", module: "pointage", at: now - 26 * H, uids: ["u1", "u3"], lus: { u3: now } },
  ];
  const suivis = (u) => u !== "dg";

  it("ne contrôle que ce qui a plus de 24 h, une fois, hors rappels, hors Direction", () => {
    const c = aControler(notifs, { now, suivis });
    expect(c.map((x) => x.id)).toEqual(["a", "f"]);
    expect(c[0].nonLus).toEqual(["u1"]);
    expect(c[1].nonLus).toEqual(["u1"]);
  });

  it("regroupe par personne, le plus en retard d'abord, et prépare les messages", () => {
    const c = aControler(notifs, { now, suivis });
    const p = parPersonne(c, new Map([["u1", "KONE ALI"]]));
    expect(p).toEqual([expect.objectContaining({ uid: "u1", nom: "KONE ALI", n: 2 })]);
    expect(messageRappelLecture(p[0]).titre).toContain("2 notifications");
    const d = messageLectureDirection(p, 2);
    expect(d.titre).toContain("2 notifications non lues au bout de 24 h");
    expect(d.corps).toContain("KONE ALI (2)");
    expect(messageLectureDirection([], 0)).toBeNull();
  });

  it("à l'écran : destinataires sans « J'ai lu » au-delà de 24 h", () => {
    expect(enRetardDeLecture(notifs[0], now)).toEqual(["u1", "dg"]);
    expect(enRetardDeLecture(notifs[1], now)).toEqual([]);
    expect(enRetardDeLecture(notifs[3], now)).toEqual([]);
  });
});
