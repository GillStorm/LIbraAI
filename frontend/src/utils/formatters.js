// Academic metadata formatting & honest presentation utilities

const SEGMENT_WORDS = [
  'artificial', 'intelligence', 'physics', 'based', 'simulator', 'simulation',
  'machine', 'learning', 'deep', 'neural', 'network', 'networks', 'computer',
  'vision', 'transformer', 'transformers', 'attention', 'mechanism', 'mechanisms',
  'digital', 'twin', 'packaging', 'biodegradable', 'defect', 'detection',
  'medical', 'imaging', 'segmentation', 'classification', 'prediction',
  'federated', 'speech', 'recognition', 'language', 'model', 'models',
  'algorithm', 'algorithms', 'data', 'analysis', 'system', 'systems',
  'framework', 'research', 'paper', 'report', 'thesis', 'study', 'review',
  'quantum', 'graph', 'reinforcement', 'generative', 'diffusion', 'robotics',
  'autonomous', 'optimization', 'retrieval', 'knowledge', 'database', 'management',
  'multi', 'modal', 'self', 'supervised', 'survey', 'guide', 'notes', 'using',
  'with', 'from', 'into', 'for', 'and', 'the', 'of', 'in', 'on', 'to', 'by'
];

const LOWERCASE_WORDS = new Set(['a', 'an', 'the', 'and', 'or', 'but', 'for', 'nor', 'on', 'at', 'to', 'from', 'by', 'of', 'in', 'with', 'using']);

function segmentUppercaseToken(token) {
  const lower = token.toLowerCase();
  const n = lower.length;
  const dp = new Array(n + 1).fill(null);
  dp[0] = [];
  const wordSet = new Set(SEGMENT_WORDS);

  for (let i = 1; i <= n; i++) {
    for (let j = 0; j < i; j++) {
      if (dp[j] !== null) {
        const sub = lower.slice(j, i);
        if (wordSet.has(sub)) {
          dp[i] = [...dp[j], sub];
          break;
        }
      }
    }
  }
  return dp[n];
}

function toReadableWord(word, index) {
  if (['ai', 'ml', 'dl', 'nlp', 'cnn', 'rnn', 'gan', 'llm', 'rag', '3d', '2d', 'pdf', 'sql', 'dbms'].includes(word.toLowerCase())) {
    return word.toUpperCase();
  }
  const lower = word.toLowerCase();
  if (index > 0 && LOWERCASE_WORDS.has(lower)) {
    return lower;
  }
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

/**
 * Formats poorly formatted titles (such as ALL-CAPS concatenated filenames or snake_case)
 * into readable academic title case without fabricating content or altering well-formed titles.
 */
export function formatPaperTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') {
    return { display: 'Untitled Publication', wasReformatted: false, original: rawTitle || '' };
  }

  const trimmed = rawTitle.trim().replace(/\s+/g, ' ');
  const hasSpaces = trimmed.includes(' ');
  const hasUnderscores = trimmed.includes('_');
  const isAllUpper = trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);

  // Preserve well-formatted mixed-case titles verbatim
  if (hasSpaces && !hasUnderscores && !isAllUpper) {
    return { display: trimmed, wasReformatted: false, original: trimmed };
  }

  let normalized = trimmed
    .replace(/\.pdf$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();

  // Attempt clean dictionary segmentation for single-token ALL-CAPS blobs (e.g. PHYSICSBASEDSIMULATOR)
  if (!normalized.includes(' ') && normalized.length >= 10 && /^[A-Za-z]+$/.test(normalized)) {
    const segmented = segmentUppercaseToken(normalized);
    if (segmented && segmented.length > 1) {
      normalized = segmented.join(' ');
    }
  }

  const words = normalized.split(' ').filter(Boolean);
  const formatted = words.map((w, idx) => toReadableWord(w, idx)).join(' ');

  return {
    display: formatted,
    wasReformatted: formatted !== trimmed,
    original: trimmed
  };
}

/**
 * Detects whether an abstract is an auto-generated placeholder/fallback
 * rather than an author-supplied abstract.
 */
export function analyzePaperAbstract(paper) {
  const raw = (paper?.abstract || '').trim();
  const nlp = (paper?.nlp_summary || '').trim();

  const isPlaceholder =
    !raw ||
    /^Uploaded research paper:/i.test(raw) ||
    raw.length < 15;

  return {
    isMissingOrPlaceholder: isPlaceholder,
    manualAbstract: isPlaceholder ? null : raw,
    placeholderText: isPlaceholder && raw ? raw : null,
    extractedExcerpt: nlp || null
  };
}

/**
 * Cleans and deduplicates extracted keywords cleanly, capped for readable UI.
 */
export function cleanKeywords(keywords, maxItems = null) {
  if (!Array.isArray(keywords)) return { items: [], overflow: 0 };

  const seen = new Set();
  const cleaned = [];

  for (const raw of keywords) {
    if (typeof raw !== 'string') continue;
    const kw = raw.trim().toLowerCase().replace(/^#+/, '');
    if (kw.length < 3 || seen.has(kw)) continue;
    seen.add(kw);
    cleaned.push(kw);
  }

  if (maxItems && cleaned.length > maxItems) {
    return {
      items: cleaned.slice(0, maxItems),
      overflow: cleaned.length - maxItems
    };
  }

  return { items: cleaned, overflow: 0 };
}

/**
 * Extracts honest author list and provenance source from metadata_json.
 */
export function getPaperMetadataInfo(paper) {
  const meta = paper?.metadata_json && typeof paper.metadata_json === 'object' ? paper.metadata_json : {};
  const authors = Array.isArray(meta.authors)
    ? meta.authors.map((a) => String(a).trim()).filter(Boolean)
    : [];

  let sourceLabel = null;
  if (meta.source === 'arxiv') {
    sourceLabel = 'arXiv';
  } else if (meta.source) {
    sourceLabel = String(meta.source);
  } else if (paper?.uploaded_by || (paper?.document_url && !paper.document_url.startsWith('http'))) {
    sourceLabel = 'Institutional Upload';
  }

  return {
    authors,
    authorsDisplay: authors.length > 0 ? formatAuthorList(authors) : null,
    sourceLabel
  };
}

export function formatAuthorList(authors, maxVisible = 3) {
  if (!authors || authors.length === 0) return null;
  if (authors.length <= maxVisible) return authors.join(', ');
  return `${authors.slice(0, maxVisible).join(', ')} +${authors.length - maxVisible} more`;
}

export function formatDateReadable(value) {
  if (!value) return 'N/A';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'N/A';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function getDueRelativeLabel(dueDateStr, isReturned = false) {
  if (isReturned || !dueDateStr) return null;
  const due = new Date(dueDateStr);
  if (Number.isNaN(due.getTime())) return null;
  const diffDays = Math.ceil((due.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return `${Math.abs(diffDays)} day${Math.abs(diffDays) === 1 ? '' : 's'} overdue`;
  if (diffDays === 0) return 'Due today';
  return `Due in ${diffDays} day${diffDays === 1 ? '' : 's'}`;
}

export function getInitials(name) {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
