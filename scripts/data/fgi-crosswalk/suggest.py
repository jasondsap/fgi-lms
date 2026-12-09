# Best-guess audience/topic tags for FGI items that have none on the site.
# Keys: A = audience, T = topic (using the DB tag values from types/index.ts).
# HO house_owner, PS peer_support, CM community, CJ criminal_justice, CL clinical, MD medical, WF workforce
A = dict(HO='house_owner', PS='peer_support', CM='community', CJ='criminal_justice',
         CL='clinical', MD='medical', WF='workforce')
T = dict(EST='establishing_rh', MGT='rh_management', OPS='operations', RSS='recovery_support',
         SM='social_model', RE='reentry', WF='workforce', FUND='funding', RES='research',
         MH='mental_health', SC='self_care', ECO='recovery_ecosystems', KY='recovery_ky_model',
         RHOAR='rhoar_model', POL='rh_policies', HUD='hud', FGI='fgi_services')

def a(*k): return [A[x] for x in k]
def t(*k): return [T[x] for x in k]

# Common bundles
SELF   = (a('PS','HO','CL','CM'),        t('SC'))
SELFMH = (a('PS','HO','CL','CM'),        t('SC','MH'))
JOBS   = (a('WF','PS','CM'),             t('WF','RSS'))
MGR    = (a('HO','PS','WF'),             t('MGT','OPS','SC'))
PM     = (a('HO'),                       t('EST','MGT','OPS'))
DEV    = (a('HO','CM'),                  t('EST','FUND'))
OPSHO  = (a('HO','PS','CL'),             t('OPS','MGT'))
JUST   = (a('CJ','HO','CL','PS'),        t('RE'))
PAPER  = (a('CL','HO','CM'),             t('RES'))
STORY  = (a('CM','HO','PS'),             t('ECO','EST'))
NEWSA  = a('HO','PS','CM','CL')

S = {
  # ---- courses ----
  'vz4253': SELF, 'fp5484': SELFMH, 'tq3497': SELFMH, 'if0974': SELF,
  'vf3973': (a('HO','WF'), t('MGT','OPS')),
  'jh4502': (a('CM','HO','PS'), t('ECO','RSS','EST')),
  'qy7671': (a('HO','PS','CM','CL'), t('EST','OPS','SM','KY')),
  'rb2515': (a('PS','CM','HO','CL'), t('RSS')),
  'lu4113': JOBS,
  'wj9134': (a('PS','HO'), t('MGT','OPS','SM','RSS')),
  'rk4244': (a('HO','CM'), t('FUND','EST')),
  'yl0874': JOBS,
  'ly6502': JOBS,
  'oy0216': (a('WF','CM','HO'), t('WF','RSS','ECO')),
  'wu6271': JOBS,
  'mo9355': (a('HO'), t('MGT','OPS','SC')),
  'dz5467': (a('HO','PS','WF'), t('MGT','OPS')),
  'ng9825': (a('HO','CL','PS'), t('OPS','RSS')),
  'hj4686': SELFMH,
  'ox0094': JOBS,
  'td0081': (a('HO','PS'), t('OPS','MGT','RSS')),
  'zj4084': JOBS,
  'ox8634': JOBS,
  'yo8464': SELF,
  'qv7331': SELFMH,
  'dg2512': (a('PS','HO','CL','CM'), None),          # topic already on site
  'pu6159': (a('HO','CM'), t('FUND','EST','HUD')),
  'xl2760': JOBS,
  'ou2498': (a('HO','CM'), t('EST','ECO')),
  'xj2313': JUST, 'lz2449': JUST,
  'cz1916': (a('CJ','HO','CL','PS'), None),          # topic already on site
  'gu1943': MGR,
  'cz0683': (a('HO','PS','CL'), t('OPS','MGT','RSS')),
  'ee4698': (a('HO','CJ','PS'), t('RE','EST','OPS')),
  'tw2401': (a('CM','HO','PS','CL'), t('ECO','RSS')),
  'bd8764': (a('CL','PS','HO','CM'), t('RSS','ECO','RES')),
  'kr4582': (a('CM','HO','PS'), t('ECO','RSS')),
  'ed0607': (a('HO','PS'), t('OPS','MGT','RSS')),
  'ny6581': (a('HO','PS'), t('OPS','MGT','RSS')),
  'pd0578': (a('CM','MD','CJ','PS'), t('ECO','RSS')),
  'eo2588': PM, 'lr9829': PM, 'ty8241': PM, 'rh5860': PM, 'bv1106': PM, 'yt3231': PM,
  'od7194': (a('HO','PS','CM','CL'), t('SM','KY','EST')),
  'vh4215': (a('HO','CL','CM'), t('RES','EST','RSS')),
  'xh4801': (a('HO','PS'), t('MGT','OPS','SC')),
  'oz8569': (a('WF','PS','HO'), t('WF','SC')),
  'cr0067': (a('PS','CM','HO','CL'), t('RSS')),
  'xg7845': (a('PS','WF','HO'), t('SC','WF')),
  'pz8497': SELFMH,
  'dd1472': (a('PS','HO','CL'), t('MH','SC','RSS')),
  'lu8989': SELF,
  'gz0835': (a('HO','PS','WF'), t('MGT','OPS')),
  'kp9481': (a('HO','WF'), t('MGT','OPS')),
  'lm0862': (a('HO','PS','CL'), t('OPS','MGT','MH','RSS')),
  'fa9576': OPSHO, 'xu5952': OPSHO,
  'ri0410': (a('HO','PS','WF'), t('MGT','SC')),
  'kb8124': JOBS,
  'sy7760': (a('PS','CM'), t('RSS','WF')),
  'bg0134': (None, t('EST','FUND','OPS')),            # audience on site; add filterable topics
  'ih0135': (None, t('EST','OPS','FUND')),
  'xj2313': JUST,
  # ---- learning briefs (toolkits) ----
  'da3214': (a('HO','PS'), t('MGT','OPS','SM')),
  'en2580': (a('HO'), t('MGT','OPS')),
  'df5294': (a('HO','CM'), t('EST','ECO')),
  'be5018': (a('HO','CM'), t('EST')),
  'mb5392': (a('HO'), t('MGT','EST')),
  'cg6312': (a('HO'), t('MGT','EST')),
  'fe9804': (a('HO'), t('MGT','EST','FUND')),
  'id8236': (a('HO','CM'), t('EST','OPS')),
  'on8630': (a('HO','CM'), t('EST')),
  'ob4499': (a('HO'), t('FUND','EST','HUD')),
  'ia0403': (a('HO'), t('FUND','EST','HUD')),
  'nk8444': (a('HO'), t('OPS','MGT','FUND')),
  'od7260': (a('HO','CL','MD'), t('OPS','MGT')),
  'sa2694': (a('CM','MD','CJ','PS'), t('ECO','RSS')),
  'cg9469': (a('PS','CM'), t('SC','RSS')),
  # ---- webinars ----
  'ah2892': (a('HO','CM'), t('FUND','ECO')),
  'eg5464': (a('HO','CL','PS'), t('MH','RSS')),
  'hi6633': (a('CJ','CM','HO'), t('RE','ECO')),
  'fi9273': (a('HO','PS','WF','CL'), t('MGT','OPS','SC')),
  'ka1270': (a('HO'), t('FUND','OPS')),
  'hm1619': (a('CL','PS','HO','MD'), t('MH','RSS')),
  'cd3098': (a('HO','CL','PS'), t('RSS','EST','OPS')),
  'gp7574': (a('HO','PS','CM'), t('WF','ECO','SC')),
  'pm0693': (a('HO','CM','PS'), t('SM','KY','ECO')),
  'hf1474': (a('PS','CL','HO'), t('MH','SC')),
  'pm0614': (a('CM','HO','PS','CL'), t('RSS','ECO','RES')),
  'lg4415': (a('HO','PS','CL'), t('MGT','OPS','MH')),
  # ---- newsletters (topics already on site; audiences suggested) ----
  'dj2668': (a('PS','CM','HO'), None), 'ah7116': (NEWSA, None), 'mi2616': (a('HO','PS','CL'), None),
  'lp2261': (a('HO','CM','PS'), t('RSS','ECO')), 'ok3886': (a('HO','CL','PS'), None), 'je3546': (a('CL','MD','HO','PS'), None),
  'bp7735': (NEWSA, None), 'gp7069': (a('HO','CL','PS'), None), 'jo0163': (a('HO','CM'), None),
  'fi1603': (a('PS','CL','HO'), None), 'mc3798': (a('HO','PS'), None), 'ib4236': (a('HO','CM'), None),
  'dj4360': (a('HO','PS','CM'), None), 'la7500': (a('CJ','CM','HO'), None), 'gi5591': (a('CM','PS','HO'), None),
  'gd7443': (a('HO','PS','WF'), None),
  # ---- podcasts (topics on site) ----
  'me6670': (NEWSA, None), 'cj6310': (NEWSA, None), 'dp2304': (NEWSA, None),
  'mn1948': (NEWSA, None), 'fh2312': (NEWSA, None),
  # ---- papers ----
  'em5094': (a('HO','CM','CL'), t('RES','FUND')),
  'kg9868': (a('CM','CL','HO'), t('RES','ECO')),
  'mi7648': (a('HO','CL'), t('RES','OPS')),
  'kj8939': (a('MD','CL'), t('RES')),
  'fd1804': (a('CL','HO'), t('RES','RSS')),
  'fp7010': (a('HO','CL'), t('RES','OPS')),
  'gi7300': (a('CM','CL','HO'), t('RES','ECO')),
  'ch6964': (a('HO','CM'), t('RES','FUND')),
  'pd2400': (a('CL','HO'), t('RES','OPS')),
  'fe9247': (a('HO','CL'), t('RES','OPS')),
  'kl5178': (a('HO','CL'), t('RES')),
  'lj4885': (a('CM','CL'), t('RES','FUND')),
  'aa3297': (a('HO','CL'), t('RES','OPS')),
  'im4416': (a('CL','HO'), t('RES','SM')),
  'pl2403': (a('CL','CM','HO'), t('RES','RSS')),
  'tj8148': (a('HO','PS','CL','CJ'), t('RES','SC','RSS')),
  'km9510': (a('CM','HO','CL'), t('RES','FUND')),
  'ed0885': (a('HO','CM'), t('RES','FUND','OPS')),
  # ---- infographics ----
  'ka8063': (NEWSA, t('ECO')),
  'ip4848': (NEWSA, t('SM','ECO')),
  # ---- success stories ----
  'ek3342': STORY, 'mf4526': STORY, 'bd5415': (a('CM','MD','CL'), t('ECO','RSS')),
  'be2612': (a('CM','HO','WF','PS'), t('WF','ECO')), 'nl4389': STORY, 'ep4920': STORY,
  'ge0018': (a('CM','PS','HO'), t('WF','ECO')), 'jl8700': STORY, 'po0081': (a('CM','PS'), t('RSS','ECO')),
  'bk8678': (a('CM','PS','HO'), t('RSS','ECO')), 'nf2549': (a('CM','PS'), t('RSS','ECO')),
  'fh9535': STORY, 'ki9157': STORY, 'al1580': STORY,
  # ---- guidebooks ----
  'nc1725': (a('HO'), t('EST','MGT','OPS')),
  'ck5749': (a('HO','CM'), t('EST','ECO')),
}
