// =============================================================================
// Resource query helpers — parameterized for safety against SQL injection
// =============================================================================
// All user-supplied values flow through parameter binding ($1, $2, ...). The
// only strings ever interpolated into SQL text are:
//   • column/clause fragments built from a hardcoded whitelist (the duration map)
//   • placeholder tokens generated from values.length (purely numeric)
// Never user input.
// =============================================================================

import { sql } from './db';
import { getPresignedUrl, getPresignedDownloadUrl } from './s3';
import type {
  Presenter, Resource, ResourceListParams, ResourceListResponse, ResourceMaterial, ResourceType,
} from '@/types';
import { RESOURCE_TYPE_LABELS, DOCUMENT_TYPES, RESOURCE_TYPE_TIERS } from '@/types';

// Jennifer's four-level content hierarchy (8-31-26) as a SQL CASE. Built from
// the hardcoded RESOURCE_TYPE_TIERS map in types/index.ts — type names and
// numbers only, never user input (same rule as DURATION_CLAUSES). ELSE 4 keeps
// any future unmapped type at the bottom rather than breaking the sort.
const TIER_SQL = `(CASE type::text ${Object.entries(RESOURCE_TYPE_TIERS)
  .map(([t, n]) => `WHEN '${t}' THEN ${n}`).join(' ')} ELSE 4 END)`;

// Whitelist of duration keys → SQL fragments. Lookup is by key only;
// fragments are static and never derived from user input.
const DURATION_CLAUSES: Record<string, string> = {
  under_15:   'duration_minutes < 15',
  '16_30':    'duration_minutes BETWEEN 16 AND 30',
  '31_60':    'duration_minutes BETWEEN 31 AND 60',
  '61_90':    'duration_minutes BETWEEN 61 AND 90',
  '91_120':   'duration_minutes BETWEEN 91 AND 120',
  '121_plus': 'duration_minutes > 120',
};

/**
 * Shuffle seed for the stratified default view. Constant for a UTC day, so
 * paging stays consistent within a visit but the mix rotates day to day.
 * (A visit spanning UTC midnight could see one repeated card on Load More —
 * acceptable versus threading a session seed through every caller.)
 */
function dailySeed(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getPublicResources(
  params: ResourceListParams
): Promise<ResourceListResponse> {
  const {
    duration, search, tenant,
    page = 1, per_page = 12, match = 'any',
  } = params;

  const offset = (page - 1) * per_page;
  // The sidebar's Resource Type group is multi-select, so `type` arrives as an
  // array whenever more than one box is ticked.
  const typeArr = params.type
    ? (Array.isArray(params.type) ? params.type : [params.type]) : [];
  const audienceArr = params.audience
    ? (Array.isArray(params.audience) ? params.audience : [params.audience]) : [];
  const topicArr = params.topic
    ? (Array.isArray(params.topic) ? params.topic : [params.topic]) : [];

  // Build conditions and matching parameter array in lockstep.
  const conditions: string[] = ['published = TRUE'];
  // Internal rows (8-29-26) only for viewers who may see them — see lib/viewer.ts.
  if (!params.includeInternal) conditions.push('internal = FALSE');
  const values: unknown[] = [];

  // Helper: pushes a value, returns its placeholder ("$1", "$2", ...)
  const bind = (v: unknown): string => {
    values.push(v);
    return `$${values.length}`;
  };

  // Held back rather than pushed straight into `conditions`: when a curated
  // collection is also active the two must OR together (see the slug block).
  let typeClause = '';
  if (typeArr.length > 0) {
    // A resource has exactly one type, so multiple selections are always OR —
    // the any/all "Match Categories" toggle applies to audience and topic only.
    // Cast to text because the column is the resource_type enum.
    //
    // `naadac_ce` is a filter option, not a stored type: CE courses are
    // `course` rows with is_naadac_ce = TRUE. Fold it into the OR so the
    // "NAADAC CE" checkbox matches them (it matched nothing before 8-25).
    //
    // `document` (portals' "Documents" checkbox, 9-3-26) is likewise not a
    // stored type: it stands for every document-style type except the
    // certification paperwork — see DOCUMENT_TYPES in types/index.ts.
    const wantsNaadac = typeArr.includes('naadac_ce' as ResourceType);
    const wantsDocs = typeArr.includes('document' as ResourceType);
    const storedTypes: ResourceType[] = [
      ...typeArr.filter((t) => t !== 'naadac_ce' && (t as string) !== 'document'),
      ...(wantsDocs ? DOCUMENT_TYPES : []),
    ];
    const typeClauses: string[] = [];
    if (storedTypes.length > 0) typeClauses.push(`type::text = ANY(${bind(storedTypes)}::text[])`);
    if (wantsNaadac) typeClauses.push('is_naadac_ce = TRUE');
    typeClause = `(${typeClauses.join(' OR ')})`;
  }

  // Fuzzy search (8-30-26, Jennifer/Jason): English full-text search gives
  // stemming and plurals ("houses" finds "housing"); pg_trgm word similarity
  // gives typo tolerance ("HIPPA" finds HIPAA); and `search_keywords` — the
  // per-course tags from Jennifer's UMU sheet — count as first-class matching
  // signal alongside title and description. Each word of the query must match
  // somewhere (exactly, stemmed, or fuzzily), so multi-word queries with one
  // typo still land. Every user value enters through bind(); the SQL text
  // holds only placeholders and constants (see the file-top rule).
  let searchRank = '';
  if (search) {
    // Hyphens stay inside a word ("co-occurring") so the synonym table can
    // see the whole token; everything else splits.
    const words = search.toLowerCase().split(/[^a-z0-9-]+/).map((w) => w.replace(/^-+|-+$/g, ''))
      .filter(Boolean).slice(0, 6);
    // Authors searchable (Jennifer, 9-28): the citation carries the names.
    const HAY = "title || ' ' || array_to_string(search_keywords, ' ') || ' ' || description || ' ' || coalesce(citation, '')";

    // ID lookup (9-2-26, Jason): every resource carries a six-character code
    // (two letters + four digits, e.g. ka7386) printed as "ID: …" on its page,
    // and CE courses also have a numeric Moodle course id. Either pasted into
    // the search box — alone or as "ID: ka7386" — is an exact match that ORs
    // with the keyword conditions and pins the hit to the top. Both tokens are
    // regex-validated and bound; the SQL text sees only placeholders.
    const codeTok = search.toLowerCase().match(/\b([a-z]{2}[0-9]{4})\b/)?.[1] ?? null;
    const moodleTok = /^\s*(?:id\s*[:#]?\s*)?([0-9]{1,6})\s*$/i.exec(search)?.[1] ?? null;
    const idConds: string[] = [];
    if (codeTok) idConds.push(`lower(course_code) = ${bind(codeTok)}`);
    if (moodleTok) idConds.push(`moodle_course_id = ${bind(parseInt(moodleTok, 10))}`);
    const idClause = idConds.length > 0 ? `(${idConds.join(' OR ')})` : '';

    if (words.length > 0) {
      // Each word matches if ANY of its spellings does (synonyms / number
      // words / hyphen variants — see searchVariants). 0.45 (was 0.42, tuned
      // 8-31-26): "adiction" scored 0.44 against every "-ction/-tion" title
      // (medication, certification, inspection…) and pulled in 14 junk rows;
      // real typo matches all score ≥ 0.50.
      // Trigram tolerance only from four letters up: "DEI" at 0.45 matched
      // De-escalation, Deflection and Delegation (10-12-26).
      // Filler words (11-27-26): "to", "a", "the", "how"… are dropped by the
      // English parser, so their query is empty and can never match — which
      // made "How to Select a Site", typed exactly as titled, return nothing.
      // A word whose query is empty (numnode = 0) now passes instead of
      // vetoing the whole search.
      const wordConds = words.map((w) => `(numnode(plainto_tsquery('english', ${bind(w)})) = 0 OR ${searchVariants(w).map((v) => {
        const ph = bind(v);
        const fuzzy = v.length >= 4
          ? ` OR word_similarity(${ph}, title || ' ' || array_to_string(search_keywords, ' ')) > 0.45` : '';
        return `to_tsvector('english', ${HAY}) @@ plainto_tsquery('english', ${ph})${fuzzy}`;
      }).join(' OR ')})`);
      const wordClause = `(${wordConds.join(' AND ')})`;
      conditions.push(idClause ? `(${idClause} OR ${wordClause})` : wordClause);
      // Ordering (Jennifer, burn-down 9-28 row 20, replacing the 8-31 "elevate
      // one level" rule): everything with the word IN THE TITLE comes first,
      // in hierarchy order; then everything that matched elsewhere (keywords,
      // description, citation), again in hierarchy order. Within a band and
      // level, relevance blends the types: weighted full-text rank (title >
      // keywords > description), with trigram title similarity breaking ties
      // for typo-only matches.
      //
      // Several words (11-27-26): the title band used to be "ANY searched word
      // is in the title", so "recovery housing" put every title containing
      // "recovery" in the top band and the band stopped meaning anything. The
      // bands are now the NUMBER of searched words found in the title — all of
      // them first, then fewer, then none — each band in hierarchy order. One
      // word behaves exactly as before (in the title, or not).
      const titleCount = words.map((w) => `(CASE WHEN ${searchVariants(w).map((v) => {
        const ph = bind(v);
        const fuzzy = v.length >= 4 ? ` OR word_similarity(${ph}, title) > 0.45` : '';
        return `to_tsvector('english', coalesce(title, '')) @@ plainto_tsquery('english', ${ph})${fuzzy}`;
      }).join(' OR ')} THEN 1 ELSE 0 END)`).join(' + ');
      const qph = bind(search);
      // An exact ID hit outranks everything, including the tier.
      const idRank = idClause ? `CASE WHEN ${idClause} THEN 0 ELSE 1 END ASC, ` : '';
      searchRank = `${idRank}(${titleCount}) DESC, ${TIER_SQL} ASC,
        (ts_rank_cd(
          setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
          setweight(to_tsvector('english', array_to_string(search_keywords, ' ')), 'B') ||
          setweight(to_tsvector('english', coalesce(description, '')), 'C'),
          websearch_to_tsquery('english', ${qph})) * 4
        + similarity(title, ${qph})) DESC, `;
    }
  }

  // Curated collection: an explicit slug list (tenant config), returned in
  // list order. The list is bound as one text[] parameter and reused for the
  // ORDER BY via array_position — no user input reaches the SQL text.
  const slugArr = params.slugs && params.slugs.length > 0 ? params.slugs : null;
  let collectionSort = '';
  if (slugArr) {
    const ph = bind(slugArr);
    // 8-31-26 (Jason): a collection combined with type checkboxes is a UNION,
    // not an intersection — ticking "Required Videos" (a slug collection) and
    // "Cert. Documents" (type=handbook) together must show both sets; the AND
    // used to return nothing because no video is a handbook. Collection items
    // still sort first, in list order (array_position is NULL for the rest).
    conditions.push(typeClause ? `(slug = ANY(${ph}::text[]) OR ${typeClause})` : `slug = ANY(${ph}::text[])`);
    typeClause = '';
    collectionSort = `array_position(${ph}::text[], slug) ASC NULLS LAST, `;
  }
  if (typeClause) conditions.push(typeClause);

  if (duration && DURATION_CLAUSES[duration]) {
    // Whitelist lookup — fragment is a constant, no binding needed.
    conditions.push(DURATION_CLAUSES[duration]);
  }

  if (audienceArr.length > 0) {
    const ph = bind(audienceArr);
    conditions.push(match === 'all'
      ? `audience_tags @> ${ph}::text[]`
      : `audience_tags && ${ph}::text[]`);
  }

  if (topicArr.length > 0) {
    const ph = bind(topicArr);
    conditions.push(match === 'all'
      ? `topic_tags @> ${ph}::text[]`
      : `topic_tags && ${ph}::text[]`);
  }

  // Allow-list visibility model. Every surface — the FGI main site and each
  // tenant portal — is an explicit membership: a resource appears on a surface
  // only if it has a resource_visibility row for that surface's tenant. The
  // main site is the 'fgi' surface; tenant pages use their own slug. A resource
  // shared across surfaces simply has a row per surface.
  //
  // Per-surface internal (9-10-26, Jason: Cultural Humility an4384 is staff-
  // only on FGI but open on SCARR and Colorado): a visibility row can itself
  // be flagged `internal`, which hides the resource from learners on that one
  // surface only. The global resources.internal flag (8-29-26) still hides a
  // row everywhere. Same viewer rule for both — see lib/viewer.ts.
  //
  // Admin-only (12-2-26): a visibility row flagged `admin_only` is hidden on
  // that surface from everyone but admins — staff included. Hidden unless the
  // caller passes includeAdminOnly (canSeeAdminOnly in lib/viewer.ts).
  const surface = tenant || 'fgi';
  const surfacePh = bind(surface);
  conditions.push(`EXISTS (
      SELECT 1 FROM resource_visibility rv
      JOIN tenants t ON t.id = rv.tenant_id
      WHERE rv.resource_id = resources.id AND t.slug = ${surfacePh}${
        params.includeInternal ? '' : ' AND rv.internal = FALSE'}${
        params.includeAdminOnly ? '' : ' AND rv.admin_only = FALSE'}
    )`);

  // Staff Only filter (11-27-26, Jennifer): Public / Private / Internal each
  // bring up only the rows tagged that way; ticking several is a union, like
  // the other groups. "Internal" means internal on THIS surface (the same test
  // the INTERNAL pill uses); "Public" is neither. Applied only for viewers who
  // may see internal rows — a learner adding ?visibility= to the URL gets the
  // ordinary library. The fragments are constants; only the surface is bound.
  const visArr = params.includeInternal ? (params.visibility ?? []) : [];
  if (visArr.length > 0) {
    const INTERNAL_HERE = `(internal OR EXISTS (
        SELECT 1 FROM resource_visibility rv
        JOIN tenants t ON t.id = rv.tenant_id
        WHERE rv.resource_id = resources.id AND t.slug = ${surfacePh} AND rv.internal
      ))`;
    const VISIBILITY_CLAUSES: Record<string, string> = {
      internal: INTERNAL_HERE,
      private:  PRIVATE_SQL,
      public:   `NOT ${INTERNAL_HERE} AND NOT ${PRIVATE_SQL}`,
    };
    const picked = visArr.filter((v) => v in VISIBILITY_CLAUSES);
    if (picked.length > 0) {
      conditions.push(`(${picked.map((v) => `(${VISIBILITY_CLAUSES[v]})`).join(' OR ')})`);
    }
  }

  // A visitor who hasn't searched or ticked a filter gets the stratified view;
  // anyone who has expressed intent gets newest-first, which is what they want.
  // `tenant` is the surface, not a user filter, so it doesn't count here.
  const isDefaultView = typeArr.length === 0 && !search && !duration
    && audienceArr.length === 0 && topicArr.length === 0 && !slugArr && visArr.length === 0;

  // A video-only filter (the tenants' "Required Videos") is a certification
  // sequence, not a feed: the CORR/SCARR series must list Part 1 → 7, and all
  // fourteen parts share one bulk-load published_at, so newest-first would
  // return them in arbitrary id order. The part number is parsed off the
  // title; non-series videos sort after the parts. Hardcoded SQL fragment —
  // no user input reaches it (see the DURATION_CLAUSES rule).
  // Not while searching (11-27-26): a keyword search inside the Videos or
  // Podcasts filter ranks by the search, not by part / episode number.
  const videoSort = !isDefaultView && !search && typeArr.length === 1 && typeArr[0] === 'video'
    ? `(substring(title from '^Part ([0-9]+)'))::int ASC NULLS LAST, title ASC, `
    : '';

  // Podcasts read as a series too: Trailer, then the Opening Episode, then
  // numbered episodes in order (Jason, 8-23). Same hardcoded-fragment rule as
  // videoSort — no user input reaches this string.
  const podcastSort = !isDefaultView && !search && typeArr.length === 1 && typeArr[0] === 'podcast'
    ? `CASE WHEN title ILIKE 'Trailer:%' THEN 0
            WHEN title ILIKE 'Opening Episode%' THEN 1
            ELSE 2 END ASC,
       (substring(title from '^Episode ([0-9]+)'))::int ASC NULLS LAST, `
    : '';

  const seedPh   = isDefaultView ? bind(dailySeed()) : null;
  const limitPh  = bind(per_page);
  const offsetPh = bind(offset);

  const where = conditions.join(' AND ');
  const COLUMNS = `
      id, title, slug, type, description, duration_minutes,
      thumbnail_url, vimeo_id, vimeo_hash, external_url,
      is_naadac_ce, internal, private, audience_tags, topic_tags, published_at`;
  // What the card's INTERNAL pill reflects: internal everywhere, or internal
  // on this surface. Only for the SELECT against `resources` itself — the
  // outer select of the stratified view reads the plain column back.
  // PRIVATE (10-12-26) is read through to_jsonb so the query also works before
  // the column exists (scripts/sql/2026-10-12-private-feedback.sql) — swap
  // for the plain column once that has run everywhere.
  const SELECT_COLUMNS = COLUMNS.replace(' internal,', ` (internal OR EXISTS (
        SELECT 1 FROM resource_visibility rv
        JOIN tenants t ON t.id = rv.tenant_id
        WHERE rv.resource_id = resources.id AND t.slug = ${surfacePh} AND rv.internal
      )) AS internal,`).replace(' private,', ` ${PRIVATE_SQL} AS private,`);

  // Default view: Jennifer's hierarchy levels in order, round-robin across
  // types within each level so a level reads as a blend rather than one type's
  // bulk load.
  //
  // ROW_NUMBER() partitioned by type gives each resource its position within its
  // own type; ordering by tier, then that number, interleaves the types of a
  // level — every level-1 type's 1st item, their 2nd, and so on — before any
  // level-2 row appears. Types run out at different points and simply drop out
  // of the rotation.
  //
  // Deliberately not `ORDER BY random()`: "Load More" appends, so a fresh
  // shuffle per request would repeat and skip items across pages. The seed is
  // stable for a day, which keeps paging consistent while still rotating what
  // greets a returning visitor.
  //
  // Filtered (non-search) views keep the hierarchy too — levels in order,
  // newest first within a level. searchRank already leads with the (possibly
  // title-elevated) tier, so it and tierSort are mutually exclusive.
  const tierSort = searchRank ? '' : `${TIER_SQL} ASC, `;
  const query = isDefaultView
    ? `
    SELECT ${COLUMNS}, total_count
    FROM (
      SELECT ${SELECT_COLUMNS},
        COUNT(*) OVER() AS total_count,
        ${TIER_SQL} AS tier,
        ROW_NUMBER() OVER (PARTITION BY type ORDER BY md5(id::text || ${seedPh})) AS type_rank,
        md5(id::text || ${seedPh}) AS shuffle
      FROM resources
      WHERE ${where}
    ) ranked
    ORDER BY tier, type_rank, shuffle
    LIMIT ${limitPh} OFFSET ${offsetPh}
  `
    : `
    SELECT ${SELECT_COLUMNS},
      COUNT(*) OVER() AS total_count
    FROM resources
    WHERE ${where}
    ORDER BY ${collectionSort}${videoSort}${podcastSort}${searchRank}${tierSort}published_at DESC NULLS LAST, id DESC
    LIMIT ${limitPh} OFFSET ${offsetPh}
  `;

  // Neon's sql() supports a function-call form: sql(query, params).
  // Values bind to $1, $2, ... in the order they were pushed.
  const rows = await sql(query, values);
  const total = rows.length > 0 ? Number((rows[0] as any).total_count) : 0;

  // The PRIVATE label is for staff eyes only: a learner who sees the card
  // must not learn that a resource is restricted (Jennifer, 10-12-26).
  if (!params.includeInternal) for (const r of rows as any[]) delete r.private;

  return {
    resources: rows as unknown as Resource[],
    total, page, per_page,
    total_pages: Math.ceil(total / per_page),
  };
}

/**
 * "You might also be interested in" — the most recent other webinars visible on
 * the same surface. Deliberately not tag-based: topic_tags are populated on
 * only a handful of rows, so a tag match would return noise rather than
 * neighbours. Revisit once tagging is backfilled.
 */
export async function getRelatedWebinars(
  excludeId: string, tenantSlug: string, limit = 3,
): Promise<Resource[]> {
  const rows = await sql`
    SELECT r.id, r.title, r.slug, r.type, r.description, r.duration_minutes,
           r.thumbnail_url, r.vimeo_id, r.vimeo_hash, r.external_url,
           r.is_naadac_ce, r.audience_tags, r.topic_tags, r.published_at
    FROM resources r
    WHERE r.type = 'webinar'
      AND r.published = TRUE AND r.internal = FALSE
      AND r.id <> ${excludeId}
      AND EXISTS (
        SELECT 1 FROM resource_visibility rv
        JOIN tenants t ON t.id = rv.tenant_id
        WHERE rv.resource_id = r.id AND t.slug = ${tenantSlug} AND rv.internal = FALSE
      )
    ORDER BY r.published_at DESC NULLS LAST, r.id DESC
    LIMIT ${limit}
  `;
  return rows as unknown as Resource[];
}

/**
 * "You might also be interested in" for a non-webinar resource.
 *
 * Tag-driven matching is not an option here: `topic_tags` is populated on 8 of
 * the 130-odd non-webinar rows, so it would return nothing for almost every
 * page. What every row does have is a title and a description, so this ranks
 * the rest of the catalog by Postgres full-text relevance against them —
 * title terms weighted three times description terms, since a title overlap
 * ("Communicate in a Crisis" ↔ "Communication in a Crisis") is the far stronger
 * signal. Anything below MIN_SCORE is dropped rather than padded out with a
 * generic course, and a type cap keeps the 76-course block from filling the
 * whole list.
 *
 * Curated companions come first: `related_resources` pins hand-picked pairs
 * (each monthly webinar ↔ its same-month RCOE newsletter, seeded 8-16-26, both
 * directions). Pinned rows take the top slots, then relevance fills the rest.
 */
export interface RelatedItem { slug: string; title: string; type: ResourceType }

// Words carrying no matching signal. Postgres drops English stopwords itself;
// this list only has to keep them out of the tsquery we hand it.
const RELATED_STOPWORDS = new Set([
  'and', 'are', 'but', 'for', 'from', 'has', 'have', 'how', 'his', 'her', 'its',
  'into', 'not', 'our', 'she', 'that', 'the', 'their', 'them', 'they', 'this',
  'was', 'were', 'what', 'when', 'which', 'who', 'will', 'with', 'you', 'your',
]);

/** Title/description -> a safe `a | b | c` tsquery. Only [a-z0-9] survives. */
function toOrQuery(text: string, cap: number): string {
  const words = (text || '').toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? [];
  const seen = new Set<string>();
  for (const word of words) {
    if (!RELATED_STOPWORDS.has(word)) seen.add(word);
    if (seen.size >= cap) break;
  }
  return [...seen].join(' | ');
}

export async function getRelatedResources(
  resource: Pick<Resource, 'id' | 'title' | 'description'>,
  tenantSlug: string,
  limit = 3,
): Promise<RelatedItem[]> {
  // Hand-curated companions (e.g. a webinar's same-month newsletter) always
  // lead the list, subject to the same published + surface rules as everything
  // else on the page.
  const pinned = await sql`
    SELECT r.slug, r.title, r.type::text AS type
    FROM related_resources rr
    JOIN resources r ON r.id = rr.related_id
    WHERE rr.resource_id = ${resource.id}
      AND r.published = TRUE AND r.internal = FALSE
      AND EXISTS (
        SELECT 1 FROM resource_visibility rv
        JOIN tenants t ON t.id = rv.tenant_id
        WHERE rv.resource_id = r.id AND t.slug = ${tenantSlug} AND rv.internal = FALSE
      )
    ORDER BY rr.position, r.published_at DESC NULLS LAST
    LIMIT ${limit}
  ` as unknown as RelatedItem[];
  if (pinned.length >= limit) return pinned.slice(0, limit);

  const titleQuery = toOrQuery(resource.title, 12);
  const bodyQuery  = toOrQuery(resource.description ?? '', 30);
  if (!titleQuery && !bodyQuery) return pinned;

  // A resource matching only one of the two queries still has to be scored
  // against both, so an empty query has to be a legal tsquery: '' is not, and
  // to_tsquery would throw on it. A term no document can contain scores zero.
  const NO_MATCH = 'zzzznomatch';

  // Weighted document vector, repeated in the score, the filter and the rank —
  // spelled once here so the three can't drift apart.
  const VECTOR = `(setweight(to_tsvector('english', r.title), 'A')
                   || setweight(to_tsvector('english', coalesce(r.description, '')), 'B'))`;

  const rows = await sql(
    `SELECT r.slug, r.title, r.type::text AS type,
            3 * ts_rank(${VECTOR}, to_tsquery('english', $1))
              + ts_rank(${VECTOR}, to_tsquery('english', $2)) AS score
       FROM resources r
      WHERE r.published = TRUE AND r.internal = FALSE
        AND r.id <> $3
        AND (${VECTOR} @@ to_tsquery('english', $1)
             OR ${VECTOR} @@ to_tsquery('english', $2))
        AND EXISTS (
          SELECT 1 FROM resource_visibility rv
          JOIN tenants t ON t.id = rv.tenant_id
          WHERE rv.resource_id = r.id AND t.slug = $4 AND rv.internal = FALSE
        )
      ORDER BY score DESC, r.published_at DESC NULLS LAST
      LIMIT 20`,
    [titleQuery || NO_MATCH, bodyQuery || NO_MATCH, resource.id, tenantSlug],
  ) as unknown as Array<RelatedItem & { score: number }>;

  // Below this a "match" is two rows sharing the vocabulary every recovery
  // housing resource shares. Tuned against the 8-12-26 catalog: it keeps the
  // NIMBYism course under the NIMBYism brief and drops "Recovery House Alumni
  // Best Practices" from under "Conduct a Needs Assessment".
  const MIN_SCORE = 0.5;
  const MAX_PER_TYPE = 2;

  const perType = new Map<string, number>();
  const picked: RelatedItem[] = [...pinned];
  for (const pin of pinned) perType.set(pin.type, (perType.get(pin.type) ?? 0) + 1);
  for (const row of rows) {
    if (row.score < MIN_SCORE || picked.length >= limit) break;
    if (picked.some((p) => p.slug === row.slug)) continue;
    const seen = perType.get(row.type) ?? 0;
    if (seen >= MAX_PER_TYPE) continue;
    perType.set(row.type, seen + 1);
    picked.push({ slug: row.slug, title: row.title, type: row.type });
  }
  return picked;
}

/**
 * The other Recovery Ecosystem Radio episodes, for the podcast shell's "More
 * Episodes" rail — newest first, same surface rules as everything else. One
 * show today, so "every other podcast row" and "the rest of this series" are
 * the same query; revisit if a second show ever lands.
 */
export async function getOtherEpisodes(
  excludeId: string, tenantSlug: string, limit = 6,
): Promise<Array<{ slug: string; title: string }>> {
  const rows = await sql`
    SELECT r.slug, r.title
    FROM resources r
    WHERE r.type = 'podcast'
      AND r.published = TRUE AND r.internal = FALSE
      AND r.id <> ${excludeId}
      AND EXISTS (
        SELECT 1 FROM resource_visibility rv
        JOIN tenants t ON t.id = rv.tenant_id
        WHERE rv.resource_id = r.id AND t.slug = ${tenantSlug} AND rv.internal = FALSE
      )
    ORDER BY r.published_at DESC NULLS LAST, r.id DESC
    LIMIT ${limit}
  `;
  return rows as unknown as Array<{ slug: string; title: string }>;
}

/**
 * Sibling parts of a numbered video series, for the video shell's "This
 * series" rail block — the only in-page path between the 14 CORR/SCARR
 * certification parts. Title format since 8-21-26:
 * "Part N: <topic> - <series name>"; series membership = same series name
 * (the text after the final " - ") + same surface (CORR is colorado-only
 * and SCARR scarr-only, so the two recordings never mix). A title with no
 * " - " groups on its full remainder, which also covered the older
 * "Part N of 7: <shared name>" format. Returns [] for non-series videos
 * or a series of one.
 */
export interface VideoSeriesItem {
  slug: string;
  title: string;
  part: number;
  /** The rail label — the title without the repeated series suffix. */
  label: string;
}

const SERIES_TITLE = /^Part (\d+)(?: of \d+)?:\s*(.+)$/;

function seriesKey(remainder: string): string {
  const i = remainder.lastIndexOf(' - ');
  return i >= 0 ? remainder.slice(i + 3) : remainder;
}

function seriesLabel(title: string): string {
  const i = title.lastIndexOf(' - ');
  return i >= 0 ? title.slice(0, i) : title;
}

export async function getVideoSeries(
  title: string, tenantSlug: string,
): Promise<VideoSeriesItem[]> {
  const m = SERIES_TITLE.exec(title);
  if (!m) return [];
  const key = seriesKey(m[2]);
  const rows = await sql`
    SELECT r.slug, r.title
    FROM resources r
    WHERE r.type = 'video'
      AND r.published = TRUE AND r.internal = FALSE
      AND EXISTS (
        SELECT 1 FROM resource_visibility rv
        JOIN tenants t ON t.id = rv.tenant_id
        WHERE rv.resource_id = r.id AND t.slug = ${tenantSlug} AND rv.internal = FALSE
      )
  `;
  const items: VideoSeriesItem[] = [];
  for (const r of rows as Array<{ slug: string; title: string }>) {
    const mm = SERIES_TITLE.exec(r.title);
    if (mm && seriesKey(mm[2]) === key) {
      items.push({
        slug: r.slug, title: r.title,
        part: Number(mm[1]), label: seriesLabel(r.title),
      });
    }
  }
  items.sort((a, b) => a.part - b.part);
  return items.length > 1 ? items : [];
}

/**
 * The card-level facts about one resource, for the signed-out content gate
 * (8-20-26 auth rebuild, phase 4). Deliberately light: no presigned URLs, no
 * presenters/materials — nothing a signed-out visitor shouldn't receive is
 * even generated. Everything here is already public on the library cards.
 */
export interface ResourceTeaser {
  title: string;
  slug: string;
  type: string;
  description: string;
}

export async function getResourceTeaser(slug: string): Promise<ResourceTeaser | null> {
  const rows = await sql`
    SELECT title, slug, type, description
    FROM resources
    WHERE slug = ${slug} AND published = TRUE AND internal = FALSE
    LIMIT 1
  `;
  return (rows[0] as ResourceTeaser) ?? null;
}

export interface PodcastTrack { id: string; src: string }

/**
 * Presigned audio for one podcast row by slug, plus its id — how an episode
 * page gets the Trailer's MP3 so the Trailer button can play it in place
 * (8-18-26 shell) instead of navigating. The id lets the player log a 'play'
 * event against the trailer's own row (10-1-26). Same 6-hour signing rule as
 * the episode's audio, same invariant: the s3_key never leaves the server.
 */
export async function getPodcastTrack(slug: string): Promise<PodcastTrack | null> {
  const rows = await sql`
    SELECT id, s3_key FROM resources
    WHERE slug = ${slug} AND type = 'podcast'
      AND published = TRUE AND s3_key IS NOT NULL
    LIMIT 1
  `;
  const row = rows[0] as { id: string; s3_key: string } | undefined;
  if (!row) return null;
  try {
    return { id: row.id, src: await getPresignedUrl(row.s3_key, 6 * 3600) };
  } catch (e) {
    console.error('Presigned URL error:', e);
    return null;
  }
}

/**
 * The newest published webinar on the FGI surface — what the "FGI's Latest
 * Webinar" tile points at on the homepage and on both tenant landing pages.
 *
 * Derived rather than hardcoded so the tile keeps matching its own label as new
 * webinars land. Note this makes the tile sensitive to `published_at`: a wrong
 * date in a source info sheet would promote the wrong webinar here (one such
 * typo was found and fixed during the July 2026 webinar load).
 */
export interface LatestItem { slug: string; title: string; is_naadac_ce?: boolean }

/*
 * Newest published resource of one type on the FGI surface — drives the
 * homepage "Latest Highlights" tiles. Returns null when the catalog holds
 * nothing of that type yet (podcasts, as of 8-11-26), so callers can decide
 * whether to hide the tile or fall back.
 */
export async function getLatestByType(type: ResourceType): Promise<LatestItem | null> {
  const rows = await sql(
    `SELECT r.slug, r.title, r.is_naadac_ce
       FROM resources r
      WHERE r.type = $1
        AND r.published = TRUE AND r.internal = FALSE
        AND EXISTS (
          SELECT 1 FROM resource_visibility rv
          JOIN tenants t ON t.id = rv.tenant_id
          WHERE rv.resource_id = r.id AND t.slug = 'fgi' AND rv.internal = FALSE
        )
      ORDER BY r.published_at DESC NULLS LAST, r.id DESC
      LIMIT 1`,
    [type],
  );
  return (rows[0] as LatestItem) ?? null;
}

export async function getLatestWebinar(): Promise<LatestItem | null> {
  return getLatestByType('webinar');
}

/**
 * The third "Latest Highlights" tile. Jason (9-27-26): the Social Model of
 * Recovery video replaces the newest Learning Brief there; (10-6-26): the
 * How to Raise Funds guidebook replaces the video. Pinned by slug and
 * checked against the same FGI visibility rules as getLatestByType; if the
 * pinned resource is ever unpublished or hidden, the tile falls back to the
 * newest Learning Brief rather than disappearing. Shared by the FGI home and
 * both tenant landings, which only differ in the href they build.
 */
export const FEATURED_HIGHLIGHT_SLUG = 'how-to-raise-funds';

export interface FeaturedHighlight extends LatestItem {
  label: string;
  icon: string;
}

export async function getFeaturedHighlight(): Promise<FeaturedHighlight | null> {
  const rows = await sql(
    `SELECT r.slug, r.title, r.is_naadac_ce, r.type
       FROM resources r
      WHERE r.slug = $1
        AND r.published = TRUE AND r.internal = FALSE
        AND EXISTS (
          SELECT 1 FROM resource_visibility rv
          JOIN tenants t ON t.id = rv.tenant_id
          WHERE rv.resource_id = r.id AND t.slug = 'fgi' AND rv.internal = FALSE
        )
      LIMIT 1`,
    [FEATURED_HIGHLIGHT_SLUG],
  );
  const pinned = rows[0] as (LatestItem & { type: ResourceType }) | undefined;
  if (pinned) {
    return {
      slug: pinned.slug, title: pinned.title, is_naadac_ce: pinned.is_naadac_ce,
      label: RESOURCE_TYPE_LABELS[pinned.type] ?? pinned.type,
      icon: `/images/category-cards/${pinned.type === 'toolkit' ? 'learning' : pinned.type}.webp`,
    };
  }
  const brief = await getLatestByType('toolkit');
  return brief && { ...brief, label: 'Learning Brief', icon: '/images/category-cards/learning.webp' };
}

// Course-player lookup — includes moodle_course_id, which the public
// resource shape deliberately omits. Server-side use only.
export interface CourseResource {
  id: string;
  title: string;
  slug: string;
  type: string;
  description: string;
  duration_minutes: number | null;
  moodle_course_id: number | null;
  /** CE fields — snapshotted onto user_course_progress at completion. */
  ceu_credits: number | null;
  is_naadac_ce: boolean;
}

export async function getCourseResource(slug: string): Promise<CourseResource | null> {
  const rows = await sql`
    SELECT id, title, slug, type, description, duration_minutes, moodle_course_id,
           ceu_credits, is_naadac_ce
    FROM resources
    WHERE slug = ${slug} AND published = TRUE
    LIMIT 1
  `;
  return (rows[0] as CourseResource) ?? null;
}

/**
 * Route-surface visibility for the detail pages (8-31-26 surface
 * enforcement): a resource opens on a surface only if it has a
 * resource_visibility row there, so a tenant-only item 404s from any other
 * chrome — FGI-shared content (a row per surface) stays open everywhere.
 * Admins bypass in the callers.
 *
 * Internal rows (global `resources.internal`, or `resource_visibility.internal`
 * on this surface, 9-10-26) count as not visible unless the caller passes
 * `includeInternal` — i.e. canSeeInternal(viewer, surface) from lib/viewer.ts.
 * The two fragments are constants; slug and surface bind as $1/$2.
 *
 * Rows flagged `admin_only` on the surface (12-2-26) never count as visible
 * here: every caller lets admins bypass this check, and nobody else may see them.
 */
export async function isVisibleOnSurface(
  slug: string, surfaceKey: string, includeInternal = false,
): Promise<boolean> {
  const rows = await sql(
    `SELECT 1 FROM resources r
      WHERE r.slug = $1 AND r.published = TRUE
        ${includeInternal ? '' : 'AND r.internal = FALSE'}
        AND EXISTS (
          SELECT 1 FROM resource_visibility rv
          JOIN tenants t ON t.id = rv.tenant_id
          WHERE rv.resource_id = r.id AND t.slug = $2
            ${includeInternal ? '' : 'AND rv.internal = FALSE'}
            AND rv.admin_only = FALSE
        )
      LIMIT 1`,
    [slug, surfaceKey],
  );
  return Boolean(rows[0]);
}

/**
 * `includeUnpublished` is the admin draft preview (11-19-26): /admin/content
 * links a draft to its real page before it goes live. Only ResourceDetail
 * passes it, and only for users.role = 'admin'; the public API route never does.
 */
export async function getResourceBySlug(
  slug: string, opts: { includeUnpublished?: boolean } = {},
): Promise<Resource | null> {
  const draftsToo = opts.includeUnpublished === true;
  // Tagged-template form — slug is bound as a parameter, not interpolated.
  const rows = await sql`
    SELECT id, title, slug, type, description, duration_minutes,
           thumbnail_url, vimeo_id, vimeo_hash, external_url,
           is_naadac_ce, internal, COALESCE((to_jsonb(resources) ->> 'private')::boolean, FALSE) AS private,
           audience_tags, topic_tags, published_at, s3_key,
           event_date, ceu_credits, course_code, naadac_skill_groups,
           citation, abstract, sponsor_text, sponsor_logo_url, sponsor_url,
           -- The id itself stays server-side (see getCourseResource); the
           -- shells only need to know whether the course exists, and this
           -- shape is returned verbatim by /api/resources/[slug].
           moodle_course_id IS NOT NULL AS has_moodle_course,
           published
    FROM resources
    WHERE slug = ${slug} AND (published = TRUE OR ${draftsToo})
    LIMIT 1
  `;

  if (!rows[0]) return null;

  const resource = { ...rows[0] } as any;
  const isDraft = resource.published === false;
  delete resource.published;
  let download_url: string | undefined;
  let attachment_url: string | undefined;

  if (resource.s3_key) {
    try {
      // Two signings of the same object: one that renders inline (the embedded
      // viewer) and one that forces a save (the Download button). Signing is
      // local crypto, so the second costs nothing over the wire.
      // Podcast audio signs for 6 hours: the browser keeps range-requesting
      // the MP3 for as long as playback runs, and a listener who opens the
      // page, walks away and presses play later would hit an expired URL.
      const ext = resource.s3_key.split('.').pop() || 'pdf';
      const expiry = resource.type === 'podcast' ? 6 * 3600 : undefined;
      [download_url, attachment_url] = await Promise.all([
        getPresignedUrl(resource.s3_key, expiry),
        getPresignedDownloadUrl(resource.s3_key, `${resource.slug}.${ext}`),
      ]);
    } catch (e) {
      console.error('Presigned URL error:', e);
    }
    delete resource.s3_key;
  }

  const [presenters, allMaterials] = await Promise.all([
    getResourcePresenters(resource.id),
    getResourceMaterials(resource.id),
  ]);

  // Editable-source promotion (Jason, 9-27-26): when a document is really a
  // template — the s3_key is a PDF render for the inline viewer and the
  // Office original rides along as a `kind = 'other'` material — the big
  // Download button must hand out the editable file, not the render. The
  // promoted material leaves the "Also included" list so it isn't offered
  // twice. First case: the Level 3 Recovery House Handbook Template (.docx).
  let attachment_ext: string | undefined;
  let materials = allMaterials;
  const source = allMaterials.find(m => m.kind === 'other' && EDITABLE_EXT.test(m.s3_key));
  if (source) {
    try {
      const ext = source.s3_key.split('.').pop()!.toLowerCase();
      attachment_url = await getPresignedDownloadUrl(source.s3_key, `${resource.slug}.${ext}`);
      attachment_ext = ext;
      materials = allMaterials.filter(m => m !== source);
    } catch (e) {
      console.error('Presigned URL error:', e);
    }
  }
  // The key never reaches the client (same invariant as the resource itself);
  // only its extension survives, so the shell can flag spreadsheets.
  const publicMaterials: ResourceMaterial[] = materials.map(({ s3_key, ...rest }) => ({
    ...rest, file_ext: s3_key.split('.').pop()?.toLowerCase(),
  }));

  return {
    ...resource, download_url, attachment_url, attachment_ext, presenters, materials: publicMaterials,
    ...(isDraft ? { is_draft: true } : {}),
  } as Resource;
}

/** Office originals that a browser can't render inline but a visitor can edit. */
const EDITABLE_EXT = /\.(docx|xlsx|pptx)$/i;

/** `resources.private` whether or not the column exists yet — see SELECT_COLUMNS. */
const PRIVATE_SQL = "COALESCE((to_jsonb(resources) ->> 'private')::boolean, FALSE)";

/** Presenters attached to a resource, in the order Jennifer listed them. */
async function getResourcePresenters(resourceId: string): Promise<Presenter[]> {
  const rows = await sql`
    SELECT p.id, p.name, p.credentials, p.title, p.bio,
           p.photo_url, p.org_name, p.org_logo_url, p.org_url,
           p.org2_name, p.org2_url
    FROM resource_presenters rp
    JOIN presenters p ON p.id = rp.presenter_id
    WHERE rp.resource_id = ${resourceId}
    ORDER BY rp.sort_order, p.name
  `;
  return rows as Presenter[];
}

/**
 * Transcripts, slide decks and handouts. Same S3 invariant as the resource
 * itself: the key is swapped for a presigned URL and never reaches the client.
 * The key is kept on the returned row only so getResourceBySlug can spot an
 * editable original to promote — callers strip it before responding.
 */
async function getResourceMaterials(
  resourceId: string,
): Promise<(ResourceMaterial & { s3_key: string })[]> {
  const rows = await sql`
    SELECT id, kind, label, s3_key
    FROM resource_materials
    WHERE resource_id = ${resourceId}
    ORDER BY sort_order, label
  `;

  const materials = await Promise.all(
    rows.map(async (row: any) => {
      try {
        return { ...row, download_url: await getPresignedUrl(row.s3_key) };
      } catch (e) {
        console.error('Presigned URL error:', e);
        return null;
      }
    }),
  );

  return materials.filter(Boolean) as (ResourceMaterial & { s3_key: string })[];
}

// -----------------------------------------------------------------------------
// Search synonyms (Jennifer, burn-down 9-28 row 28: "KY" must find Kentucky,
// "twelve" must find 12, "co-occuring"/"cooccurring" must find co-occurring).
// Every variant is bound as its own parameter; nothing here reaches the SQL
// text. Keep it small and literal — stemming and typo tolerance already come
// from full-text search + trigrams.
// -----------------------------------------------------------------------------
const NUMBER_WORDS: Record<string, string> = {
  one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8',
  nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14',
  fifteen: '15', sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20',
};
const SYNONYMS: Record<string, string[]> = {
  ky: ['kentucky'], kentucky: ['ky'],
  co: ['colorado'], colorado: ['co'],
  sc: ['south carolina'], scarr: ['south carolina'],
  wv: ['west virginia'], tn: ['tennessee'], oh: ['ohio'],
  rh: ['recovery housing', 'recovery residence'],
  rco: ['recovery community organization'],
  sud: ['substance use disorder'], oud: ['opioid use disorder'],
  mat: ['medication assisted treatment', 'mar'], mar: ['medication assisted recovery', 'mat'],
  moud: ['medications for opioid use disorder'],
  naloxone: ['narcan'], narcan: ['naloxone'],
  dei: ['diversity equity inclusion'],
  cooccurring: ['co-occurring'], cooccuring: ['co-occurring'],
  'co-occuring': ['co-occurring'],
  reentry: ['re-entry'], 're-entry': ['reentry'],
  peer: ['peer support'],
};
export function searchVariants(word: string): string[] {
  const out = new Set<string>([word]);
  if (word.includes('-')) { out.add(word.replace(/-/g, '')); out.add(word.replace(/-/g, ' ')); }
  if (NUMBER_WORDS[word]) out.add(NUMBER_WORDS[word]);
  const numeral = Object.entries(NUMBER_WORDS).find(([, n]) => n === word)?.[0];
  if (numeral) out.add(numeral);
  for (const alt of SYNONYMS[word] ?? []) out.add(alt);
  return [...out].slice(0, 5);
}
