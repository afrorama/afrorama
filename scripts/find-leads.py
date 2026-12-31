#!/usr/bin/env python3
"""
Afrorama — find outreach leads.

Lists organisations whose jobs we scraped recently but who have never paid
for a listing: they are hiring in Africa right now and already know the
roles they need, so they are the warmest people to ask to post with us.

Reads only public listing columns with the public (publishable) key, so it
needs no secrets. Run:

    python3 scripts/find-leads.py            # last 7 days, top 25
    python3 scripts/find-leads.py --days 14 --top 40

Writes leads/leads-YYYY-MM-DD.csv and prints a summary.
"""
import argparse, csv, datetime as dt, json, os, re, sys, urllib.parse, urllib.request
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://vqchwioyhyiuunpyildz.supabase.co/rest/v1/listings'

# Sources whose organisations hire through their own big systems and will
# not pay $29 for a listing.
SKIP_SOURCES = {
    'UNV', 'UNDP', 'African Union', 'African Development Bank', 'AFD',
    'Expertise France', 'France Volontaires', 'Direct',
}
# Same idea for big names that arrive through ReliefWeb or an ATS.
SKIP_ORG = re.compile(
    r'\b(UN|UNICEF|UNHCR|UNFPA|UNOPS|UNEP|UNESCO|WFP|WHO|FAO|IOM|ILO|OCHA|'
    r'United Nations|World Bank|World Food Programme|World Health|'
    r'International Organization for Migration|European Union|'
    r'African Development Bank|African Union)\b', re.I)


def anon_key():
    with open(os.path.join(ROOT, 'js', 'supabase.js')) as f:
        m = re.search(r"SUPABASE_ANON_KEY\s*=\s*'([^']+)'", f.read())
    if not m:
        sys.exit('Could not find SUPABASE_ANON_KEY in js/supabase.js')
    return m.group(1)


def fetch(params, key):
    rows, offset = [], 0
    while True:
        q = urllib.parse.urlencode({**params, 'limit': 1000, 'offset': offset})
        req = urllib.request.Request(f'{API}?{q}', headers={'apikey': key})
        with urllib.request.urlopen(req, timeout=60) as r:
            page = json.load(r)
        rows += page
        if len(page) < 1000:
            return rows
        offset += 1000


def norm(name):
    return re.sub(r'[^a-z0-9]', '', (name or '').lower())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--days', type=int, default=7)
    ap.add_argument('--top', type=int, default=25)
    args = ap.parse_args()

    key = anon_key()
    since = (dt.date.today() - dt.timedelta(days=args.days)).isoformat()
    cols = 'title,organisation,org_domain,source,country,sector,apply_url,deadline,created_at'

    recent = fetch({'select': cols, 'created_at': f'gte.{since}',
                    'paid_listing': 'is.false'}, key)
    paid = fetch({'select': 'organisation', 'paid_listing': 'is.true',
                  'payment_confirmed': 'is.true'}, key)
    customers = {norm(r['organisation']) for r in paid}

    orgs = defaultdict(list)
    for r in recent:
        org = (r.get('organisation') or '').strip()
        if not org or r.get('source') in SKIP_SOURCES or SKIP_ORG.search(org):
            continue
        if norm(org) in customers:
            continue
        orgs[org].append(r)

    # More open roles = hires often = most likely to pay to reach more people.
    ranked = sorted(orgs.items(), key=lambda kv: (-len(kv[1]), kv[0].lower()))[:args.top]

    out_dir = os.path.join(ROOT, 'leads')
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, f'leads-{dt.date.today().isoformat()}.csv')
    with open(path, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['organisation', 'website', 'open_roles', 'countries', 'sectors',
                    'example_role', 'example_apply_url', 'source'])
        for org, rows in ranked:
            domain = next((r['org_domain'] for r in rows if r.get('org_domain')), '')
            w.writerow([
                org, domain, len(rows),
                ', '.join(sorted({r['country'] for r in rows if r.get('country')})),
                ', '.join(sorted({r['sector'] for r in rows if r.get('sector')})),
                rows[0]['title'], rows[0].get('apply_url') or '',
                ', '.join(sorted({r['source'] for r in rows if r.get('source')})),
            ])

    print(f'{len(recent)} unpaid listings since {since}; '
          f'{len(orgs)} candidate organisations after filters; '
          f'top {len(ranked)} written to {os.path.relpath(path, ROOT)}')
    for org, rows in ranked:
        print(f'  {len(rows):>3}  {org}  ({rows[0]["title"]})')


if __name__ == '__main__':
    main()
