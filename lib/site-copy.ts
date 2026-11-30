// =============================================================================
// Editable wording — the registration pop-up, the welcome pop-up and the
// welcome email, one version per surface (Jennifer, 11-27-26: "all admins need
// access to see, update, change all pop-ups and registration information").
//
// PURE module (client-safe, no server imports): the shapes, the built-in
// wording, and the cleaner every write and every read goes through. Storage
// is lib/site-copy-db.ts; the editor is /<portal>/admin/messages.
//
// The built-in wording below is what shipped before this existed (9-1-26
// welcome cards, 8-21-26 registration lead-in, Jennifer's 9-4-26 welcome
// emails). A surface with no saved row uses it, so nothing changes until an
// admin edits something.
// =============================================================================
import { STATE_PORTALS, type StatePortal } from '@/lib/state-portals';

export const COPY_SURFACES = ['fgi', 'colorado', 'scarr'] as const;
export type CopySurface = (typeof COPY_SURFACES)[number];

export function asCopySurface(v: string | null | undefined): CopySurface {
  return (COPY_SURFACES as readonly string[]).includes(v ?? '') ? (v as CopySurface) : 'fgi';
}

/** The lead-in at the top of the registration form. */
export interface RegistrationCopy {
  title: string;
  intro: string;
}

/** One card of the welcome pop-up. Empty strings / lists simply don't render. */
export interface WelcomeCard {
  title: string;
  intro: string;
  bullets: string[];
  outro: string;
}

/** The one-time welcome pop-up shown after a person's first sign-in. */
export interface WelcomePopupCopy {
  cards: WelcomeCard[];
}

/**
 * The welcome email. "Hi <first name>," and the three section headings
 * (Your Direct Link / Navigate Your Resources / Need Help?) are fixed, and
 * the direct link is always the surface's own address.
 */
export interface WelcomeEmailCopy {
  subject: string;
  /** The line under the greeting — "Welcome!". */
  heading: string;
  /** The paragraph before the tips. */
  opening: string;
  /** Bullets under "Navigate Your Resources". */
  tips: string[];
  /** The paragraph under "Need Help?". Email addresses in it become links. */
  help: string;
  /** The closing line. */
  signoff: string;
}

export interface SiteCopy {
  registration: RegistrationCopy;
  welcome: WelcomePopupCopy;
  welcome_email: WelcomeEmailCopy;
}
export type CopyKey = keyof SiteCopy;
export const COPY_KEYS: CopyKey[] = ['registration', 'welcome', 'welcome_email'];

export const COPY_LABELS: Record<CopyKey, { title: string; when: string }> = {
  registration: {
    title: 'Registration pop-up',
    when: 'The lead-in at the top of the Create Account form.',
  },
  welcome: {
    title: 'Welcome pop-up',
    when: 'Shown once, right after a person’s first sign-in.',
  },
  welcome_email: {
    title: 'Welcome email',
    when: 'Sent to every new account when it is created.',
  },
};

// -----------------------------------------------------------------------------
// Built-in wording
// -----------------------------------------------------------------------------

const DEFAULT_REGISTRATION: RegistrationCopy = {
  title: 'Tell Us a Little About Yourself',
  intro: 'This helps us understand our community so we can keep improving the '
    + 'Learning Resource Center. All fields are required.',
};

const DEFAULT_WELCOME: WelcomePopupCopy = {
  cards: [
    {
      title: 'Welcome to the New Learning Resource Center!',
      intro: 'The new & improved Learning Resource Center is open! Courses, webinars, '
        + 'podcasts, learning briefs, and a full library of recovery ecosystem '
        + 'resources — all in one place, ready whenever you are.',
      bullets: [],
      outro: 'We’re adding new features and content in the weeks ahead, so check '
        + 'back often. We’re excited you’re here — happy exploring!',
    },
    {
      title: 'Find What You Need',
      intro: '',
      bullets: [
        'Browse the Library and use the filters to narrow by who you are or what you want to learn about.',
        'Search understands related terms — type what you mean and it will find it.',
        'Not sure where to start? Click Ask Fletch in the bottom corner, describe what you’re working on, and get personal recommendations.',
      ],
      outro: '',
    },
    {
      title: 'Track Your Learning',
      intro: '',
      bullets: [
        'Course progress saves automatically — leave anytime and pick up right where you stopped.',
        'Complete every item in a course to earn your Certificate of Completion; look for the NAADAC CE badge for CE credit.',
        'Find your progress, favorites, and CE transcript under My Resources in the account menu.',
        'Questions? Click the ? in the header anytime.',
      ],
      outro: '',
    },
  ],
};

const COMMON_TIPS = [
  'Use filters or keyword search to quickly find what you need',
  'Ask Fletch for personalized guidance on any topic',
  'Track and manage all your resources in your profile circle (top right)',
];

const helpText = (contactLabel: string) =>
  `If you have questions or run into any issues, click the “${contactLabel}” button. `
  + 'Our support team is here to help. If you’re not in the LRC and need support, email LC@fletchergroup.org.';

function portalFor(surface: CopySurface): StatePortal | null {
  return Object.values(STATE_PORTALS).find((p) => p.slug === surface) ?? null;
}

function defaultWelcomeEmail(surface: CopySurface): WelcomeEmailCopy {
  const portal = portalFor(surface);
  if (!portal) {
    return {
      subject: 'Welcome to Fletcher Group’s Learning Resource Center!',
      heading: 'Welcome!',
      opening: "We're excited you joined. Here are a few tips to get you started:",
      tips: COMMON_TIPS,
      help: helpText('Contact Us'),
      signoff: 'Happy Learning & Exploring',
    };
  }
  return {
    subject: `Welcome to ${portal.stateName === 'Colorado' ? 'Colorado' : portal.partner}’s Learning Resource Center!`,
    heading: 'Welcome!',
    opening: `We're excited you joined the ${portal.partnerLong} (${portal.partner}) LRC. `
      + 'Here are a few tips to get you started:',
    tips: [
      `Browse state-specific certification information and curated resources tailored for ${portal.stateName}`,
      'Access the full Fletcher Group LRC library using the "Other Libraries" filter',
      ...COMMON_TIPS,
    ],
    help: helpText('Contact'),
    signoff: 'Happy Learning & Exploring',
  };
}

export function defaultCopy(surface: CopySurface): SiteCopy {
  return {
    registration: DEFAULT_REGISTRATION,
    welcome: DEFAULT_WELCOME,
    welcome_email: defaultWelcomeEmail(surface),
  };
}

/** Where a surface's welcome email points ("Your Direct Link"). No scheme. */
export function surfaceLink(surface: CopySurface): { label: string; path: string } {
  const portal = portalFor(surface);
  return portal ? { label: portal.link, path: `/${portal.slug}` } : { label: 'fgilearn.org', path: '' };
}

// -----------------------------------------------------------------------------
// Cleaning — every save and every read of a stored row goes through here, so
// the components can trust the shape. Plain text only: nothing here is ever
// rendered as HTML without escaping.
// -----------------------------------------------------------------------------

export const COPY_LIMITS = {
  title: 140, paragraph: 900, bullet: 400, bullets: 8, cards: 6, tips: 10, subject: 160, signoff: 160,
} as const;

const text = (v: unknown, max: number): string =>
  (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().slice(0, max);

const list = (v: unknown, maxItems: number, maxLen: number): string[] =>
  (Array.isArray(v) ? v : []).map((x) => text(x, maxLen)).filter(Boolean).slice(0, maxItems);

export type Cleaned<K extends CopyKey> = { ok: true; value: SiteCopy[K] } | { ok: false; error: string };

export function cleanCopy<K extends CopyKey>(key: K, raw: unknown): Cleaned<K> {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const done = (value: SiteCopy[CopyKey]): Cleaned<K> => ({ ok: true, value: value as SiteCopy[K] });
  const fail = (error: string): Cleaned<K> => ({ ok: false, error });

  if (key === 'registration') {
    const value: RegistrationCopy = {
      title: text(r.title, COPY_LIMITS.title),
      intro: text(r.intro, COPY_LIMITS.paragraph),
    };
    if (!value.title) return fail('The registration pop-up needs a heading.');
    return done(value);
  }

  if (key === 'welcome') {
    const cards: WelcomeCard[] = (Array.isArray(r.cards) ? r.cards : []).slice(0, COPY_LIMITS.cards).map((c) => {
      const o = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
      return {
        title: text(o.title, COPY_LIMITS.title),
        intro: text(o.intro, COPY_LIMITS.paragraph),
        bullets: list(o.bullets, COPY_LIMITS.bullets, COPY_LIMITS.bullet),
        outro: text(o.outro, COPY_LIMITS.paragraph),
      };
    });
    if (cards.length === 0) return fail('The welcome pop-up needs at least one card.');
    const untitled = cards.findIndex((c) => !c.title);
    if (untitled >= 0) return fail(`Card ${untitled + 1} needs a heading.`);
    const empty = cards.findIndex((c) => !c.intro && !c.outro && c.bullets.length === 0);
    if (empty >= 0) return fail(`Card ${empty + 1} has a heading but no text.`);
    return done({ cards });
  }

  const value: WelcomeEmailCopy = {
    subject: text(r.subject, COPY_LIMITS.subject).replace(/\n+/g, ' '),
    heading: text(r.heading, COPY_LIMITS.title).replace(/\n+/g, ' '),
    opening: text(r.opening, COPY_LIMITS.paragraph),
    tips: list(r.tips, COPY_LIMITS.tips, COPY_LIMITS.bullet),
    help: text(r.help, COPY_LIMITS.paragraph),
    signoff: text(r.signoff, COPY_LIMITS.signoff).replace(/\n+/g, ' '),
  };
  if (!value.subject) return fail('The welcome email needs a subject line.');
  if (!value.opening) return fail('The welcome email needs an opening paragraph.');
  return done(value);
}

/** A stored row, or the built-in wording when the row is missing or malformed. */
export function resolveCopy<K extends CopyKey>(key: K, stored: unknown, surface: CopySurface): SiteCopy[K] {
  if (stored !== undefined && stored !== null) {
    const cleaned = cleanCopy(key, stored);
    if (cleaned.ok) return cleaned.value;
  }
  return defaultCopy(surface)[key];
}
