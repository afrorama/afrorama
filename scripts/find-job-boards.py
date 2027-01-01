#!/usr/bin/env python3
"""
afrorama: find which organisations have a job board our scrapers can read.

Give it a CSV with an "organisation" column (for example
data/iati-organisations.csv). For each name it tries a few likely board
names on the public job feeds of Greenhouse, Workable, BambooHR,
SmartRecruiters, Recruitee, Breezy and Lever, keeps a match only when the
board's own company name matches, and counts how many of its open roles
are in Africa.

Uses only public job feeds (the same ones job seekers' browsers load), one
polite request at a time per organisation. Run:

    python3 scripts/find-job-boards.py data/iati-organisations.csv
    python3 scripts/find-job-boards.py data/iati-organisations.csv --only-africa-hq

Writes data/job-boards-found.csv.
"""
import csv, json, re, sys, time, difflib, unicodedata, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor, as_completed

UA = {'User-Agent': 'Mozilla/5.0 (compatible; afrorama-research/1.0; +https://www.afrorama.org)', 'Accept': 'application/json'}

AFRICA = re.compile(r'\b(' + '|'.join([
    'africa', 'afrique', 'algeria', 'angola', 'benin', 'botswana', 'burkina', 'burundi', 'cabo verde', 'cape verde',
    'cameroon', 'central african', 'chad', 'comoros', 'congo', 'drc', "c[oô]te d.ivoire", 'ivory coast', 'djibouti',
    'egypt', 'equatorial guinea', 'eritrea', 'eswatini', 'swaziland', 'ethiopia', 'gabon', 'gambia', 'ghana', 'guinea',
    'kenya', 'lesotho', 'liberia', 'libya', 'madagascar', 'malawi', 'mali', 'mauritania', 'mauritius', 'morocco',
    'mozambique', 'namibia', 'niger', 'nigeria', 'rwanda', 'sao tome', 'senegal', 'seychelles', 'sierra leone',
    'somalia', 'somaliland', 'south sudan', 'sudan', 'tanzania', 'togo', 'tunisia', 'uganda', 'zambia', 'zimbabwe',
    'sahel', 'nairobi', 'mombasa', 'kisumu', 'lagos', 'abuja', 'accra', 'kumasi', 'kampala', 'gulu', 'kigali',
    'addis ababa', 'dakar', 'juba', 'johannesburg', 'cape town', 'durban', 'pretoria', 'dar es salaam', 'arusha',
    'dodoma', 'lusaka', 'harare', 'maputo', 'kinshasa', 'goma', 'bukavu', 'bamako', 'ouagadougou', 'niamey',
    'abidjan', 'freetown', 'monrovia', 'mogadishu', 'hargeisa', 'khartoum', 'port sudan', 'lilongwe', 'blantyre',
    'gaborone', 'windhoek', 'antananarivo', 'cairo', 'tunis', 'rabat', 'casablanca', 'bangui', "n.?djamena",
    'yaound[eé]', 'douala', 'conakry', 'lom[eé]', 'cotonou', 'bujumbura', 'maiduguri', 'cox',
]) + r')\b', re.I)
AFRICA_CODES = set('DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW'.split())
STOP = {'the', 'of', 'for', 'and', 'in', 'a', 'an', 'international', 'foundation', 'inc', 'ltd', 'limited', 'llc',
        'org', 'organisation', 'organization', 'trust', 'vzw', 'gmbh', 'ev', 'e', 'v', 'asbl', 'association', 'fund'}


def ascii_lower(s):
    return unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()


def slugs(name):
    """A few likely job board names for an organisation."""
    n = ascii_lower(re.sub(r'\(.*?\)', ' ', name))
    words = re.findall(r'[a-z0-9]+', n)
    core = [w for w in words if w not in STOP] or words
    out = []
    for cand in (''.join(words), ''.join(core), '-'.join(core), re.findall(r'\(([A-Za-z0-9]{2,10})\)', name) and
                 ascii_lower(re.findall(r'\(([A-Za-z0-9]{2,10})\)', name)[0]), ''.join(w[0] for w in core) if len(core) >= 3 else None):
        if cand and 3 <= len(cand) <= 40 and cand not in out:
            out.append(cand)
    return out[:4]


def same_org(a, b):
    na, nb = re.sub(r'[^a-z0-9]', '', ascii_lower(a)), re.sub(r'[^a-z0-9]', '', ascii_lower(b))
    if not na or not nb:
        return False
    return na in nb or nb in na or difflib.SequenceMatcher(None, na, nb).ratio() >= 0.72


class NoRedirect(urllib.request.HTTPRedirectHandler):
    # Unknown BambooHR names redirect to a slow login page: treat as "no board"
    def redirect_request(self, *a, **k):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def get(url, timeout=8):
    try:
        with OPENER.open(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
            if r.status != 200:
                return None
            body = r.read(3_000_000)
            return json.loads(body)
    except (urllib.error.URLError, urllib.error.HTTPError, ValueError, TimeoutError, OSError):
        return None


def is_africa(text, code=''):
    return (code or '').upper() in AFRICA_CODES or bool(AFRICA.search(text or ''))


# Each checker returns (board name, [location texts]) or None
def greenhouse(s):
    b = get(f'https://boards-api.greenhouse.io/v1/boards/{s}')
    if not b or not b.get('name'):
        return None
    j = get(f'https://boards-api.greenhouse.io/v1/boards/{s}/jobs') or {}
    return b['name'], [(x.get('location') or {}).get('name', '') + ' ' + x.get('title', '') for x in j.get('jobs', [])], []


def workable(s):
    d = get(f'https://apply.workable.com/api/v1/widget/accounts/{s}')
    if not d or not d.get('name'):
        return None
    jobs = d.get('jobs', [])
    return d['name'], [f"{x.get('city', '')} {x.get('country', '')} {x.get('title', '')}" for x in jobs], [x.get('country_code', '') or x.get('code', '') for x in jobs]


def bamboohr(s):
    d = get(f'https://{s}.bamboohr.com/careers/list')
    if not d or 'result' not in d:
        return None
    meta = get(f'https://{s}.bamboohr.com/careers/company-info') or {}
    name = (meta.get('result') or {}).get('name') or s
    return name, [f"{(x.get('location') or {}).get('city') or ''} {(x.get('location') or {}).get('state') or ''} {(x.get('atsLocation') or {}).get('country') or ''} {x.get('jobOpeningName', '')}" for x in d['result']], []


def smartrecruiters(s):
    d = get(f'https://api.smartrecruiters.com/v1/companies/{s}/postings?limit=100')
    if not d or not d.get('content'):
        return None
    name = d['content'][0].get('company', {}).get('name', '')
    return name, [f"{(x.get('location') or {}).get('city', '')} {(x.get('location') or {}).get('country', '')} {x.get('name', '')}" for x in d['content']], [(x.get('location') or {}).get('country', '') for x in d['content']]


def recruitee(s):
    d = get(f'https://{s}.recruitee.com/api/offers/')
    if not d or 'offers' not in d:
        return None
    name = (d['offers'][0].get('company_name') if d['offers'] else '') or s
    return name, [f"{x.get('location', '')} {x.get('country', '')} {x.get('title', '')}" for x in d['offers']], [x.get('country_code', '') for x in d['offers']]


def breezy(s):
    d = get(f'https://{s}.breezy.hr/json')
    if not isinstance(d, list):
        return None
    name = (d[0].get('company') or {}).get('name', '') if d else s
    return name, [f"{(x.get('location') or {}).get('name', '')} {x.get('name', '')}" for x in d], []


def lever(s):
    d = get(f'https://api.lever.co/v0/postings/{s}?mode=json')
    if not isinstance(d, list):
        return None
    return s, [f"{(x.get('categories') or {}).get('location', '')} {x.get('text', '')}" for x in d], []


SYSTEMS = [('Greenhouse', greenhouse), ('Workable', workable), ('BambooHR', bamboohr), ('SmartRecruiters', smartrecruiters),
           ('Recruitee', recruitee), ('Breezy', breezy), ('Lever', lever)]


def check(org):
    """Best matching board for an organisation: the one with most roles in Africa."""
    name = org['organisation']
    full = re.sub(r'[^a-z0-9]', '', ascii_lower(re.sub(r'\(.*?\)', ' ', name)))
    best = None
    for s in slugs(name):
        with ThreadPoolExecutor(max_workers=len(SYSTEMS)) as pool:
            results = list(pool.map(lambda sf: (sf[0], sf[1](s)), SYSTEMS))
        for system, r in results:
            if not r:
                continue
            board, texts, codes = r
            # Boards without a company name (BambooHR, Lever) must match the full name exactly
            if not (same_org(board, name) or (board == s and s == full)):
                continue
            if not texts:
                continue  # an empty board is often an old or unused account
            africa = sum(1 for i, t in enumerate(texts) if is_africa(t, codes[i] if i < len(codes) else ''))
            hit = {**org, 'system': system, 'board': s, 'board_name': board, 'open_roles': len(texts), 'roles_in_africa': africa}
            if not best or (africa, len(texts)) > (best['roles_in_africa'], best['open_roles']):
                best = hit
        if best and best['roles_in_africa']:
            break
    return best


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else 'data/iati-organisations.csv'
    rows = list(csv.DictReader(open(src, encoding='utf-8-sig')))
    if '--only-africa-hq' in sys.argv:
        rows = [r for r in rows if r.get('hq_in_africa') == 'yes']
    print(f'Checking {len(rows)} organisations…', flush=True)
    found, done = [], 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        for f in as_completed([pool.submit(check, r) for r in rows]):
            done += 1
            res = f.result()
            if res:
                found.append(res)
                print(f"  {res['system']:15} {res['organisation'][:50]:50} {res['open_roles']:4} roles, {res['roles_in_africa']} in Africa", flush=True)
            if done % 100 == 0:
                print(f'… {done}/{len(rows)} checked, {len(found)} boards found', flush=True)
    found.sort(key=lambda r: (-int(r['roles_in_africa']), -int(r['open_roles'])))
    out = next((a for a in sys.argv[2:] if a.endswith('.csv')), 'data/job-boards-found.csv')
    if found:
        with open(out, 'w', newline='', encoding='utf-8-sig') as fh:
            w = csv.DictWriter(fh, fieldnames=list(found[0]))
            w.writeheader()
            w.writerows(found)
    print(f'Done: {len(found)} job boards found, {sum(1 for r in found if int(r["roles_in_africa"]) > 0)} with roles in Africa. Saved {out}')


if __name__ == '__main__':
    main()
