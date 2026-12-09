import json, sys
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
sys.path.insert(0, sys.argv[1]); from suggest import S as SUG
rows = json.load(open(sys.argv[1] + '/fgi.json', encoding='utf-8'))
OUT = sys.argv[2]

AUD = {'house_owner':'RH Owner / Operator / Staff','peer_support':'Peer Support Professional','community':'Community Member / Ally',
       'criminal_justice':'Criminal Justice Professional','clinical':'Clinical Professional','medical':'Medical Professional','workforce':'Workforce Professional'}
TOP = {'establishing_rh':'Establishing an RH','rh_management':'RH Management & Staff','operations':'RH Operations & Best Practices',
       'recovery_support':'Recovery Support Services','workforce':'Workforce','research':'Research / Data / Recovery Economic Calculator',
       'reentry':'Re-entry / Criminal Justice','funding':'Funding','self_care':'Safety, Security & Self-care','mental_health':'Co-Occurring Mental Health',
       'recovery_ecosystems':'Recovery Ecosystems'}
OTHER = {'social_model':'Social Model of Recovery','rhoar_model':'RHOAR Model','recovery_ky_model':'Recovery KY Model',
         'rh_policies':'RH Policies & Procedures','hud':'HUD','fgi_services':'FGI Services'}
TYPE = {'course':'Course/Training','toolkit':'Learning Brief','guidebook':'R.H. Guide/Handbook & Templates','handbook':'Cert. Documents',
        'webinar':'Webinar','newsletter':'Newsletter','video':'Video','podcast':'Podcast','paper':'Publications & Papers',
        'infographic':'Infographic','success_story':'Success Story'}
SECTIONS = [('course','Courses / Training'),('webinar','Webinars'),('podcast','Podcast'),('toolkit','Learning Briefs'),
            ('guidebook','R.H. Guides / Handbooks & Templates'),('video','Videos'),('newsletter','Newsletters'),
            ('paper','Publications & Papers'),('infographic','Infographics'),('success_story','Success Stories')]
AUD_ORDER = list(AUD); TOP_ORDER = list(TOP)

LIVE = PatternFill('solid', fgColor='E2EFDA')   # on the site today
SUGG = PatternFill('solid', fgColor='FFF2CC')   # my suggestion
hdr_font = Font(bold=True); sec_font = Font(name='Aptos Display', size=14)
wrap = Alignment(wrap_text=True, vertical='top')

def setup(ws, last_header='notes'):
    heads = ['ID#','NAME','i want to learn about','I am a','Type','other tags', last_header]
    for i,h in enumerate(heads,1):
        c = ws.cell(row=1, column=i, value=h); c.font = hdr_font; c.alignment = Alignment(wrap_text=True)
    for col,w in zip('ABCDEFG',[8.75,51.875,32.875,25,17.5,40.125,44]): ws.column_dimensions[col].width = w
    ws.freeze_panes = 'A2'
    # Jennifer's sheet kept its dropdown lists on the header cells; same here, with the FGI vocabulary.
    for ref, vals in (('C1', list(TOP.values())), ('D1', list(AUD.values())), ('E1', ['NAADAC CE'] + sorted(set(TYPE.values())))):
        dv = DataValidation(type='list', formula1='"' + ', '.join(vals) + '"', allow_blank=True); ws.add_data_validation(dv); dv.add(ref)

def section(ws, r, title):
    c = ws.cell(row=r, column=2, value=title); c.font = sec_font; return r+1

def put(ws, r, col, values, fill):
    c = ws.cell(row=r, column=col, value='\n'.join(values) if values else None); c.alignment = wrap
    if values: c.fill = fill

wb = Workbook(); ws = wb.active; ws.title = 'FGI'; setup(ws)
live = [x for x in rows if x['published'] and not x['internal']]
hidden = [x for x in rows if not (x['published'] and not x['internal'])]
r = 2; stats = dict(items=0, aud_live=0, aud_sugg=0, top_live=0, top_sugg=0, aud_none=0, top_none=0)
missing = []
for typ, title in SECTIONS:
    group = sorted([x for x in live if x['type']==typ], key=lambda x: x['title'].lower())
    if not group: continue
    r = section(ws, r, title)
    for x in group:
        stats['items'] += 1
        code = x['course_code']; sug = SUG.get(code, (None, None))
        ws.cell(row=r, column=1, value=code).alignment = wrap
        ws.cell(row=r, column=2, value=x['title']).alignment = wrap
        notes = []
        db_t = [t for t in TOP_ORDER if t in (x['topic_tags'] or [])]
        if db_t: put(ws, r, 3, [TOP[t] for t in db_t], LIVE); stats['top_live'] += 1
        elif sug[1]:
            put(ws, r, 3, [TOP[t] for t in TOP_ORDER if t in sug[1]], SUGG); stats['top_sugg'] += 1; notes.append('topics suggested')
        else: stats['top_none'] += 1; missing.append(('topics', code))
        db_a = [t for t in AUD_ORDER if t in (x['audience_tags'] or [])]
        if db_a: put(ws, r, 4, [AUD[t] for t in db_a], LIVE); stats['aud_live'] += 1
        elif sug[0]:
            put(ws, r, 4, [AUD[t] for t in AUD_ORDER if t in sug[0]], SUGG); stats['aud_sugg'] += 1; notes.append('audience suggested')
        else: stats['aud_none'] += 1; missing.append(('audience', code))
        tv = (['NAADAC CE'] if x['is_naadac_ce'] else []) + [TYPE[typ]]
        put(ws, r, 5, tv, LIVE)
        oth_live = [OTHER[t] for t in OTHER if t in (x['topic_tags'] or [])]
        oth_sugg = [OTHER[t] for t in OTHER if sug[1] and t in sug[1] and t not in (x['topic_tags'] or [])]
        if oth_live or oth_sugg:
            c = ws.cell(row=r, column=6, value='\n'.join(oth_live + oth_sugg)); c.alignment = wrap
            c.fill = LIVE if oth_live and not oth_sugg else SUGG
            if oth_sugg: notes.append('other tag suggested')
        if notes: ws.cell(row=r, column=7, value='; '.join(notes)).alignment = wrap
        r += 1
    r += 1

ws2 = wb.create_sheet('Not in library'); setup(ws2, last_header='why hidden')
r = 2
r = section(ws2, r, 'Loaded but not visible on the FGI library today')
for x in sorted(hidden, key=lambda x: (x['type'], x['title'].lower())):
    ws2.cell(row=r, column=1, value=x['course_code']); ws2.cell(row=r, column=2, value=x['title']).alignment = wrap
    put(ws2, r, 5, [TYPE.get(x['type'], x['type'])], LIVE)
    ws2.cell(row=r, column=7, value='internal (staff only)' if x['internal'] else 'unpublished')
    r += 1

rm = wb.create_sheet('Read me', 0)
rm.column_dimensions['A'].width = 34; rm.column_dimensions['B'].width = 90
lines = [
 ('FGI item filter - tag crosswalk', None),
 ('Built', '9-5-26 from the live site database, same columns as the Colorado / SCARR crosswalk.'),
 ('', ''),
 ('Sheet "FGI"', f"{stats['items']} items visible on the FGI library, grouped by resource type. Column A is the site ID (the code shown on each card). The upload is keyed on it, so please do not change it."),
 ('Sheet "Not in library"', f"{len(hidden)} loaded items that are hidden today (unpublished drafts or staff-only newsletters). IDs included in case you want any of them tagged or published."),
 ('', ''),
 ('Green cell', 'What is on the site right now. Edit freely. Whatever is in the sheet when you send it back is what gets uploaded.'),
 ('Yellow cell', 'Best guess from Jason / Claude. Nothing is on the site yet for that column. Please review; blank the cell to leave the item untagged.'),
 ('Blank cell', 'No tag on the site and no suggestion.'),
 ('', ''),
 ('i want to learn about', 'Use the labels from the FGI filter bar, one per line: ' + ' | '.join(TOP.values())),
 ('I am a', 'One per line: ' + ' | '.join(AUD.values())),
 ('Type', 'Informational. The resource type is set when the item is loaded. "NAADAC CE" is listed first when the course carries CE hours.'),
 ('other tags', 'Topics that live outside "I want to learn about" on the FGI site: ' + ' | '.join(OTHER.values()) + '. Social Model / RHOAR / Recovery KY are the "Recovery House Models" filter; the rest are stored but not filterable today.'),
 ('', ''),
 ('Counts', f"Topics: {stats['top_live']} already on site, {stats['top_sugg']} suggested, {stats['top_none']} blank.  Audience: {stats['aud_live']} on site, {stats['aud_sugg']} suggested, {stats['aud_none']} blank."),
]
for i,(k,v) in enumerate(lines,1):
    a_ = rm.cell(row=i, column=1, value=k); a_.font = Font(bold=True, size=14 if i==1 else 11)
    b_ = rm.cell(row=i, column=2, value=v); b_.alignment = Alignment(wrap_text=True, vertical='top')
    if k == 'Green cell': a_.fill = LIVE
    if k == 'Yellow cell': a_.fill = SUGG
wb.save(OUT)
print(stats, 'hidden', len(hidden)); print('missing', missing)
unknown = [k for k in SUG if k not in {x['course_code'] for x in live}]; print('suggest keys not in live set:', unknown)
