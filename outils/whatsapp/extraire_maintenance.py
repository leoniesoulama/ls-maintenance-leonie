#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Reprise des rapports du groupe WhatsApp de la Maintenance (demande de Mme SOULAMA du 27/12/2026 : « dans l'application »).

Usage : python3 -I extraire_maintenance.py chat.txt sortie.json

Lit l'export texte de WhatsApp (lu une fois, jamais modifié) et garde, rapport par rapport :
  - les interventions (dépannages, rapports du jour, soudures, rapports mécaniques) → « reparation » ;
  - les entretiens moteur et vidanges → « vidange » ;
  - les graissages → « graissage » ;
  - les pneus changés, réparés ou permutés (rapports pneumatiques) → « pneu » ;
  - les pannes déclarées (déclarations des chauffeurs après voyage, rapports de panne) → « panne ».
Ne garde pas : réceptions et expéditions de pièces, demandes de paiement, états du parc, messages sans camion.
Aucun numéro de téléphone n'est gardé. Les noms et les plaques restent tels qu'écrits : le serveur les rapproche
de la liste du personnel et du registre du parc au moment de l'import.
"""
import hashlib
import json
import re
import sys
from datetime import date, datetime, timedelta

ENTETE = re.compile(r'^\[(\d+)/(\d+)/(\d+), (\d+):(\d+):(\d+) ([AP]M)\] ([^:\n]+): ', re.M)
MOIS = {'JANVIER': 1, 'FEVRIER': 2, 'MARS': 3, 'AVRIL': 4, 'MAI': 5, 'JUIN': 6, 'JUILLET': 7, 'AOUT': 8,
        'SEPTEMBRE': 9, 'OCTOBRE': 10, 'NOVEMBRE': 11, 'DECEMBRE': 12}

# Plaques : AA-635-JV01, AA635jv01, 5494KV01, 52460WWci01, 441-WWCI-01, 22828WWCI, 1745 KE, 307-JR-01, G01AB…, LS-012
PLAQUE = re.compile(
    r'(?<![A-Z0-9])('
    r'[A-Z]{2}[ \-]?\d{3}[ \-]?[A-Z]{2}(?:[ \-]?(?:CI)?[ \-]?0?1)?'   # AA-635-JV-01
    r'|[A-Z]{1,2}[ \-]?\d{3}(?![0-9])(?![ \-]?[A-Z]{2}[ \-]?\d)'       # AA-412, AA 395, A052 (court)
    r'|\d{3,6}[ \-]?WW[ \-]?CI(?:[ \-]?0?1)?'                          # 441-WWCI-01, 52460WWCI01
    r'|\d{3,4}[ \-]?[A-Z]{2}[ \-]?0?1'                                 # 5494KV01, 307-JR-01
    r'|\d{3,4}[ \-]?(?:KE|KV|LC|JR|LU|LZ|KL|KT|LB|LC)(?![A-Z])'         # 1745 KE
    r'|LS-0\d\d'
    r')(?![A-Z0-9])')
MOTS_PAS_PLAQUE = {'PT', 'ES', 'KM', 'HS', 'CV', 'PS', 'OK', 'NB', 'AU', 'DU', 'LE', 'LA', 'EN', 'ET'}

# Engins sans plaque : écrit → identifiant du registre (seulement quand un seul engin correspond)
ENGINS = [
    (re.compile(r'KOMATSU|PC ?300'), 'LPY330330'),
    (re.compile(r'NIVELEUSE|140 ?G'), 'W9F00894'),
    (re.compile(r'BULL|D ?7\b|BOUTEUR'), 'HXA10349'),
    (re.compile(r'COMPACTEUR|\bC ?S?16\b'), '57N00168'),
    (re.compile(r'330 ?G|CAT 330'), 'E7A53311'),
]


def sans_accents(s):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFD', s) if unicodedata.category(c) != 'Mn')


def maj(s):
    return sans_accents(s).upper()


def nettoyer(t):
    t = t.replace('\u200e', '').replace('\u202f', ' ').replace('\xa0', ' ')
    t = re.sub(r'<(?:image|vidéo|document|sticker|audio|GIF) omise?>[^\n]*?(?=\S|$)', '', t)
    t = re.sub(r'\+225[ \d]{8,}', '', t)          # jamais de numéro de téléphone
    t = re.sub(r'(?<!\d)0[157]\d{8}(?!\d)', '', t)  # numéros Wave
    t = re.sub(r'@\S+', '', t)                      # mentions
    return t


def propre(s, n=400):
    s = re.sub(r'[*_~]', ' ', s or '')
    s = re.sub(r'[\U0001F000-\U0001FFFF\u2600-\u27BF\uFE0F\u20E3\u2B50\u2B55\u2190-\u21FF\u2300-\u23FF]', ' ', s)
    s = re.sub(r'[ \t]+', ' ', s)
    s = '\n'.join(l.strip(' -•·:') for l in s.split('\n'))
    s = re.sub(r'\n{2,}', '\n', s).strip()
    return s[:n]


def date_texte(s, ref):
    """Date écrite dans un rapport → date (ou None). ref = date du message (années à deux chiffres, garde-fou)."""
    u = maj(s)
    m = re.search(r'(\d{1,3})\s*[/_\-. ]\s*(\d{1,2})\s*[/_\-. ]\s*(\d{2,4})', u)
    d = None
    if m:
        j, mo, a = int(m.group(1)) % 100 if len(m.group(1)) == 3 else int(m.group(1)), int(m.group(2)), int(m.group(3))
        if a < 100:
            a += 2000
        try:
            d = date(a, mo, j)
        except ValueError:
            d = None
    if not d:
        m = re.search(r'(\d{1,2})\s+(' + '|'.join(MOIS) + r')\s+(\d{4})', u)
        if m:
            try:
                d = date(int(m.group(3)), MOIS[m.group(2)], int(m.group(1)))
            except ValueError:
                d = None
    if d and abs((d - ref).days) <= 10 and d <= ref:
        return d
    return None


def champ(texte, *libelles, n=400, lignes=1):
    """Valeur après « Libellé : » (sur la même ligne, ou les lignes suivantes jusqu'au prochain libellé)."""
    L = texte.split('\n')
    for i, l in enumerate(L):
        u = maj(re.sub(r'[*_]', '', l))
        u2 = re.sub(r'^[^A-Z0-9]+', '', u)
        for lib in libelles:
            if u2.startswith(lib):
                reste = re.sub(r'^[^A-Za-zÀ-ÿ0-9]+', '', re.sub(r'[*_]', '', l))
                apres = reste[len(lib):]
                apres = re.sub(r'^[sSeE]{0,2}\s*(?:\([^)]*\))?\s*(?:[:\-]|\s)\s*', '', apres, count=1).strip(' :.-')
                vals = [apres] if apres.strip() else []
                j = i + 1
                while j < len(L) and len(vals) < lignes + (0 if vals else 1):
                    s = L[j].strip()
                    if not s:
                        if vals:
                            break
                        j += 1
                        continue
                    if re.match(r'^[^A-Za-z0-9]*[A-ZÉÈa-zé][A-Za-zÉÈéèêàùç\' ()]{2,40}\s*:', re.sub(r'[*_]', '', s)) and (vals or lignes <= 2):
                        break
                    vals.append(s)
                    j += 1
                return propre('\n'.join(vals), n)
    return ''


def bloc(texte, *libelles, n=600):
    """Liste sous un titre (« Intervention effectuée : » + puces) jusqu'au titre suivant."""
    return champ(texte, *libelles, n=n, lignes=12)


def plaques(texte):
    u = maj(texte)
    u = re.sub(r'E\d\s*P\s*T?\s*\d+', ' ', u)        # positions de pneus E4PT10
    u = re.sub(r'\b\d+[ ,.]?\d*\s*(?:KM|H|BAR|L|LITRES?|F|FCFA)\b', ' ', u)
    u = re.sub(r'(?<![A-Z0-9])([A-Z]{2})[ \-](\d{2})[ \-]([A-Z]{2})(?![A-Z])', lambda m: m.group(1) + '0' + m.group(2) + m.group(3), u)
    trouves = []
    for m in PLAQUE.finditer(u):
        p = m.group(1)
        lettres = re.sub(r'[^A-Z]', '', p)
        if len(re.sub(r'[^0-9]', '', p)) < 3:
            continue
        if lettres in MOTS_PAS_PLAQUE or re.match(r'^(PC|CS|GC|CAT|H)\d', re.sub(r'[ \-]', '', p)):
            continue
        cle = re.sub(r'[ \-]', '', p)
        if cle not in trouves:
            trouves.append(cle)
    return trouves


def engin_texte(texte):
    u = maj(texte)
    for rx, ident in ENGINS:
        if rx.search(u):
            return ident
    return ''


ROLES = re.compile(r"\b(MECANICIENS?|MECANIQUE|ELECTRO[_ \-]?MECANICIENS?|ELECTRICIENS?|SOUDEURS?|PNEUMATICIENS?|GRAISSEURS?|"
                   r"TECHNICIENS?|AIDES?|LS|CHEF|EQUIPE|MAINTENANCE|SITE|TONGON|TENGRELA|KASSERE|FONONDARA|SOUBRE|DU|DE|LA|LE|"
                   r"GARAGE|SUPERVISEUR|CHARGE|MR|M|MME|MONSIEUR)\b")


BRUIT = set('PNEUMATIQUE PNEUMATIQUES PNEU PNEUS PANNE PANNES INTERVENTION INTERVENTIONS PM AJOUTE AJOUTES RETIRES RETIRE '
            'CASSES CASSE REPARES REPARE REMONTES REMONTE COLLES COLLE CAMIONS CAMION OPERATIONNEL OPERATIONNELS DATE '
            'OBSERVATION SURVEILLANCE EN ATTENTE VA VB VC VD DOROPO BOLONA SILO PFO TEHINI MONTES MONTE NEUFS ECHANGES '
            'ACTIVITE JOUR RAPPORT STATUT TRAVAUX TOTAL KILOMETRAGE KM PRESTATION PRESTATIONS SERVICE ROUTIER SUR ISSIA '
            'FONRONDARA DES'.split())

SITES_CONNUS = [(r'TONGON MACHINE', 'Tongon Machine'), (r'TONGON', 'Tongon'), (r'FON[RD]*ONDARA|BOUNDIALI', 'Fonondara/Boundiali'),
                (r'KASS[EÉ]R[EÉ]|TENGR[EÉ]LA|SISSINGU', 'Tengréla'), (r'SOUBR', 'PFO Soubré'), (r'BOUNA', 'PFO-Bouna'),
                (r'B[EÉ]R[EÉ]BY', 'PFO Grand-Béréby'), (r'GABIADJI', 'Gabiadji'), (r'NASSIAN', 'Nassian'), (r'OLODIO', 'Olodio'),
                (r'KORHOGO', 'Korhogo'), (r'ABIDJAN|SIEGE', 'Siège LS')]


def site_officiel(s):
    u = maj(s or '')
    for rx, nom in SITES_CONNUS:
        if re.search(rx, u):
            return nom
    return ''


def intervenants(s):
    if not s:
        return []
    s = re.sub(r'\([^)]*\)', ' ', s)
    morceaux = re.split(r'[/,;&+\n]| et | ET | Et |•|\*', s)
    noms = []
    for x in morceaux:
        x = re.sub(r'[^A-Za-zÀ-ÿ\' \-]', ' ', x)
        u = ROLES.sub(' ', maj(x))
        if re.search(r'PRESTATAIRE|PRESTATION|LAVEUR|TOLIER|GARAGE', u):
            continue  # prestataire extérieur : gardé seulement dans le texte
        mots = [w for w in u.split() if len(w) > 1 and w not in BRUIT]
        if not mots or len(mots) > 5:
            continue
        nom = ' '.join(mots)
        if nom not in noms:
            noms.append(nom)
    return noms[:8]


def heure(s):
    m = re.search(r'(\d{1,2})\s*[hH:]\s*(\d{2})?', s or '')
    if not m:
        return ''
    h, mi = int(m.group(1)), int(m.group(2) or 0)
    return f'{h:02d}:{mi:02d}' if h < 24 and mi < 60 else ''


def kilometrage(texte):
    v = champ(texte, 'KILOMETRAGE CAMION', 'KILOMETRAGE ACTUEL', 'KILOMETRAGES', 'KILOMETRAGE', 'KM', n=60)
    if not v:
        m = re.search(r'\(\s*([\d  .]{4,9})\s*km\s*\)', texte, re.I)
        v = m.group(1) if m else ''
    unite = 'h' if re.search(r'\d\s*H\b', maj(v)) else 'km'
    m = re.search(r'(\d[\d .]{2,9})(?:[,.]\d)?', v)
    if not m:
        return None, unite
    n = int(re.sub(r'[ .]', '', m.group(1)))
    if unite == 'km' and not (100 <= n <= 2_000_000):
        return None, unite
    if unite == 'h' and not (1 <= n <= 60_000):
        return None, unite
    return n, unite


def statut_texte(texte):
    s = champ(texte, 'STATUT DU CAMION', 'STATUT DES CAMIONS', 'STATUT APRES', 'STATUT', 'DECISIONS', 'RESULTAT', 'OBSERVATION', n=160)
    u = maj(s)
    if 'IMMOBILIS' in u or 'ATTENTE' in u or 'NON OPERA' in u:
        return 'immobilise', s
    if 'OPERATIONNEL' in u or 'PRET A REPRENDRE' in u or 'TERMINE' in u or 'OK' in u.split():
        return 'operationnel', s
    return '', s


def type_rapport(u):
    tete = u[:350]
    if any(k in tete for k in ('RECEPTION', 'EXPEDITION', 'DEMANDE DE PAIEMENT', 'DEMANDE D\'ACHAT', 'DEMANDE D ACHAT',
                               'RAPPORT D\'ACHAT', 'RAPPORT COMPLET DU PARC', 'ETAT DU PARC', 'DEMANDE DE PAIE')):
        return None
    if 'DECLARATION' in tete and 'PANNE' in tete or 'PANNES DECLAREES' in tete or 'DECLARATIONS DE PANNES' in tete:
        return 'declarations'
    if 'PNEUMATIQUE' in tete and 'RAPPORT' in tete:
        return 'pneus'
    if 'GRAISSAGE' in tete:
        return 'graissage'
    if 'ENTRETIEN MOTEUR' in tete or 'RAPPORT D\'ENTRETIEN' in tete or 'RAPPORT D ENTRETIEN' in tete:
        return 'vidange'
    if 'RAPPORT DE PANNE' in tete:
        return 'panne'
    if any(k in tete for k in ('DEPANNAGE', 'RAPPORT DU JOUR', 'RAPPORT D\'INTERVENTION', 'RAPPORT D INTERVENTION',
                               'RAPPORT MECANIQUE', 'RAPPORT DE FIN', 'RAPPORT ELECTRIQUE', 'RAPPORT DE REPARATION')):
        return 'intervention'
    return None


def sites(texte):
    v = champ(texte, 'SITE', n=60)
    if not v:
        m = re.search(r'\bSite\s*[:\-]?\s*([A-Za-zÀ-ÿ\- ]{3,30})', texte)
        v = m.group(1) if m else ''
    return site_officiel(propre(v, 40).split('\n')[0]) or site_officiel(texte[:400])


def est_ras(s):
    u = maj(s)
    return bool(re.search(r'\bRAS\b|RIEN A SIGNALER', u)) and len(u) < 60


def ident(*parts):
    return hashlib.sha1('|'.join(str(p) for p in parts).encode()).hexdigest()[:16]


def sans_plaque(ligne):
    u = maj(ligne)
    for m in PLAQUE.finditer(u):
        ligne = ligne[:m.start()] + ' ' * (m.end() - m.start()) + ligne[m.end():]
    return propre(re.sub(r'^\W+', '', ligne).strip(' :-'), 300)


def lignes_par_plaque(texte):
    """« Activité du jour » en liste : « -AA619Fz01 montage de garniture de frein » → {plaque: travaux}."""
    par = {}
    for l in texte.split('\n'):
        ps = plaques(l)
        if not ps:
            continue
        reste = sans_plaque(l)
        if len(reste) < 4 or est_ras(reste):
            continue
        par.setdefault(ps[0], []).append(reste)
    return {p: ' · '.join(v)[:400] for p, v in par.items()}


def un_rapport(texte, ref, sorte):
    """Rapport sur un ou plusieurs camions : une intervention par camion."""
    d = date_texte(champ(texte, 'DATE DE REPARATION', 'DATE DU RAPPORT', 'DATE', n=40) or '', ref) or ref
    camion = champ(texte, 'CAMIONS CONCERNES', 'CAMION', 'CAMIONS', 'IMMATRICULATION', 'VEHICULE CONCERNE', 'VEHICULE',
                   'ENGIN CONCERNE', 'MACHINES', 'DES MACHINES', 'MACHINE', 'IMM', n=200, lignes=4)
    ps = plaques(camion) or plaques(texte[:600])
    engin = '' if ps else engin_texte(camion or texte[:400])
    panne = champ(texte, 'PANNE CONSTATEE', 'PANNES CONSTATEES', 'NATURE DE LA PANNE', 'PANNE', 'TACHE EFFECTUEE',
                  'TACHES EFFECTUEES', 'CAUSE DE L\'ENTRETIEN', n=300, lignes=4)
    cause = champ(texte, 'CAUSE DE LA PANNE', 'CAUSE', n=200, lignes=3)
    travaux = bloc(texte, 'INTERVENTION EFFECTUEE', 'INTERVENTIONS EFFECTUEES', 'INTERVENTION A EFFECTUEE',
                   'TRAVAUX EFFECTUES', 'TRAVAUX EFFECTUE', 'TRAVAIL REALISE', 'TRAVAUX A EFFECTUER', 'INTERVENTION')
    qui = champ(texte, 'INTERVENANTS', 'INTERVENANT(S)', 'INTERVENANT', 'TECHNICIEN', 'MECANICIEN', n=200, lignes=4)
    if not qui:  # « Bamba losseni/Dembéle kalilou/… » en dernière ligne d'un rapport mécanique
        dern = [l for l in texte.strip().split('\n') if l.strip()][-1:] or ['']
        if '/' in dern[0] and len(dern[0]) < 120:
            qui = dern[0]
    chauffeur = champ(texte, 'CHAUFFEURS', 'CHAUFFEUR', 'CONDUCTEUR', n=60)
    km, unite = kilometrage(texte)
    debut = heure(champ(texte, 'HEURE DE DEBUT', 'DEBUT DES TRAVAUX', 'HEURE DEBUT', n=20))
    fin = heure(champ(texte, 'HEURE DE FIN', 'FIN DES TRAVAUX', 'HEURE FIN', n=20))
    m = re.search(r'(\d{1,2})\s*[hH:]\s*(\d{2})?\s*[-–à]+\s*(\d{1,2})\s*[hH:]\s*(\d{2})?', champ(texte, 'HEURE TRAVAUX', 'HEURE DEBUT ET FIN', 'HEURE', n=30))
    if m and not debut:
        debut, fin = f'{int(m.group(1)):02d}:{int(m.group(2) or 0):02d}', f'{int(m.group(3)):02d}:{int(m.group(4) or 0):02d}'
    etat, statut = statut_texte(texte)
    if sorte == 'graissage' and not travaux:
        travaux = 'Graissage complet des points de lubrification'
    if sorte == 'intervention':
        u = maj(texte)
        if 'SOUDURE' in u[:300]:
            sorte_f = 'soudure'
        else:
            sorte_f = 'reparation'
        # « entretien (vidange) », « vidange moteur » : c'est une vidange
        if re.search(r'VIDANGE MOTEUR|ENTRETIEN\s*\(?\s*VIDANGE|HUILE (?:DE |DU )?MOTEUR|ECHEANCE DE VIDANGE', maj(travaux + ' ' + panne)):
            sorte_f = 'vidange'
    else:
        sorte_f = {'graissage': 'graissage', 'vidange': 'vidange', 'panne': 'panne'}[sorte]
    cibles = ps or ([engin] if engin else [])
    par_ligne = lignes_par_plaque(texte) if not travaux and not panne else {}
    if par_ligne:
        cibles = list(par_ligne)
    out = []
    for c in cibles[:12]:
        if par_ligne:
            travaux = par_ligne[c]
        out.append({
            'sorte': sorte_f, 'date': d.isoformat(), 'plaque': c, 'engin': bool(engin),
            'site': sites(texte), 'chauffeur': propre(chauffeur, 80).split('\n')[0],
            'panne': panne, 'cause': cause, 'travaux': travaux, 'intervenants': intervenants(qui),
            'intervenantsTexte': propre(qui, 160).replace('\n', ' / '),
            'km': km if unite == 'km' else None, 'heures': km if unite == 'h' else None,
            'debut': debut, 'fin': fin, 'etat': etat, 'statut': propre(statut, 120),
        })
    return out


def declarations(texte, ref):
    """Déclarations des pannes par les chauffeurs après voyage : une panne par camion (RAS ignorés)."""
    d = date_texte(champ(texte, 'DATE', n=40) or texte[:300], ref) or ref
    site = sites(texte)
    L = [l for l in texte.split('\n') if not re.match(r'^\s*[━─═=_\-–]{3,}\s*$', l)]
    blocs, cur, nom_attente = [], None, ''

    def ligne_plaque(l):
        ps = plaques(l)
        u = maj(l)
        if not ps and re.search(r'\bIMM(?:ATRICULATION)?\b', u):
            m = re.search(r'\bIMM\w*\s*[:\-]?\s*([A-Z]{0,2})[ \-]?(\d{3,5})', u)
            return (m.group(1) + m.group(2)) if m else '?'
        if not ps:
            return None
        if re.search(r'\bIMM|IMMATRICULATION|\bCAMION', u) or len(re.sub(r'[^A-Z0-9]', '', u)) <= 16:
            return ps[0]
        return None

    def nom_seul(l):
        x = re.sub(r'^[\W\d_]+', '', l).strip(' .:')
        x = re.sub(r'(?i)^(conducteur|chauffeur)\s*[:\-]?\s*', '', x)
        if 2 <= len(x.split()) <= 4 and len(x) < 40 and not re.search(r'[:()]', x) and not plaques(x) \
                and not re.search(r'PANNE|DESCRIPTION|OBSERVATION|NATURE|STATUT|LOCALISATION|BESOIN|ELECTRI|MECANI|PNEU|'
                                  r'CLIMATI|CARROSS|FREIN|INTERVENTION|RECOMMAND|DECLAR|SIGNAL|RAS\b', maj(x)):
            return x
        return ''

    def fermer():
        if cur and cur.get('plaque'):
            blocs.append(cur)

    for i, l in enumerate(L):
        s0 = l.strip()
        if not s0:
            continue
        u = maj(s0)
        if re.search(r'RECAPITULATIF|PRIORITES D|ETABLI PAR|^TOTAL|ACTION RECOMMANDEE|VEHICULES DECLARES|^VISA', re.sub(r'^\W+', '', u)):
            break
        m_np = re.match(r'^\W*([A-Za-zÀ-ÿ\' ]{4,40}?)\s*[–\-]\s*([A-Za-z0-9 \-]{4,20}?)\s*:\s*(.+)$', s0)
        if m_np and plaques(m_np.group(2)) and nom_seul(m_np.group(1)):
            fermer()
            cur = None
            blocs.append({'plaque': plaques(m_np.group(2))[0], 'lignes': [m_np.group(3)], 'chauffeur': nom_seul(m_np.group(1))})
            continue
        p = ligne_plaque(s0)
        if p:
            fermer()
            cur = {'plaque': p, 'lignes': [], 'chauffeur': nom_attente}
            nom_attente = ''
            continue
        numerote = re.match(r'^\s*(?:\d{1,2}\s*[.)\\]+|\d\ufe0f?\u20e3|\U0001F51F)', s0)
        if re.match(r'^[^A-Z]*(?:CONDUCTEUR|CHAUFFEUR)', u):
            nom = re.sub(r'^.*?(?:CONDUCTEUR|CHAUFFEUR)\S*\s*[:\-]?\s*', '', s0, flags=re.I).strip(' *.')
            if cur:
                cur['chauffeur'] = nom
            else:
                nom_attente = nom
            continue
        suivante = next((x.strip() for x in L[i + 1:] if x.strip()), '')
        if (numerote or ligne_plaque(suivante)) and nom_seul(s0):
            fermer()
            cur = None
            nom_attente = nom_seul(s0)
            continue
        if cur is not None:
            cur['lignes'].append(s0)
    fermer()
    fusion = {}
    for b in blocs:
        k = re.sub(r'[^A-Z0-9]', '', b['plaque'])
        if k in fusion:
            fusion[k]['lignes'] += b['lignes']
            fusion[k]['chauffeur'] = fusion[k]['chauffeur'] or b['chauffeur']
        else:
            fusion[k] = {**b, 'lignes': list(b['lignes'])}
    blocs = list(fusion.values())
    out = []
    for b in blocs:
        lignes = []
        for x in b['lignes']:
            x2 = propre(x, 300)
            ux = maj(x2)
            if re.match(r'^(PANNES?|PANNE DECLAREE|PANNES DECLAREES|PANNES CONSTATEES|PANNE CONSTATEE|PANNES ET BESOINS DECLARES|'
                        r'INTERVENTION|ETAT|ETAT DECLARE)\s*:?\s*$', ux):
                continue
            x2 = re.sub(r'(?i)^(pannes?|panne constat[ée]e|panne d[ée]clar[ée]e|[ée]tat d[ée]clar[ée]|[ée]tat)\s*:\s*', '', x2).strip()
            if not x2 or re.fullmatch(r'\W*', x2):
                continue
            lignes.append(x2)
        corps = '\n'.join(lignes)[:500]
        uc = maj(corps).replace('.', '')
        if not corps or b['plaque'] == '?' or (re.search(r'\bRAS\b|RIEN A SIGNALER', uc) and len(uc) < 70):
            continue
        b['chauffeur'] = re.split(r'\bIMM\b|\bLS LOGISTIC|\bIMMATRICULATION', b['chauffeur'] or '', flags=re.I)[0].strip(' -–:')
        out.append({'sorte': 'panne', 'date': d.isoformat(), 'plaque': b['plaque'], 'engin': False, 'site': site,
                    'chauffeur': propre(b['chauffeur'], 80).split('\n')[0], 'panne': corps, 'cause': '', 'travaux': '',
                    'intervenants': [], 'intervenantsTexte': '', 'km': None, 'heures': None, 'debut': '', 'fin': '',
                    'etat': '', 'statut': '', 'declaration': True})
    return out


def pneus(texte, ref):
    """Rapport du jour pneumatiques : une intervention pneu par camion."""
    d = date_texte(champ(texte, 'DATE', n=40) or texte[:300], ref) or ref
    site = sites(texte)
    qui_l = [l for l in texte.strip().split('\n') if '/' in l and len(l) < 160 and not plaques(l)]
    qui = qui_l[-1] if qui_l else champ(texte, 'INTERVENANTS', 'INTERVENANT', 'PNEUMATICIEN', n=160)
    par = {}
    zone = texte
    k = maj(texte).find('PNEUS DU JOUR')
    if k > 0:
        zone = texte[:k]
    for l in zone.split('\n'):
        ps = plaques(l)
        if not ps:
            continue
        s = sans_plaque(l)
        if len(s) < 3 or est_ras(s):
            continue
        par.setdefault(ps[0], []).append(s)
    out = []
    for p, lignes in par.items():
        out.append({'sorte': 'pneu', 'date': d.isoformat(), 'plaque': p, 'engin': False, 'site': site, 'chauffeur': '',
                    'panne': '', 'cause': '', 'travaux': ' · '.join(lignes)[:400], 'intervenants': intervenants(qui),
                    'intervenantsTexte': propre(qui, 160).replace('\n', ' / '), 'km': None, 'heures': None,
                    'debut': '', 'fin': '', 'etat': '', 'statut': ''})
    return out


def main(entree, sortie):
    brut = open(entree, encoding='utf-8').read()
    ms = list(ENTETE.finditer(brut))
    recs, ignores = [], {}
    for i, m in enumerate(ms):
        fin = ms[i + 1].start() if i + 1 < len(ms) else len(brut)
        mo, jo, an, hh, mi, ss, ap, auteur = m.groups()
        h = int(hh) % 12 + (12 if ap == 'PM' else 0)
        quand = datetime(2000 + int(an), int(mo), int(jo), h, int(mi))
        texte = nettoyer(brut[m.end():fin])
        if len(texte) < 60:
            continue
        u = maj(texte)
        t = type_rapport(u)
        if not t:
            if re.search(r'RAPPORT|RECEPTION|EXPEDITION', u[:300]):
                ignores[u[:40]] = ignores.get(u[:40], 0) + 1
            continue
        ref = quand.date()
        if t == 'declarations':
            lot = declarations(texte, ref)
        elif t == 'pneus':
            lot = pneus(texte, ref)
        else:
            lot = un_rapport(texte, ref, t)
        auteur_net = '' if auteur.strip().startswith('+') else re.sub(r'\b(Ls|LS|Flotte|LOGISTIC|Citerne)\b', '', auteur).strip()
        for k, r in enumerate(lot):
            if re.search(r'CAMION|MANQUE|PANNE|DESCRIPTION|RENTR|NON RENSEIGN', maj(r.get('chauffeur', ''))):
                r['chauffeur'] = ''
            r['id'] = ident(quand.isoformat(), auteur, k, r['plaque'])
            r['message'] = quand.strftime('%Y-%m-%dT%H:%M')
            r['auteur'] = auteur_net[:40]
            recs.append(r)
    # même rapport envoyé deux fois (même jour, même camion, même sorte, même texte) : gardé une fois
    vus, uniques = set(), []
    for r in recs:
        cle = (r['sorte'], r['date'], re.sub(r'[^A-Z0-9]', '', r['plaque'].upper()), (r['travaux'] or r['panne'])[:80])
        if cle in vus:
            continue
        vus.add(cle)
        uniques.append(r)
    dates = sorted(r['date'] for r in uniques)
    res = {'source': 'Groupe WhatsApp de la Maintenance', 'du': dates[0] if dates else '', 'au': dates[-1] if dates else '',
           'rapports': uniques}
    json.dump(res, open(sortie, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    from collections import Counter
    print(len(uniques), 'interventions et pannes', Counter(r['sorte'] for r in uniques))
    print('du', res['du'], 'au', res['au'])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
