
const SHINGLE_SIZE = 5;
const MIN_PARAGRAPH_WORDS = 20;

const boilerplatePatterns = [
  /^certificate of completion/i,
  /^declaration$/i,
  /^acknowledgement$/i,
  /^table of contents$/i,
  /^references$/i,
  /^bibliography$/i,
];

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}


function getParagraphs(text) {
  const normalized = String(text || '').trim();

  let paragraphs = normalized
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  // If extraction removed paragraph breaks, use overlapping text chunks.
  if (paragraphs.length <= 1) {
    const words = normalized.split(/\s+/).filter(Boolean);
    paragraphs = [];

    for (let i = 0; i < words.length; i += 60) {
      const chunk = words.slice(i, i + 80).join(' ');
      if (chunk) paragraphs.push(chunk);
    }
  }

  return paragraphs.filter((paragraph) => {
    if (paragraph.split(/\s+/).length < MIN_PARAGRAPH_WORDS) {
      return false;
    }

    return !boilerplatePatterns.some((pattern) =>
      pattern.test(paragraph),
    );
  });
}


function getShingles(text) {
  const words = normalizeText(text).split(' ').filter(Boolean);
  const shingles = new Set();

  for (let i = 0; i <= words.length - SHINGLE_SIZE; i += 1) {
    shingles.add(words.slice(i, i + SHINGLE_SIZE).join(' '));
  }

  return shingles;
}

function compareParagraphs(submittedText, sourceText) {
  const submittedShingles = getShingles(submittedText);
  const sourceShingles = getShingles(sourceText);

  if (submittedShingles.size === 0 || sourceShingles.size === 0) {
    return { similarity: 0, matchedExcerpt: null };
  }

  let matched = 0;

  for (const shingle of submittedShingles) {
    if (sourceShingles.has(shingle)) matched += 1;
  }

  return {
    similarity: (matched / submittedShingles.size) * 100,
    matched,
    total: submittedShingles.size,
  };
}

export function compareReportAgainstSources(submittedText, sources) {
  const paragraphs = getParagraphs(submittedText);
  const allSubmittedShingles = new Set();
  const matchedSubmittedShingles = new Set();
  const matches = [];

  for (const paragraph of paragraphs) {
    const paragraphShingles = getShingles(paragraph);

    for (const shingle of paragraphShingles) {
      allSubmittedShingles.add(shingle);
    }

    for (const source of sources) {
      const comparison = compareParagraphs(
        paragraph,
        source.contentText,
      );

      if (comparison.similarity >= 30) {
        const sourceShingles = getShingles(source.contentText);

        for (const shingle of paragraphShingles) {
          if (sourceShingles.has(shingle)) {
            matchedSubmittedShingles.add(shingle);
          }
        }

        matches.push({
          sourceType: source.sourceType,
          sourceId: source.sourceId,
          sourceTitle: source.title,
          sourceUrl: source.sourceUrl || null,
          similarityPercentage: Number(
            comparison.similarity.toFixed(2),
          ),
          matchedExcerpt: paragraph.slice(0, 500),
        });
      }
    }
  }

  const overallSimilarity = allSubmittedShingles.size === 0
    ? 0
    : (matchedSubmittedShingles.size / allSubmittedShingles.size) * 100;

  return {
    overallSimilarity: Number(overallSimilarity.toFixed(2)),
    submissionBlocked: overallSimilarity > 90,
    matches,
  };
}
