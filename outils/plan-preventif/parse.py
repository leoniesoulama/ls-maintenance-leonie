import re
def num(s): return int(s.replace(" ","").replace("\u202f","").replace("\xa0",""))
UNIT=r"(\d[\d \u202f\xa0]*\d|\d+)"
def parse_simple(t):
    """Interval of one simple text: returns dict km/h/jours (smallest of each), or None."""
    s=t.lower()
    d={}
    def put(k,v):
        if v and (k not in d or v<d[k]): d[k]=v
    # ranges a-b km / a à b km -> smallest
    for m in re.finditer(UNIT+r"\s*(?:-|à)\s*"+UNIT+r"\s*(km|h)\b",s): put(m.group(3),num(m.group(1)))
    for m in re.finditer(r"(\d+)\s*-\s*(\d[\d ]*\d)\s*(km|h)\b",s):
        a,b=m.group(1),num(m.group(2)); 
        # "40-60 000 km" -> 40 000
        if len(a)<=3 and b>=1000: put(m.group(3), int(a)*1000)
    for m in re.finditer(UNIT+r"\s*(km|h)\b",s): put(m.group(2),num(m.group(1)))
    if re.search(r"chaque jour|\(chaque jour\)|à l'œil",s): put("jours",1)
    if re.search(r"chaque semaine|hebdo",s): put("jours",7)
    m=re.search(r"(\d+)\s*semaines?",s); 
    if m: put("jours",7*int(m.group(1)))
    if re.search(r"chaque mois|\bmensuel",s): put("jours",30)
    if re.search(r"chaque trimestre",s): put("jours",90)
    for m in re.finditer(r"(\d+)\s*mois",s): put("jours",30*int(m.group(1)))
    for m in re.finditer(r"(\d+)\s*ans?\b",s): put("jours",365*int(m.group(1)))
    if re.search(r"\b1 an\b|un an",s): put("jours",365)
    return d or None
