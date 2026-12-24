# Construit les données du plan de maintenance préventive (fichier « Plan_maintenance_preventive_LS.xlsx » du 22/12/2026)
# Usage : python3 -I construire.py <fichier.xlsx> <dossier de sortie>
import sys, re, json, unicodedata
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import openpyxl
from parse import parse_simple

SRC, OUT = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(SRC, data_only=True)

def txt(v):
    if v is None: return ""
    return re.sub(r"\s+", " ", str(v)).strip()

# Échéances écrites à la main pour les textes à plusieurs parties (règle d'or : la plus courte quand il y a un choix)
A = lambda lib, **k: dict(lib=lib, **k)
MANUEL = {
 "À la 1re révision puis tous les 40 000 km": [A("", km=40000, premiere="à la 1re révision")],
 "Fuites : chaque mois. Tarage : 100 000 km ou si fumée noire": [A("Fuites", jours=30), A("Tarage", km=100000, condition="ou si fumée noire")],
 "Niveau : 10 000 km. Remplacement : 2 ans": [A("Niveau", km=10000), A("Remplacement", jours=730)],
 "Au besoin (durée de vie courante 80 000 à 150 000 km en mine)": [A("", condition="Au besoin (durée de vie courante 80 000 à 150 000 km en mine)")],
 "1re : 2 000-5 000 km. Puis 40 000 km (mine) / 60 000 km (route)": [A("", km=40000, premiere="1re : 2 000 à 5 000 km")],
 "1re : 5 000 km. Puis 40 000 km (mine) / 60 000 km (route)": [A("", km=40000, premiere="1re : 5 000 km")],
 "1re : 2 500 km. Puis 20 000 km (mine) / 60 000 km (route)": [A("", km=20000, premiere="1re : 2 500 km")],
 "40 000 km ou 4 mois, ou si le camion tire / use ses pneus avant": [A("", km=40000, jours=120, condition="ou si le camion tire / use ses pneus avant")],
 "Mesure : 10 000 km. Dépose : 40 000 km": [A("Mesure", km=10000), A("Dépose", km=40000)],
 "1re : 2 000 km. Puis 10 000 km": [A("", km=10000, premiere="1re : 2 000 km")],
 "Chaque jour à l'œil, chaque semaine au manomètre": [A("À l'œil", jours=1), A("Au manomètre", jours=7)],
 "Filtre : 1 mois. Contrôle : 6 mois": [A("Filtre", jours=30), A("Contrôle", jours=180)],
 "Filtre : 6 mois. Huile : 1 an": [A("Filtre", jours=180), A("Huile", jours=365)],
 "Graissage : chaque semaine. Contrôle : 10 000 km": [A("Graissage", jours=7), A("Contrôle", km=10000)],
 "Niveau : chaque jour. Filtre : 1 an": [A("Niveau", jours=1), A("Filtre", jours=365)],
 "Test : chaque semaine": [A("Test", jours=7)],
 "Contrôle : chaque mois. Regraissage : 1 an ou 60 000 km": [A("Contrôle", jours=30), A("Regraissage", km=60000, jours=365)],
 "Réglage : 1 mois. Mesure : 3 mois": [A("Réglage", jours=30), A("Mesure", jours=90)],
 "Purge : chaque jour": [A("Purge", jours=1)],
 "Contrôle : chaque semaine. Serrage : 3 mois": [A("Contrôle", jours=7), A("Serrage", jours=90)],
 "1 an ou si usure anormale des pneus": [A("", jours=365, condition="ou si usure anormale des pneus")],
 "Selon réglementation et exigence du client minier": [A("", condition="Selon réglementation et exigence du client minier")],
 "CAT : contrôle à 1 000 h. Komatsu : 2 000 h": [A("", h=1000, note="CAT 1 000 h · Komatsu 2 000 h")],
 "Au besoin ; remplacement 1 000 h maxi (CAT nouvelle génération) ou après 6 nettoyages": [A("Remplacement", h=1000, condition="ou après 6 nettoyages ; nettoyer au besoin")],
 "CAT 330 GC / 333 : 1 000 h (filtres synchronisés) ; en gasoil douteux : 500 h. Komatsu PC300 : préfiltre 500 h, filtre principal 1 000 h": [A("Préfiltre", h=500), A("Filtre principal", h=1000, note="CAT 330 GC / 333 : 1 000 h (500 h en gasoil douteux)")],
 "Analyse : 1 an. CAT ELC : 12 000 h ou 6 ans. Komatsu : 2 ans ou 4 000 h": [A("Analyse", jours=365), A("Remplacement", h=4000, jours=730, note="CAT ELC : 12 000 h ou 6 ans · Komatsu : 2 ans ou 4 000 h")],
 "CAT 330 GC : 3 000 h. Komatsu PC300 : 1 000 h. Avec marteau : 100 h (CAT) / plus court": [A("", h=1000, note="CAT 330 GC : 3 000 h · Komatsu PC300 : 1 000 h · avec marteau : 100 h")],
 "CAT : 1 000 à 2 000 h selon filtre. Komatsu : reniflard 500 h": [A("", h=500, note="CAT : 1 000 à 2 000 h selon filtre · Komatsu : reniflard 500 h")],
 "Analyse : 500 h. Vidange CAT : 3 000 h (6 000 h avec huile CAT HYDO Advanced et analyses). Komatsu : 5 000 h ; crépine 2 000 h": [A("Analyse", h=500), A("Vidange", h=3000, note="CAT 3 000 h (6 000 h avec HYDO Advanced et analyses) · Komatsu 5 000 h"), A("Crépine (Komatsu)", h=2000)],
 "Komatsu : contrôle 2 000 h, remplacement 4 000 h": [A("Contrôle", h=2000), A("Remplacement", h=4000)],
 "CAT : 50 à 250 h selon notice. Komatsu : 500 h": [A("", h=50, note="CAT : 50 à 250 h selon notice · Komatsu : 500 h")],
 "Niveau : 250-500 h. Vidange : 1 000 h": [A("Niveau", h=250), A("Vidange", h=1000)],
 "Niveau : 250-500 h (CAT : 1 000 h maxi). Vidange : 2 000 h": [A("Niveau", h=250), A("Vidange", h=2000)],
 "Contrôle : 250 h. Mesure d'usure : 1 000 h": [A("Contrôle", h=250), A("Mesure d'usure", h=1000)],
 "Godet et biellettes : 10 h. Flèche et balancier : 50 à 100 h selon notice": [A("Godet et biellettes", h=10, jours=1), A("Flèche et balancier", h=50)],
 "Niveau : 10 h. Filtres : 500 h. Huile : 1 000 h": [A("Niveau", h=10, jours=1), A("Filtres", h=500), A("Huile", h=1000)],
 "Contrôle : 50 h. Réglage : 500 h": [A("Contrôle", h=50, jours=7), A("Réglage", h=500)],
 "Niveau : 250 h. Vidange : 2 000 h": [A("Niveau", h=250), A("Vidange", h=2000)],
 "Filtres : 500 h. Huile : 1 000 à 2 000 h": [A("Filtres", h=500), A("Huile", h=1000)],
 "Niveau : 250 h. Vidange : 1 000 h (jusqu'à 3 ans sur modèles récents)": [A("Niveau", h=250), A("Vidange", h=1000)],
 "Niveau : 250 h. Vidange : 1 000 h": [A("Niveau", h=250), A("Vidange", h=1000)],
 "Nettoyage : chaque semaine. Changement : 500 h": [A("Nettoyage", jours=7), A("Changement", h=500)],
 "CAT : 1 000 h ou 6 mois. Komatsu : 250 h": [A("", h=250, jours=180, note="CAT : 1 000 h ou 6 mois · Komatsu : 250 h")],
 "Souffler : 5 000 km. Changer : 20 000 km": [A("Souffler", km=5000), A("Changer", km=20000)],
 "Purge : chaque mois. Changer : 20 000 km": [A("Purge", jours=30), A("Changer", km=20000)],
 "Selon carnet (repère : 90 000 à 100 000 km ou 5 ans)": [A("", km=90000, jours=1825, note="Selon le carnet du véhicule")],
 "Niveaux : 10 000 km. Vidange : 40 000 km": [A("Niveaux", km=10000), A("Vidange", km=40000)],
 "10 000 km ; géométrie 20 000 km": [A("Contrôle", km=10000), A("Géométrie", km=20000)],
 "Chaque semaine ; permutation 10 000 km": [A("Contrôle", jours=7), A("Permutation", km=10000)],
 "1re : 500 km. Puis tous les 1 500 à 2 000 km ou chaque mois": [A("", km=1500, jours=30, premiere="1re : 500 km")],
 "Nettoyer : chaque mois. Changer : 6 000 km": [A("Nettoyer", jours=30), A("Changer", km=6000)],
 "Changer : 6 000 km": [A("Changer", km=6000)],
 "Graisser : chaque semaine (500 km). Kit : 15 000 km ou à l'usure": [A("Graisser", jours=7, km=500), A("Kit", km=15000, condition="ou à l'usure")],
 "Entre 2 000 et 4 000 km (une seule fois)": [A("", km=2000, unique="une seule fois, sur un camion neuf (entre 2 000 et 4 000 km)")],
 "Chaque semaine en saison sèche, sinon 4 000 km": [A("", jours=7, km=4000)],
 "5 000 km ou 6 mois (usage piste / poussière). 10 000 km en usage route": [A("", km=5000, jours=180, note="10 000 km en usage route")],
 "Chaque jour / chaque semaine": [A("", jours=1)],
 "Graissage : chaque semaine. Contrôle : 10 000 km ": None,
}
CONDITIONS = {"1 fois sur 3 changements du filtre principal", "Avec les ponts", "À chaque attelage", "À chaque révision et à chaque voyant allumé",
              "Après chaque rotation ou selon le client", "1 fois sur 3"}
AVEC_VIDANGE = {"10 000 km (avec la vidange)", "À chaque vidange"}

def actions_de(quand):
    if quand in AVEC_VIDANGE: return [A("", avecVidange=True)]
    if quand in CONDITIONS: return [A("", condition=quand)]
    if MANUEL.get(quand): return [dict(x) for x in MANUEL[quand]]
    if ":" in quand or "Puis" in quand: raise SystemExit("échéance non traitée : " + quand)
    d = parse_simple(quand)
    if not d: raise SystemExit("échéance illisible : " + quand)
    return [A("", **d)]

def routine(a):
    """Contrôle de tous les jours ou de toutes les semaines : sur la check-list, pas d'échéance suivie."""
    if a.get("condition") and not (a.get("km") or a.get("h") or a.get("jours")): return False
    if a.get("km") and a["km"] >= 1000: return False
    if a.get("h") and a["h"] > 50: return False
    return bool(a.get("jours") and a["jours"] <= 7) or (a.get("h") and a["h"] <= 50)

def slug(s):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:40]

def lire_points(nom_feuille, plan, debut=None, fin=None):
    ws = wb[nom_feuille]; hdr = None; pts = []; lu = debut is None
    for r in ws.iter_rows(values_only=True):
        r = [txt(v) for v in r]
        if debut and r[0] == debut: lu = True; continue
        if not lu: continue
        if r[0] == "Système": hdr = r; continue
        if not hdr or not r[0]: continue
        if fin and r[0] == fin: break
        h = {k: r[i] for i, k in enumerate(hdr) if k}
        q = h.get("Quand", "")
        acts = actions_de(q)
        p = {"sys": h["Système"], "org": h.get("Organe / point", ""), "faire": h.get("Ce qu'il faut faire", ""), "quand": q, "qui": h.get("Qui", ""),
             "repere": h.get("Repère, valeur, produit", ""), "origine": h.get("Origine", "")}
        if h.get("Machines concernées"): p["machines"] = h["Machines concernées"]
        if re.search(r"^huile moteur( \+ filtre.*)?$", p["org"].lower()) and "vidang" in p["faire"].lower(): p["vidange"] = True
        base = f"{plan}-{slug(p['sys'])}-{slug(p['org'])}"
        for a in acts:
            a["id"] = base + (f"-{slug(a['lib'])}" if a["lib"] else "")
            if routine(a): a["routine"] = True
        p["id"] = base
        p["actions"] = acts
        pts.append(p)
    ids = [a["id"] for p in pts for a in p["actions"]]
    assert len(ids) == len(set(ids)), [i for i in ids if ids.count(i) > 1]
    return pts

def intro(nom, n=2):
    ws = wb[nom]
    return [txt(r[0]) for r in ws.iter_rows(min_row=1, max_row=n, values_only=True) if r[0]]

plans = {
 "BENNES": {"titre": "Camions bennes 12 roues (HOWO, HOHAN, FAW)", "intro": intro("BENNES 8x4"), "points": lire_points("BENNES 8x4", "B")},
 "TRACTEURS": {"titre": "Tracteurs routiers", "intro": intro("TRACTEURS"), "points": lire_points("TRACTEURS", "T", debut="POINTS PROPRES AUX TRACTEURS")},
 "REMORQUES": {"titre": "Semi-remorques, citernes, plateaux, porte-char", "intro": intro("REMORQUES-CITERNES"), "points": lire_points("REMORQUES-CITERNES", "R")},
 "ENGINS": {"titre": "Engins (pelles, bull, niveleuse, compacteur)", "intro": intro("ENGINS"), "points": lire_points("ENGINS", "E")},
 "PICKUP": {"titre": "Pick-up et camionnettes", "intro": intro("PICK-UP"), "points": lire_points("PICK-UP", "P")},
 "MOTOS": {"titre": "Motos", "intro": intro("MOTOS"), "points": lire_points("MOTOS", "M")},
}
# Intervalles par marque des tracteurs
ws = wb["TRACTEURS"]; marques = []; hdr = None
for r in ws.iter_rows(values_only=True):
    r = [txt(v) for v in r]
    if r[0].startswith("Marque / modèle"): hdr = r; continue
    if r[0] == "POINTS PROPRES AUX TRACTEURS": break
    if hdr and r[0]:
        plaques = re.findall(r"[A-Z0-9][A-Z0-9-]{4,}", r[0].split("(")[1]) if "(" in r[0] else []
        marques.append({"modele": r[0].split("(")[0].strip(" –-"), "plaques": [re.sub(r"[^A-Z0-9]", "", p) for p in plaques],
                        **{k: r[i] for i, k in [(1, "moteur"), (2, "vidange"), (3, "gasoil"), (4, "air"), (5, "boite"), (6, "ponts"), (7, "refroidissement"), (8, "surveiller"), (9, "origine")]}})
plans["TRACTEURS"]["marques"] = marques

# Remorques : rubriques propres à un type d'attelage
REM_TYPES = {"SEMI-BENNE": "semi_benne", "CITERNE HUILE DE PALME": "citerne_huile", "CITERNE CARBURANT": "citerne_carburant", "PORTE-CHAR": "porte_char", "PLATEAU GAZ": "plateau"}
for p in plans["REMORQUES"]["points"]:
    if p["sys"] in REM_TYPES: p["type"] = REM_TYPES[p["sys"]]

# Parc
ws = wb["PARC"]; engins = []
for r in ws.iter_rows(min_row=6, values_only=True):
    r = [txt(v) for v in r]
    if not re.fullmatch(r"\d\d", r[0] or ""): continue
    nom = r[1]
    if "ATTENTE DE LIVRAISON" in nom: continue
    morceaux = [m for m in re.split(r"\s+-\s+", nom)[1:]]
    cles = set()
    for m in morceaux:
        for t in re.findall(r"[A-Z0-9][A-Z0-9-]{3,}[A-Z0-9]", m.replace("SERIE ", "")):
            k = re.sub(r"[^A-Z0-9]", "", t)
            if re.search(r"\d", k) and len(k) >= 5 and k not in re.sub(r"[^A-Z0-9]", "", r[3].upper()): cles.add(k)
    planTxt = r[4]; cat = r[2].lower(); mod = r[3]
    lst = []
    if "BENNES" in planTxt: lst.append("BENNES")
    if "TRACTEURS" in planTxt: lst.append("TRACTEURS")
    if "REMORQUES" in planTxt: lst.append("REMORQUES")
    if "ENGINS" in planTxt: lst.append("ENGINS")
    if "PICK-UP" in planTxt: lst.append("PICKUP")
    if "MOTOS" in planTxt: lst.append("MOTOS")
    rem = None
    if "REMORQUES" in lst:
        nl = nom.lower()
        rem = ("citerne_carburant" if "carburant" in nl else "citerne_huile" if "citerne" in nl else
               "citerne_huile" if "huile" in cat else "citerne_carburant" if "carburant" in cat else "plateau" if "plateau" in cat
               else "porte_char" if "porte-char" in cat else "semi_benne" if ("semi" in cat or "benne" in nom.lower()) else None)
    sans_benne = "sauf benne" in planTxt or ("TRACTEURS" in lst)
    e = {"n": int(r[0]), "nom": nom, "cles": sorted(cles), "categorie": r[2], "modele": mod, "plans": lst, "remorque": rem, "sansBenne": sans_benne,
         "site": r[5], "constat": r[6], "unite": r[7] if r[7] in ("km", "h") else None}
    try: e["intervalle"] = int(float(r[11])) if r[11] else None
    except ValueError: e["intervalle"] = None
    # 1 an maxi pour les tracteurs dont la marque le dit
    for m in marques:
        if cles & set(m["plaques"]): e["marque"] = m["modele"]; e["joursVidange"] = 365 if "1 an" in m["vidange"] else None
    if "ENGINS" in lst:
        # Engins : 250 h (règle PM1 du site de Tongon, « 250 h si gasoil soufré ou forte poussière ») et non les 500 h
        # préremplis du fichier : on ne rallonge jamais un intervalle déjà appliqué sans analyse d'huile (règle d'or).
        if e.get("intervalle"): e["intervalle"] = min(e["intervalle"], 250)
        ml = mod.lower()
        e["machine"] = ("PC300" if "pc300" in ml else "D7" if "d7" in ml else "140 GC" if "140" in ml else "CS" if "compacteur" in ml or " cs" in ml else "Pelles" if ("330" in ml or "333" in ml) else None)
    engins.append(e)

# Règles du LISEZ-MOI
lm = {txt(r[1]): txt(r[2]) for r in wb["LISEZ-MOI"].iter_rows(values_only=True) if r[1]}
regles = {"gravite": lm.get("GRAVITÉ", ""), "regleOr": lm.get("RÈGLE D'OR", ""), "limites": lm.get("LIMITES À CONNAÎTRE", ""),
          "urgent": next((v for k, v in lm.items() if k.startswith("URGENT")), ""), "version": "22/12/2026"}
donnees = {"version": "22/12/2026", "source": "Plan_maintenance_preventive_LS.xlsx", "regles": regles, "plans": plans, "engins": engins}
json.dump(donnees, open(f"{OUT}/plan-preventif.json", "w"), ensure_ascii=False, separators=(",", ":"))
# Petit fichier : intervalle de vidange par engin (utilisé partout où l'on calcule la prochaine vidange)
vid = {}
for e in engins:
    if not e.get("unite") or not e.get("intervalle"): continue
    for k in e["cles"]:
        vid[k] = {"unite": e["unite"], "intervalle": e["intervalle"], **({"jours": e["joursVidange"]} if e.get("joursVidange") else {})}
json.dump({"version": "22/12/2026", "parEngin": vid}, open(f"{OUT}/plan-preventif-vidanges.json", "w"), ensure_ascii=False, indent=0)
n = sum(len(p["actions"]) for pl in plans.values() for p in pl["points"])
suivies = sum(1 for pl in plans.values() for p in pl["points"] for a in p["actions"] if not a.get("routine") and (a.get("km") or a.get("h") or a.get("jours") or a.get("avecVidange")))
print(json.dumps({"points": sum(len(p["points"]) for p in plans.values()), "actions": n, "suivies": suivies, "engins": len(engins), "vidanges": len(vid)}))
