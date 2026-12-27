#!/usr/bin/env python3
"""
Reprise des rapports du groupe WhatsApp « Site de tongon » (export .txt de WhatsApp) :
départs des convois (camion + chauffeur par nuit) et bons de livraison reçus / manquants.

Usage : python3 -I extraire_convois.py chat.txt sortie.json
Le fichier produit est lu par le serveur seulement (functions/donnees-drive/tongon-whatsapp.json) : il contient des noms
de chauffeurs, jamais de numéros de téléphone.
"""
import json, re, sys, unicodedata
from datetime import date, timedelta

PAT = re.compile(r'^\[(\d+/\d+/\d+), ([^\]]+)\] ([^:]+): (.*)')
MOIS = {'janvier': 1, 'fevrier': 2, 'mars': 3, 'avril': 4, 'mai': 5, 'juin': 6, 'juillet': 7, 'aout': 8,
        'septembre': 9, 'octobre': 10, 'novembre': 11, 'decembre': 12}

def sans_accents(s):
    return unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()

def lire(chemin):
    msgs, cur = [], None
    for l in open(chemin, encoding='utf-8').read().replace('\u200e', '').replace('\u202f', ' ').split('\n'):
        m = PAT.match(l)
        if m:
            cur = [m.group(1), m.group(2), m.group(3), m.group(4)]
            msgs.append(cur)
        elif cur:
            cur[3] += '\n' + l
    return msgs

def date_message(d, h):
    m, j, a = map(int, d.split('/'))
    hh = int(h.split(':')[0]) % 12 + (12 if 'PM' in h else 0)
    return date(2000 + a, m, j), hh

def date_nuit(x, d, h):
    """Nuit du rapport (date du soir du départ)."""
    tete = sans_accents(x[:400]).lower()
    jour, heure = date_message(d, h)
    attendu = jour - timedelta(days=1) if heure < 12 else jour
    trouve = None
    m = re.search(r'(\d{1,2})(?:/(\d{1,2}))?\s*(?:au|-)\s*(\d{1,2})\s*/\s*(\d{1,2})\s*/\s*(20\d\d)', tete)
    if m:
        trouve = date(int(m.group(5)), int(m.group(2) or m.group(4)), int(m.group(1)))
    else:
        m = re.search(r'du\s+(\d{1,2})\s*au\s*(\d{1,2})\s*(\w+)\s+(20\d\d)', tete)
        if m and m.group(3) in MOIS:
            trouve = date(int(m.group(4)), MOIS[m.group(3)], int(m.group(1)))
        else:
            m = re.search(r'(\d{1,2})/(\d{1,2})/(20\d\d)', tete)
            if m:
                try:
                    trouve = date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
                except ValueError:
                    trouve = None
    # Date écrite fausse (« 01/02/2026 » envoyé le 1er décembre, en-tête recopié la veille) : date du message
    if not trouve or abs((trouve - attendu).days) > 2:
        return attendu
    return trouve

PLAQUE = re.compile(r'(?<![A-Z0-9])('
    r'A[AB][\s-]*\d{3,4}(?:[\s-]*[A-Z]{1,2}\d?)?(?:[\s-]*\d{2,3})?'
    r'|\d{3,5}[\s-]*(?:WW[\s-]*CI|WCI|WC1|WWC|WW)[\s-]*\d{0,3}'
    r'|\d{3,4}[\s-]*(?:[A-Z]{2}|K1|KX)[\s-]*\d{1,3}'
    r')(?![A-Z0-9])')
PROSE = re.compile(r'\b(SERA|SERAS|ETE|A ETE|AYANT|REMPLAC|AJOUT|RETIR|DECLAR|MOTIF|RECUPER|TRANSFER|PRECISION|DONC|POUR|CAR|NOTE|LE CAMION|LES CAMIONS)\b')
ENTETE_PARTI = re.compile(r'CONVOI|AYANT EFFECTUE|AU DEPART|LISTE DES CAMIONS|PROGRAMME DES CONVOIS|CAMIONS DISPONIBLES|VOYAGES EFFECTUES')
ENTETE_ABSENT = re.compile(r'PANNE|BLOQU|NON EFFECTU|N.AYANT PAS|IMMOBILIS|ATTENTE|RETIRE|NON OPERATION|CARBURANT|ACCIDENT|ACCROCHAGE|GARAGE|RECALE|INDISPON|NON PARTI|PAS PARTI')
ENTETE_IGNORE = re.compile(r'OBSERVATION|RECAPITUL|BILAN|CHARGEMENT D.AGREGATS|CHARGES AUJOURD|CHARGES HIER|SITUATION|CONCLUSION|^NB|SYNTHESE|CONFORMITE|TOTAL')

def nom_propre(s):
    s = re.sub(r'\(.*?\)', ' ', s)
    s = re.sub(r'\b\d+\s*VOYAGES?\b.*|\b\d+\s*T\b|\bOK\b|\bCHARGE\w*|\bVIDE\b|\bCONDUCTEUR\b|\bCHAUFFEUR\b|\bIMM\b|\bLS\b|\bSOUS[- ]TRAITANT\b|\bSEMI\b', ' ', s)
    s = re.sub(r"[^A-Z' ]", ' ', s.replace('’', "'"))
    s = re.sub(r'\s+', ' ', s).strip(" '")
    if re.search(r'A PRECISER|PRECISER|INCONNU', s) or len(s) < 4:
        return ''
    return s

def decouper_nom(nom):
    """« TOE YVES TITULAIRE YAO FRANCOIS SUPPLEANT » → (titulaire, suppléant, motif si non parti)"""
    absent = ''
    if re.search(r'\bNON PARTI\b', nom):
        absent = 'Non parti' + (' : ' + nom.split('NON PARTI', 1)[1].strip().lower() if nom.split('NON PARTI', 1)[1].strip() else '')
    if re.search(r'\bSUPPRIME\b', nom):
        absent = 'Retiré du convoi'
    sup = ''
    m = re.match(r"^(.*?)\s+TITULAIRE\s+(.+?)\s+SUPPLEANT\b", nom)
    if m:
        nom, sup = m.group(1), m.group(2)
    nom = re.split(r"\s+(?:TITULAIRE|SUPPLEANT|STATUT|D'AGREGAT|DAGREGAT|AJOUTE|A RECUPERER|PARTI|NON PARTI|SUPPRIME|REMPLACE|ST|RECUPERE|PROBLEME|PANNE|DEFAILLANCE|DYSFONCTIONNEMENT|SERVICE)\b", ' ' + nom)[0].strip()
    nom = re.sub(r"^(?:(?:LC|AA|WW|CI|FY|FZ|JV|JT|KE|CAMIONS? .*?) )+", '', nom).strip()
    nom = re.sub(r'\s+(?:WW|CI|WW CI)$', '', nom).strip()
    if re.match(r'^(?:PANNE|PROBLEME|DEFAILLANCE|SERVICE|EN PANNE|JR |DYSFONCTION)', nom):
        nom = ''
    if re.search(r'SUPPRIME|MODIFICATION|RECUPERER|VOYAGE|CAMION|CONVOI', nom) or len(nom.replace(' ', '')) < 5 or len(nom.split()) < 2:
        nom = ''
    return nom, sup, absent

def lignes_rapport(x):
    """[(plaque, chauffeur, etat, motif, convoi)] d'un rapport de départ ou de voyages."""
    res, section, convoi, motif_section = [], 'parti', '', ''
    L = x.replace('\\.', '.').replace('\\-', '-').split('\n')
    i = 0
    while i < len(L):
        brut = L[i].strip()
        U = sans_accents(brut).upper()
        U = re.sub(r'\bCAMION\s+\d{3,5}\s*[-–:]*\s*', ' ', U)
        m = PLAQUE.search(U)
        lettres = re.sub(r'[^A-Za-zÀ-ÿ]', '', brut)
        majuscules = sum(1 for c in lettres if c.isupper()) / max(1, len(lettres))
        if not m and res and ENTETE_ABSENT.search(U) and majuscules < 0.6 and 'CAMIONS' not in U:
            # Annotation du camion précédent (« 🔧 En attente de dépannage. »)
            res[-1]['etat'], res[-1]['motif'] = 'absent', re.sub(r'[^A-Za-zÀ-ÿ’\' ]', ' ', brut).strip()[:60]
            i += 1
            continue
        if not m:
            if ENTETE_ABSENT.search(U) and len(U) < 90:
                section, motif_section = 'absent', re.sub(r'[^A-Za-zÀ-ÿ’\' /]', ' ', brut).strip()[:60]
            elif ENTETE_IGNORE.search(U) and len(U) < 90:
                section = 'ignore'
            elif ENTETE_PARTI.search(U) and len(U) < 90:
                section = 'parti'
                c = re.search(r'CONVOI\s*N?\D{0,3}(\d)', U)
                convoi = c.group(1) if c else convoi
            i += 1
            continue
        reste = (U[:m.start()] + ' ' + U[m.end():])
        if section == 'ignore' or len(U) > 120 or PROSE.search(re.sub(r'\(.*?\)', '', reste)):
            i += 1
            continue
        nom = nom_propre(re.sub(r'^\W*\d{0,2}\W*', '', reste))
        if not nom and i + 1 < len(L):
            suiv = sans_accents(L[i + 1].strip()).upper()
            if not PLAQUE.search(suiv) and (re.search(r'CONDUCTEUR|CHAUFFEUR', suiv) or '👤' in L[i + 1] or re.match(r"^[A-Z' ]{5,}$", suiv)) \
                    and not ENTETE_ABSENT.search(suiv) and not ENTETE_IGNORE.search(suiv) and not ENTETE_PARTI.search(suiv):
                nom = nom_propre(suiv)
                i += 1
        nom, sup, absent_ligne = decouper_nom(nom)
        etat = 'absent' if absent_ligne or section == 'absent' or re.search(r'EN PANNE|DEPANNAGE|BLOQU|N.A PAS PU', U) else ('vide' if 'VIDE' in U else 'parti')
        motif = (motif_section if section == 'absent' else ('En panne' if etat == 'absent' else ''))
        if absent_ligne:
            motif = absent_ligne
        res.append({'plaque': m.group(1).strip(' -'), 'chauffeur': nom, 'suppleant': sup, 'etat': etat, 'motif': motif, 'convoi': convoi})
        i += 1
    return res

def est_rapport_convoi(x):
    t = sans_accents(x[:300]).upper()
    return bool(re.search(r'DEPART|VOYAGES? EFFECTUE|RAPPORT (?:JOURNALIER |OPERATIONNEL )?DES CONVOIS|PROGRAMME DE CONVOI', t)) \
        and 'ANNULATION' not in t and 'RAPPORT OPERATIONNEL - SITE' not in t.replace('–', '-')

def auteur_public(s):
    # Jamais de numéro de téléphone dans le fichier
    return 'Superviseur' if re.search(r'\d{4}', s) else re.sub(r'[^\w ]', '', s).strip()[:40]

# Fautes de frappe relevées dans les rapports (chiffres inversés)
PLAQUES_CORRIGEES = {'52560WWCI01': '52460WWCI01', '323LC01': '232LC01'}

def cle_plaque(p):
    k = re.sub(r'[^A-Z0-9]', '', p.upper())
    return PLAQUES_CORRIGEES.get(k, k)

# ---------------------------------------------------------------- bons de livraison
def bl_rapports(msgs):
    """{date: {'minerai'|'agregat': {camions, recus, manquants}}} d'après les rapports de bons de livraison."""
    res = {}
    for d, h, s, x in msgs:
        T = sans_accents(x).upper()
        if not re.search(r'\bBL\b|BONS DE LIVRAISON', T[:700]) or 'NUIT' not in T:
            continue
        jour, _ = date_message(d, h)
        nature, cur = ('agregat' if re.search(r'ROCHE|AGREGAT|AGRIGRA|AGGREGAT', T[:150]) and 'MINERAI' not in T[:150] else 'minerai'), None
        mois_rapport = None
        for k, v in MOIS.items():
            if k.upper() in T[:250]:
                mois_rapport = v
        for ligne in T.split('\n'):
            if re.search(r'AGREGAT|ROCHE|AGRIGRA|AGGREGAT', ligne) and 'NUIT' not in ligne and len(ligne) < 90 and not re.search(r'AUCUN', ligne):
                nature = 'agregat'
            elif re.search(r'MINERAI', ligne) and 'NUIT' not in ligne and len(ligne) < 90 and re.search(r'^\W*\d?\.?\s*(?:SUIVI|TRANSPORT|MINERAI)', ligne):
                nature = 'minerai'
            m = re.search(r'NUIT\s+DU\s+(\d{1,2})(?:\s*ER)?(?:\s*(?:AU|,|-)\s*(\d{1,2})(?:\s*ER)?)?\s*(?:/\s*(\d{1,2})|\s+([A-Z]+))?', ligne)
            if m:
                mo = int(m.group(3)) if m.group(3) else MOIS.get((m.group(4) or '').lower()) or mois_rapport or jour.month
                try:
                    nuit = date(2026, mo, int(m.group(1)))
                except ValueError:
                    cur = None
                    continue
                if nuit > jour:
                    cur = None
                    continue
                cur = res.setdefault(nuit.isoformat(), {}).setdefault(nature, {'camions': None, 'recus': None, 'manquants': []})
                reste = ligne[m.end():]
            else:
                reste = ligne
            if cur is None:
                continue
            c = re.search(r'(\d{1,2})\s*CAMIONS?|CAMIONS?[^:\n]{0,40}:\s*(\d{1,2})', reste)
            if c and cur['camions'] is None and not re.search(r"N.AYANT|PAS DECHARGE|PANNE", reste):
                cur['camions'] = int(c.group(1) or c.group(2))
            r = re.search(r'(\d{1,2})\s*BL\b|BL\s*(?:RECUS?|RECEPTIONNES?|DISPONIBLES?)\s*:\s*(\d{1,2})|NOMBRE DE BL RECEPTIONNES\s*:\s*(\d{1,2})', reste)
            if r and cur['recus'] is None:
                cur['recus'] = int(next(g for g in r.groups() if g))
            for g in re.findall(r'\(([^()]*)\)', reste):
                if re.search(r'\d{3}', g) and 'TONN' not in g and re.search(r'MANQU|\u274c', ligne + ' MANQU' if 'MANQU' in ligne else ligne) or (re.search(r'MANQU', reste) and re.search(r'\d{3}', g)):
                    cur['manquants'] += re.findall(r'\b(\d{3,5})\b', g)
            cc = re.search(r'CAMIONS? CONCERNES?\s*:\s*([\d ,;ET]+)', reste)
            if cc:
                cur['manquants'] += re.findall(r'\b(\d{3,5})\b', cc.group(1))
            if cur['manquants']:
                cur['manquants'] = sorted(set(cur['manquants']))
    return res

def main(src, dst):
    msgs = lire(src)
    nuits = {}
    for d, h, s, x in msgs:
        if not est_rapport_convoi(x):
            continue
        L = lignes_rapport(x)
        if len([l for l in L if l['etat'] != 'absent']) < 3:
            continue
        nuit = date_nuit(x, d, h).isoformat()
        jour, heure = date_message(d, h)
        attendu = (jour - timedelta(days=1) if heure < 12 else jour).isoformat()
        type0 = 'voyages' if 'VOYAGE' in sans_accents(x[:120]).upper() else 'depart'
        # En-tête recopié du rapport de la veille (deux rapports de départ pour la même nuit) : date du message
        if nuit != attendu and nuit in nuits and any(r['type'] == type0 for r in nuits[nuit]['rapports']):
            nuit = attendu
        n = nuits.setdefault(nuit, {'date': nuit, 'rapports': [], 'vehicules': {}})
        type_ = 'voyages' if 'VOYAGE' in sans_accents(x[:120]).upper() else 'depart'
        n['rapports'].append({'le': f"{jour.isoformat()} {h}", 'par': auteur_public(s), 'type': type_})
        for l in L:
            k = cle_plaque(l['plaque'])
            deja = n['vehicules'].get(k)
            # Un rapport de voyages effectués (réalisé) l'emporte sur un rapport de départ (programme)
            if deja and not (type_ == 'voyages' and deja.get('_type') != 'voyages') and not (deja['etat'] == 'absent' and l['etat'] != 'absent'):
                if not deja['chauffeur'] and l['chauffeur']:
                    deja['chauffeur'] = l['chauffeur']
                continue
            n['vehicules'][k] = {**l, 'plaque': PLAQUES_CORRIGEES.get(re.sub(r'[^A-Z0-9]', '', l['plaque'].upper()), l['plaque']), '_type': type_}
    bl = bl_rapports(msgs)
    sortie = []
    for k in sorted(nuits):
        n = nuits[k]
        v = [{x: y for x, y in l.items() if not x.startswith('_')} for l in n['vehicules'].values()]
        sortie.append({'date': k, 'rapports': n['rapports'], 'vehicules': v, 'bl': bl.get(k) or {}})
    nuits_bl = {k: v for k, v in bl.items() if k not in nuits}
    json.dump({'source': 'Groupe WhatsApp « Site de tongon »', 'site': 'Tongon', 'nuits': sortie, 'blSansListe': nuits_bl},
              open(dst, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f"{len(sortie)} nuits, {sum(len(n['vehicules']) for n in sortie)} lignes, {len(nuits_bl)} nuits de BL sans liste")

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
