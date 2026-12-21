#!/usr/bin/env python3
# =============================================================
# Reprise des données du Drive (Mme SOULAMA, 21/12/2026 : « prends en compte les données manquantes sur Drive »).
# Lit, SANS RIEN Y CHANGER, des copies téléchargées des classeurs du Drive et écrit trois fichiers pour le serveur
# (functions/donnees-drive/, jamais importés par l'application du téléphone) :
#   - ca-jours.json   : chiffre d'affaires par jour (onglet SAISIE_JOUR des TABLEAU_DE_BORD_<MOIS>_2026) : une ligne
#                       par camion et par jour : activité (colonne « Site »), immatriculation, sous-traitant, CA, part LS ;
#   - ca-factures.json: chiffre d'affaires facturé par mois (CHIFFRE D_AFFAIRE 2026.xlsx, onglets JANVIER … DECEMBRE) ;
#   - caisse.json     : sorties de caisse (LS_TABLEAU_DE_BORD_CAISSE_<MOIS> : onglet SAISIE CAISSE ; avril à juin :
#                       onglets DEPENSES et RATIONS), sans libellé ni nom de personne.
# Usage : python3 -I extraire_drive.py <dossier des copies> <dossier de sortie>
#   copies attendues : tdb_MM.xlsx (production), caisse_MM.xlsx (caisse), ca2026.xlsx (facturation)
# =============================================================
import datetime, json, os, re, sys, glob

import openpyxl

ENTREE, SORTIE = sys.argv[1], sys.argv[2]
ANNEE = 2026
MOIS_FR = ["JANVIER", "FEVRIER", "MARS", "AVRIL", "MAI", "JUIN", "JUILLET", "AOUT", "SEPTEMBRE", "OCTOBRE", "NOVEMBRE", "DECEMBRE"]

def num(v):
    if isinstance(v, (int, float)): return float(v)
    try: return float(str(v).replace(" ", "").replace(",", "."))
    except Exception: return 0.0

def txt(v): return re.sub(r"\s+", " ", str(v or "")).strip()

def plaque(v):
    """Immatriculation seulement (au moins un chiffre) : jamais un nom de personne"""
    t = txt(v)
    return t[:60] if t and re.search(r"\d", t) and len(re.sub(r"[^A-Za-z0-9]", "", t)) >= 4 else ""

def iso(d): return d.date().isoformat() if isinstance(d, datetime.datetime) else (d.isoformat() if isinstance(d, datetime.date) else None)

# ---------------------------------------------------------------- CA du jour (production)
def ca_jours():
    lignes, sources = [], []
    for f in sorted(glob.glob(os.path.join(ENTREE, "tdb_*.xlsx"))):
        mm = os.path.basename(f)[4:6]
        wb = openpyxl.load_workbook(f, read_only=True, data_only=True)
        if "SAISIE_JOUR" not in wb.sheetnames: continue
        hdr = None; n = 0
        for r in wb["SAISIE_JOUR"].iter_rows(values_only=True):
            if r and r[0] == "Date": hdr = [txt(c) for c in r]; continue
            if not hdr or not r or not isinstance(r[0], datetime.datetime) or not r[1]: continue
            g = lambda k: r[hdr.index(k)] if k in hdr else None
            ca = num(g("Total chiffre d'affaire"))
            if not ca: continue
            ls = g("Total chiffre d'affaire revenant à LSLT")
            app = txt(g("Appartenant à"))
            st = app.split("/", 1)[1].strip() if app.upper().startswith("SOUS TRAITANT") and "/" in app else ""
            lignes.append({
                "d": iso(r[0]), "a": txt(r[1]), "i": txt(g("Immatriculation"))[:60], "m": txt(g("Mode (auto)")),
                "q": num(g("Quantité facturée")), "t": num(g("Tonnage (t)")),
                "ca": round(ca), "ls": round(num(ls)) if ls is not None else round(ca), "st": st,
            })
            n += 1
        sources.append({"mois": f"{ANNEE}-{mm}", "lignes": n})
    # Dernier jour réellement saisi de chaque mois : au moins 3 lignes qui ne sont pas des forfaits mensuels
    couverture = {}
    par_jour = {}
    for l in lignes:
        if l["m"].lower().startswith("mensuel"): continue
        par_jour[l["d"]] = par_jour.get(l["d"], 0) + 1
    for d, n in par_jour.items():
        if n >= 3: couverture[d[:7]] = max(couverture.get(d[:7], ""), d)
    return {"lignes": lignes, "couverture": couverture, "sources": sources}

# ---------------------------------------------------------------- CA facturé
def ca_factures():
    f = os.path.join(ENTREE, "ca2026.xlsx")
    wb = openpyxl.load_workbook(f, read_only=True, data_only=True)
    mois = {}
    for nom in wb.sheetnames:
        cle = nom.upper().replace("É", "E").replace("Û", "U")
        idx = next((i for i, m in enumerate(MOIS_FR) if cle.startswith(m)), None)
        if idx is None: continue
        m = f"{ANNEE}-{idx + 1:02d}"
        hdr = None; x = {"ht": 0, "ttc": 0, "factures": 0, "avoirs": 0, "clients": {}}
        for r in wb[nom].iter_rows(values_only=True):
            vals = [txt(c) for c in r]
            if "CAHT" in [v.upper() for v in vals]: hdr = [v.upper() for v in vals]; continue
            if not hdr: continue
            g = lambda k: r[hdr.index(k)] if k in hdr else None
            d = next((c for c in r if isinstance(c, datetime.datetime)), None)
            if not d: continue
            ht, ttc = num(g("CAHT")), num(g("CATTC"))
            if not ht and not ttc: continue
            x["ht"] += ht; x["ttc"] += ttc
            if ttc < 0: x["avoirs"] += 1
            else: x["factures"] += 1
            client = txt(g("CLIENTS")).upper()[:60] or "CLIENT NON PRÉCISÉ"
            x["clients"][client] = round(x["clients"].get(client, 0) + ht)
        x["ht"], x["ttc"] = round(x["ht"]), round(x["ttc"])
        mois[m] = x
    recap = {}
    if "RECAP CA 2026" in wb.sheetnames:
        for r in wb["RECAP CA 2026"].iter_rows(values_only=True):
            v = [c for c in r if c is not None]
            if len(v) >= 2 and isinstance(v[1], (int, float)):
                k = txt(v[0]).upper().replace("É", "E").replace("Û", "U")
                idx = next((i for i, mo in enumerate(MOIS_FR) if k.startswith(mo)), None)
                if idx is not None: recap[f"{ANNEE}-{idx + 1:02d}"] = round(v[1])
    return {"mois": mois, "recap": recap}

# ---------------------------------------------------------------- Caisse
def caisse():
    lignes, sources = [], []
    for f in sorted(glob.glob(os.path.join(ENTREE, "caisse_*.xlsx"))):
        mm = os.path.basename(f)[7:9]; mois = f"{ANNEE}-{mm}"
        wb = openpyxl.load_workbook(f, read_only=True, data_only=True)
        n = 0; total = 0
        def ajouter(date, nature, service, site, poste, cat, typ, camion, mt, mode):
            nonlocal n, total
            if not mt: return
            d = iso(date)
            if not d or not d.startswith(mois): d = f"{mois}-01" if not d or d < f"{mois}-01" else (d if d.startswith(mois) else f"{mois}-28")
            lignes.append({"d": d, "mo": mois, "n": txt(nature)[:20], "sv": txt(service)[:30], "s": txt(site)[:40], "p": txt(poste)[:60],
                           "c": txt(cat)[:60], "t": txt(typ)[:40], "v": plaque(camion), "mt": round(mt), "md": txt(mode)[:20]})
            n += 1; total += mt
        if "SAISIE CAISSE" in wb.sheetnames:
            hdr = None
            for r in wb["SAISIE CAISSE"].iter_rows(values_only=True):
                if r and r[0] == "N°": hdr = [txt(c) for c in r]; continue
                if not hdr or len(r) < 2 or not isinstance(r[1], datetime.datetime): continue
                g = lambda k: r[hdr.index(k)] if k in hdr else None
                tot = num(g("Total (auto)")) or (num(g("Montant (FCFA)")) + num(g("Frais transfert (FCFA)")))
                ajouter(r[1], g("Nature"), g("Service"), g("Site / Siège"), g("Poste (tableau de bord)"), g("Catégorie détaillée"), g("Type (détail)"), g("Camion"), tot, g("Mode paiement"))
        else:
            for feuille, nature in (("DEPENSES", "Dépense"), ("RATIONS", "Ration")):
                if feuille not in wb.sheetnames: continue
                hdr = None
                for r in wb[feuille].iter_rows(values_only=True):
                    if r and txt(r[0]).upper() == "DATE": hdr = [txt(c) for c in r]; continue
                    if not hdr or not r or not isinstance(r[0], datetime.datetime): continue
                    def g(*ks):
                        for k in ks:
                            for i, h in enumerate(hdr):
                                if h.startswith(k) and i < len(r): return r[i]
                        return None
                    tot = num(g("Total (auto)", "Total")) or (num(g("Montant")) + num(g("Frais transfert")))
                    poste = g("Catégories", "Catégorie") if nature == "Dépense" else "Ration / restauration"
                    ajouter(r[0], nature, g("Rattaché à"), g("Site / Siège", "Site"), poste, poste, g("Type"), g("Camion"), tot, g("Mode paiement"))
        sources.append({"mois": mois, "lignes": n, "total": round(total)})
    couverture = {}
    for l in lignes: couverture[l["mo"]] = max(couverture.get(l["mo"], ""), l["d"])
    # Lignes identiques (même jour, site, poste, catégorie, type, nature, camion, mode) regroupées : montant additionné
    groupes = {}
    for l in lignes:
        k = (l["d"], l["mo"], l["n"], l["sv"], l["s"], l["p"], l["c"], l["t"], l["v"], l["md"])
        if k in groupes: groupes[k]["mt"] += l["mt"]; groupes[k]["nb"] += 1
        else: groupes[k] = {**l, "nb": 1}
    return {"lignes": list(groupes.values()), "couverture": couverture, "sources": sources}

os.makedirs(SORTIE, exist_ok=True)
extrait = datetime.date.today().isoformat()
for nom, fn in (("ca-jours.json", ca_jours), ("ca-factures.json", ca_factures), ("caisse.json", caisse)):
    data = {"extrait": extrait, **fn()}
    with open(os.path.join(SORTIE, nom), "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    print(nom, os.path.getsize(os.path.join(SORTIE, nom)), "octets", {k: (len(v) if isinstance(v, (list, dict)) else v) for k, v in data.items()})
