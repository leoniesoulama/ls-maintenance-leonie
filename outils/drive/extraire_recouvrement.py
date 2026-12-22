#!/usr/bin/env python3
# =============================================================
# Reprise du recouvrement, des factures clients et des dépenses par chèque (Mme SOULAMA, 22/12/2026 : « extraire le
# recouvrement, les factures aux clients doivent être dans l'appli, ainsi que toutes les dépenses par chèques »).
# Lit, SANS RIEN Y CHANGER, des copies téléchargées des classeurs du Drive (dossier DOSSIER COMPTABILITE) :
#   arrieres.xlsx      POINTS ARRIERES CLIENTS 2024 - 2026 (un onglet par client + RECAP)
#   ca2026.xlsx        CHIFFRE D_AFFAIRE 2026 (un onglet par mois : date, client, n° de facture, montants)
#   dettes.xlsx        RECAPITULATIF DETTES FOURNISSEURS (chèques et traites à payer, échéances)
#   soustraitant.xlsx  SUIVI GLOBAL SOUS-TRAITANT (un onglet par sous-traitant)
# et écrit functions/donnees-drive/recouvrement.json (serveur seulement : jamais importé par le téléphone).
# Le solde de chaque client est ramené au montant du RECAP (référence de la comptabilité) par une ligne
# « écart de reprise » à justifier, quand le détail des onglets ne tombe pas juste.
# Usage : python3 -I extraire_recouvrement.py <dossier des copies> <fichier de sortie>
# =============================================================
import datetime, json, os, re, sys, unicodedata

import openpyxl

ENTREE, SORTIE = sys.argv[1], sys.argv[2]
MOIS = {"JANVIER": 1, "JANV": 1, "FEVRIER": 2, "FEV": 2, "MARS": 3, "AVRIL": 4, "MAI": 5, "JUIN": 6, "JUILLET": 7, "JUIILLET": 7,
        "AOUT": 8, "SEPTEMBRE": 9, "SEPT": 9, "OCTOBRE": 10, "OCT": 10, "NOVEMBRE": 11, "NOV": 11, "DECEMBRE": 12, "DEC": 12}


def sans_accents(s):
    return "".join(c for c in unicodedata.normalize("NFD", str(s or "")) if unicodedata.category(c) != "Mn")


def txt(v, n=300):
    return re.sub(r"\s+", " ", str(v if v is not None else "")).strip()[:n]


def num(v):
    if isinstance(v, bool): return 0.0
    if isinstance(v, (int, float)): return float(v)
    t = re.sub(r"[^\d,.\-]", "", str(v or "")).replace(",", ".")
    try: return float(t) if t not in ("", "-", ".") else 0.0
    except ValueError: return 0.0


def iso(d):
    if isinstance(d, datetime.datetime): return d.date().isoformat()
    if isinstance(d, datetime.date): return d.isoformat()
    m = re.search(r"(\d{1,2})/(\d{1,2})/(\d{4})", str(d or ""))
    if m:
        j, mo, a = int(m.group(1)), int(m.group(2)), int(m.group(3))
        if 1 <= mo <= 12 and 2020 <= a <= 2030:
            dernier = (datetime.date(a + (mo == 12), mo % 12 + 1, 1) - datetime.timedelta(days=1)).day
            return datetime.date(a, mo, min(j, dernier)).isoformat()
    return None


def fin_mois(a, m):
    return (datetime.date(a + (m == 12), m % 12 + 1, 1) - datetime.timedelta(days=1)).isoformat()


def date_de_nature(t):
    """Dernier mois cité dans le libellé (« … DU 21 NOV 2025 AU 20 DEC 2025 », « CIMENTS - AVRIL 2024 ») : fin de période"""
    u = sans_accents(t).upper()
    trouves = []
    for m in re.finditer(r"(\d{1,2})?\s*(" + "|".join(sorted(MOIS, key=len, reverse=True)) + r")\b\.?\s*(\d{4})?", u):
        if m.group(3): trouves.append((int(m.group(3)), MOIS[m.group(2)], int(m.group(1)) if m.group(1) else None))
    if not trouves: return None
    a, mo, j = max(trouves)
    if j:
        try: return datetime.date(a, mo, j).isoformat()
        except ValueError: pass
    return fin_mois(a, mo)


def echeance_de_nature(t, date):
    """« ECHEANCE LE 10 OCTOBRE (2027) » → date (l'année : celle de la facture, ou la suivante si le mois est passé)"""
    u = sans_accents(t).upper()
    m = re.search(r"ECHEANCE LE (\d{1,2}) (" + "|".join(MOIS) + r")(?: (\d{4}))?", u)
    if not m: return None
    mo, j = MOIS[m.group(2)], int(m.group(1))
    if m.group(3): a = int(m.group(3))
    elif date:
        a = int(date[:4]) + (1 if mo < int(date[5:7]) else 0)
    else: a = 2026
    try: return datetime.date(a, mo, j).isoformat()
    except ValueError: return None


# ---------------------------------------------------------------- clients (un nom par client)
ALIAS = [
    (r"SILO|INTERNATIONALE DE LOGISTIQUE", "SIL", "SOCIETE INTERNATIONALE DE LOGISTIQUE (SILO)"),
    (r"BINKADI", "BINKADI", "BINKADI (MINING ET BTP / TRANSPORT ET TRAVAUX)"),
    (r"PFO\s*IMMO", "PFO-IMMO", "PFO IMMOBILIER"),
    (r"PFO", "PFO", "PFO CONSTRUCTION"),
    (r"CML|MINIERE DU LITTORAL", "CML", "COMPAGNIE MINIERE DU LITTORAL (CML)"),
    (r"ORYX|MC DISTRIBUT", "ORYX", "MC DISTRIBUTION P/C ORYX GAZ"),
    (r"THV|HUILIER", "THV", "TERMINAL HUILIER DE VRIDI (THV / LDC)"),
    (r"CIA\b|AGENCEMENT", "CIA", "COTE D'IVOIRE AGENCEMENT (CIA)"),
    (r"SIMONE", "DESIMONE", "DE SIMONE COTE D'IVOIRE"),
    (r"SEG", "SEG", "SEG CI"),
    (r"EPC", "EPC", "EPC CI SA"),
    (r"SCCI|CIMENTS DE COTE", "SCCI", "SOCIETE DE CIMENTS DE COTE D'IVOIRE (SCCI)"),
    (r"SHILOH", "SHILOH", "SHILOH MANGANESE"),
    (r"LAFARGE", "LAFARGE", "LAFARGEHOLCIM CI"),
    (r"TPM", "TPM", "TPM MOTORS SARL"),
    (r"ABC|AFRICAN BUYING", "ABC", "AFRICAN BUYING COMPANY (ABC)"),
    (r"OBG", "OBG", "OBG SARL"),
    (r"ENGINEERING", "LSEM", "LS ENGINEERING ET MINING"),
]


def client(nom):
    u = sans_accents(nom).upper()
    for motif, cle, propre in ALIAS:
        if re.search(motif, u): return cle, propre
    c = re.sub(r"[^A-Z0-9]+", "-", u).strip("-")[:40] or "INCONNU"
    return c, txt(nom).upper()


def cle_facture(n, cli):
    t = re.sub(r"\s+", "", str(n or "")).upper()
    if not t: return None
    m = re.search(r"U(2\d)(\d+)$", t)
    if m and len(t) >= 12:
        return ("A" if t.startswith("A") else "F") + m.group(1) + "-" + str(int(m.group(2)))
    d = re.sub(r"\D", "", t)
    return f"OLD-{cli}-{int(d)}" if d else f"OLD-{cli}-{t[:20]}"


def mode(v):
    u = sans_accents(v).upper()
    if not u.strip(): return ""
    if "VIREMENT" in u and ("CHQ" in u or "CHEQUE" in u): return "mixte"
    if "CHQ" in u or "CHEQUE" in u: return "cheque"
    if "VIREMENT" in u: return "virement"
    if "TRAITE" in u: return "traite"
    if "ESPECE" in u: return "especes"
    return "autre"


# ---------------------------------------------------------------- points des arriérés (un onglet par client)
def colonnes(entete):
    m = {}
    for i, v in enumerate(entete):
        u = sans_accents(v).upper().strip()
        if not u: continue
        def poser(k):
            if k not in m: m[k] = i
        if "FACTURE" in u and "DEPOSEE" not in u and "DATE" not in u: poser("num")
        elif u.startswith("NATURE") or u.startswith("DESIGNATION"): poser("nature")
        elif u.startswith("CLIENT"): poser("client")
        elif "PERIODE" in u: poser("periode")
        elif u.startswith("CAHT"): poser("caht")
        elif u.startswith("CATTC"): poser("ttc")
        elif u.startswith("TVA"): poser("tva")
        elif u.startswith("NET A PAYER"): poser("net")
        elif "ESCOMPTE RECU" in u: poser("escompte")
        elif "RECU" in u or "PAIEMENT A RECU" in u: poser("recu")
        elif u.startswith("OBSERVATION"): poser("obs")
        elif u.startswith("SITUATION"): poser("situation")
        elif u.startswith("MODE"): poser("mode")
        elif u.startswith("DATE REGL"): poser("dateRegl")
        elif u.startswith("BANQUE"): poser("banque")
        elif u.startswith("CARBURANT"): poser("carburant")
        elif u.startswith("FREINTE"): poser("freintes")
        elif "BACK CHARGE" in u: poser("backCharges")
        elif "REVESER" in u or "REVERSER" in u: poser("reverser")
        elif "CODE CHANTIER" in u: poser("codeChantier")
        elif "BON DE COMMANDE" in u: poser("bonCommande")
        elif "DATE FACTURE DEPOSEE" in u: poser("depot")
        elif "ECHEANCE" in u: poser("echeanceAvance")
    return m


def lire_arrieres(chemin):
    wb = openpyxl.load_workbook(chemin, data_only=True)
    factures, encaissements, recap = [], [], {}
    for ws in wb.worksheets:
        rows = list(ws.iter_rows(values_only=True))
        if ws.title.strip().upper() == "RECAP":
            for r in rows:
                if r and len(r) > 3 and isinstance(r[1], (int, float)) and r[2] and isinstance(r[3], (int, float)):
                    c, propre = client(r[2])
                    recap[c] = recap.get(c, 0) + float(r[3])
            continue
        h = next((i for i, r in enumerate(rows) if r and any("FACTURE" in sans_accents(x).upper() for x in r if x)), None)
        if h is None: continue
        col = colonnes(rows[h])
        get = lambda r, k: r[col[k]] if k in col and col[k] < len(r) else None
        cli_onglet, nom_onglet = client(ws.title)
        periode = ""
        for i, r in enumerate(rows[h + 1:], start=h + 2):
            if not r or not any(v not in (None, "", 0) for v in r): continue
            premier = sans_accents(r[0] if r[0] is not None else "").upper()
            if any(sans_accents(v).upper().strip() in ("TOTAL", "ECARTS") for v in r[:4] if v is not None): break
            if get(r, "periode"): periode = txt(get(r, "periode"))
            nature, n = txt(get(r, "nature")), get(r, "num")
            ttc, net, caht = num(get(r, "ttc")), num(get(r, "net")), num(get(r, "caht"))
            if "net" not in col: net = ttc
            if not n and not net and not ttc: continue
            if not n and not nature: continue
            cli, propre = cli_onglet, nom_onglet
            cle = cle_facture(n, cli) or f"SANSNUM-{cli}-{ws.title[:8]}-{i}"
            obs = txt(get(r, "obs"))
            date = date_de_nature(nature) or date_de_nature(periode)
            f = {
                "id": cle, "num": txt(n, 40), "client": cli, "clientNom": propre, "date": date,
                "echeance": echeance_de_nature(nature, date), "nature": nature, "periode": periode,
                "caht": round(caht), "ttc": round(ttc), "net": round(net),
                "deductions": {k: round(num(get(r, k))) for k in ("carburant", "freintes", "backCharges", "reverser") if num(get(r, k))},
                "codeChantier": txt(get(r, "codeChantier"), 60), "bonCommande": txt(get(r, "bonCommande"), 60),
                "observation": obs, "situation": txt(get(r, "situation"), 80), "source": f"Points des arriérés · onglet {ws.title.strip()} · ligne {i}",
                "avoir": cle.startswith("A"),
            }
            if f["deductions"].get("reverser") and f["net"] == f["ttc"]:
                pass
            factures.append(f)
            recu = num(get(r, "recu"))
            if recu:
                encaissements.append({
                    "client": cli, "facture": cle, "montant": round(recu), "date": iso(get(r, "dateRegl")),
                    "mode": mode(get(r, "mode")), "ref": txt(get(r, "mode"), 80), "banque": txt(get(r, "banque"), 60),
                    "observation": obs, "nature": "paiement", "source": f["source"],
                })
    return factures, encaissements, recap


# ---------------------------------------------------------------- chiffre d'affaires 2026 (une ligne par facture, avec sa date)
def lire_ca(chemin):
    wb = openpyxl.load_workbook(chemin, data_only=True)
    res = []
    for ws in wb.worksheets:
        if "RECAP" in ws.title.upper(): continue
        rows = list(ws.iter_rows(values_only=True))
        h = next((i for i, r in enumerate(rows) if r and any(sans_accents(x).upper().strip() == "CLIENTS" for x in r if x)), None)
        if h is None: continue
        col = colonnes(rows[h])
        for i, r in enumerate(rows[h + 1:], start=h + 2):
            if not r or len(r) < 8 or not r[2] or not isinstance(r[7], (int, float)) or not r[7]: continue
            cli, propre = client(r[2])
            n = r[4]
            cle = cle_facture(n, cli) or f"CA-{cli}-{ws.title[:8]}-{i}"
            res.append({"id": cle, "num": txt(n, 40), "client": cli, "clientNom": propre, "date": iso(r[1]),
                        "nature": txt(r[3]), "caht": round(num(r[5])), "tva": round(num(r[6])), "ttc": round(num(r[7])),
                        "source": f"Chiffre d'affaires 2026 · onglet {ws.title.strip()} · ligne {i}"})
    return res


# ---------------------------------------------------------------- dettes fournisseurs et sous-traitants
def lire_dettes(chemin):
    ws = openpyxl.load_workbook(chemin, data_only=True).worksheets[0]
    res = []
    for i, r in enumerate(ws.iter_rows(min_row=3, values_only=True), start=3):
        if not r or not r[1] or not num(r[3]) or sans_accents(r[1]).upper().strip() == "FOURNISSEURS": continue
        statut = sans_accents(r[4]).upper()
        ech = iso(r[7]) if r[7] else None
        if not ech:
            m = re.search(r"\d{1,2}/\d{1,2}/\d{4}", str(r[7] or "") + " " + str(r[6] or ""))
            ech = iso(m.group(0)) if m else None
        res.append({
            "id": f"DETTE-{i}", "date": iso(r[0]), "fournisseur": txt(r[1], 120), "designation": txt(r[2]),
            "montant": round(num(r[3])), "modePrevu": mode(r[5]) or "cheque", "echeance": ech, "categorie": "fournisseur",
            "statut": "paye" if statut.startswith("PAYE") else "a_payer", "observation": txt(r[6]),
            "source": f"Récapitulatif des dettes fournisseurs · ligne {i}",
        })
    return res


def lire_sous_traitants(chemin, dettes):
    wb = openpyxl.load_workbook(chemin, data_only=True)
    res = []
    for ws in wb.worksheets:
        nom = re.sub(r"^(MR|MME|M)\.?\s+", "", txt(ws.title).upper()).strip()
        rows = list(ws.iter_rows(values_only=True))
        h = next((i for i, r in enumerate(rows) if r and any(sans_accents(x).upper().strip().startswith("PERIODE") for x in r if x)), None)
        if h is None: continue
        ent = [sans_accents(x).upper().strip() if x else "" for x in rows[h]]
        ic = lambda motif: next((j for j, x in enumerate(ent) if re.search(motif, x)), None)
        i_per, i_site, i_paye, i_chq, i_date = ic(r"^PERIODE"), ic(r"^SITE"), ic(r"MONTANT PAIEMENT|PAIEMENT EFFECTUE"), ic(r"CHEQUE"), ic(r"DATE DE PAIEMENT")
        i_fact = ic(r"FACTURE")
        periode, cumul = "", 0.0
        # paiements déjà faits (chèque, espèces) : l'historique des dépenses par chèque
        for i, r in enumerate(rows[h + 1:], start=h + 2):
            if not r: continue
            if any(sans_accents(v).upper().strip() in ("TOTAL",) for v in r[:3] if v is not None): break
            if i_per is not None and r[i_per]: periode = iso(r[i_per])[:7] if isinstance(r[i_per], datetime.datetime) else txt(r[i_per], 60)
            paye = num(r[i_paye]) if i_paye is not None and i_paye < len(r) else 0
            if paye > 0 and cumul > 0 and abs(paye - cumul) < 2: continue  # ligne de total sans libellé
            cumul += paye
            if paye > 0:
                ref = re.sub(r"\.0$", "", txt(r[i_chq], 60)) if i_chq is not None and i_chq < len(r) else ""
                res.append({
                    "id": f"ST-{re.sub(r'[^A-Z0-9]+', '-', nom)[:30]}-P{i}", "date": iso(r[i_date]) if i_date is not None and i_date < len(r) else None,
                    "fournisseur": nom, "designation": f"Sous-traitance {periode} {txt(r[i_site], 60) if i_site is not None else ''}".strip(),
                    "montant": round(paye), "modePrevu": "cheque" if re.search(r"\d", ref) else (mode(ref) or "autre"), "echeance": None,
                    "categorie": "sous_traitant", "statut": "paye", "cheque": (lambda m: {"num": m.group(1)[:40], "banque": (m.group(2) or "").strip()})(re.match(r"^\s*(\d+)\s*-?\s*([A-Za-z][A-Za-z ]*)?", ref)) if re.match(r"^\s*\d", ref) else None,
                    "observation": f"Facture {txt(r[i_fact], 40)}" if i_fact is not None and i_fact < len(r) and r[i_fact] else "",
                    "source": f"Suivi global sous-traitant · onglet {ws.title.strip()} · ligne {i}",
                })
        # reste à payer : la dernière valeur « restant à verser / reste à payer » de l'onglet
        reste = None
        for r in rows:
            if not r: continue
            for j, v in enumerate(r):
                if re.search(r"RESTANT A VERSER|RESTE A PAYER", sans_accents(v).upper()):
                    apres = [num(x) for x in r[j + 1:] if isinstance(x, (int, float))]
                    if apres: reste = apres[-1]
        if reste is None:
            tot = next((r for r in rows if r and any(sans_accents(v).upper().strip() == "TOTAL" for v in r[:3] if v is not None)), None)
            i_reste = ic(r"^RESTE")
            if tot and i_reste is not None and i_reste < len(tot): reste = num(tot[i_reste])
        if reste and reste > 1:
            doublon = any(sans_accents(d["fournisseur"]).upper().find(nom.split()[-1]) >= 0 and abs(d["montant"] - reste) < 2 for d in dettes)
            if doublon: continue
            res.append({
                "id": f"ST-{re.sub(r'[^A-Z0-9]+', '-', nom)[:30]}-RESTE", "date": None, "fournisseur": nom,
                "designation": "Reste à payer au sous-traitant (point du Drive)", "montant": round(reste), "modePrevu": "cheque",
                "echeance": None, "categorie": "sous_traitant", "statut": "a_payer", "observation": "",
                "source": f"Suivi global sous-traitant · onglet {ws.title.strip()}",
            })
    return res


# ---------------------------------------------------------------- assemblage
factures_arr, encaissements, recap = lire_arrieres(os.path.join(ENTREE, "arrieres.xlsx"))
ca = lire_ca(os.path.join(ENTREE, "ca2026.xlsx"))
par_cle = {}
for f in factures_arr:
    if f["id"] in par_cle: continue  # même ligne recopiée deux fois dans l'onglet
    par_cle[f["id"]] = f
ca_par_cle = {}
for f in ca: ca_par_cle.setdefault(f["id"], f)
for cle, c in ca_par_cle.items():
    f = par_cle.get(cle)
    if f:  # la date et la TVA viennent du chiffre d'affaires
        f["date"] = c["date"] or f["date"]
        f["tva"] = c["tva"]
        if not f["echeance"]: f["echeance"] = echeance_de_nature(f["nature"], f["date"])
        continue
    par_cle[cle] = {**c, "periode": "", "echeance": echeance_de_nature(c["nature"], c["date"]), "net": c["ttc"], "deductions": {},
                    "codeChantier": "", "bonCommande": "", "observation": "", "situation": "",
                    "avoir": cle.startswith("A"), "aConfirmer": c["client"] not in recap,
                    "horsPoint": True}
    if c["client"] in recap:  # le client a un point des arriérés : la facture n'y figure pas (remplacée, avoir…)
        par_cle[cle]["exclu"] = True
        par_cle[cle]["motifExclusion"] = ("Facture du chiffre d'affaires absente du point des arriérés de la comptabilité "
                                          "(facture remplacée, avoir ou facture à rapprocher) : non comptée dans le solde.")
factures = sorted(par_cle.values(), key=lambda f: (f["client"], f["date"] or "", f["id"]))

# écart de reprise : le solde du client = le montant du RECAP de la comptabilité
clients = {}
for f in factures:
    c = clients.setdefault(f["client"], {"cle": f["client"], "nom": f["clientNom"], "facture": 0, "encaisse": 0})
    if not f.get("exclu"): c["facture"] += f["net"]
for e in encaissements:
    clients.setdefault(e["client"], {"cle": e["client"], "nom": e["client"], "facture": 0, "encaisse": 0})["encaisse"] += e["montant"]
ecarts = []
for cle, c in clients.items():
    c["soldeDetail"] = round(c["facture"] - c["encaisse"])
    if cle in recap:
        c["recap"] = round(recap[cle])
        d = c["soldeDetail"] - c["recap"]
        if abs(d) >= 100:  # quelques francs d arrondi : rien à justifier
            encaissements.append({
                "client": cle, "facture": None, "montant": round(d), "date": None, "mode": "ecart_reprise", "ref": "", "banque": "",
                "observation": "Écart entre le détail des factures du Drive et le point des arriérés (RECAP) : encaissements, déductions ou "
                               "factures non détaillés, à justifier par la comptabilité.",
                "nature": "ecart_reprise", "source": "Points des arriérés · onglet RECAP",
            })
            ecarts.append({"client": cle, "ecart": round(d)})
for i, e in enumerate(encaissements): e["id"] = f"ENC-{i + 1}"

dettes = lire_dettes(os.path.join(ENTREE, "dettes.xlsx"))
st = lire_sous_traitants(os.path.join(ENTREE, "soustraitant.xlsx"), dettes)
sortie = {
    "lu": datetime.date.today().isoformat(),
    "sources": ["POINTS ARRIERES CLIENTS 2024 - 2026", "CHIFFRE D_AFFAIRE 2026", "RECAPITULATIF DETTES FOURNISSEURS", "SUIVI GLOBAL SOUS-TRAITANT"],
    "clients": sorted(({"cle": c["cle"], "nom": c["nom"], "recap": c.get("recap")} for c in clients.values()), key=lambda c: c["nom"]),
    "factures": factures, "encaissements": encaissements, "engagements": dettes + st,
    "recapTotal": round(sum(recap.values())), "ecarts": ecarts,
}
with open(SORTIE, "w", encoding="utf-8") as fh:
    json.dump(sortie, fh, ensure_ascii=False, indent=0)
print(f"{len(factures)} factures ({sum(1 for f in factures if f.get('exclu'))} hors point), {len(encaissements)} encaissements, {len(dettes)} dettes, {len(st)} lignes sous-traitants")
print("Total RECAP :", sortie["recapTotal"])
for c in sorted(clients.values(), key=lambda c: -abs(c["soldeDetail"])):
    print(f"  {c['nom'][:45]:45} détail {c['soldeDetail']:>15,} recap {c.get('recap', '—')!s:>15}")
