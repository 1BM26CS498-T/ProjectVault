
import test from 'node:test';
import assert from 'node:assert/strict';

import { compareReportAgainstSources } from './report-similarity.js';

const reportText = `
This project develops an intelligent retail sales forecasting
system using historical sales data and machine learning techniques.
The system analyzes customer purchasing patterns and identifies
seasonal trends to improve inventory planning and demand prediction.
The application processes historical datasets and generates useful
insights for retail business decision making.
`;

test('detects identical report content', () => {
  const result = compareReportAgainstSources(reportText, [
    {
      sourceType: 'college_project',
      sourceId: 'test-project-1',
      title: 'Existing Retail Project',
      contentText: reportText,
    },
  ]);

  assert.equal(result.overallSimilarity, 100);
  assert.equal(result.submissionBlocked, true);
  assert.ok(result.matches.length > 0);
});

test('does not match completely different content', () => {
  const result = compareReportAgainstSources(reportText, [
    {
      sourceType: 'online_reference',
      sourceId: 'test-reference-1',
      title: 'Astronomy Article',
      contentText: `
        The solar system contains several planets orbiting the sun.
        Astronomers study distant galaxies using powerful telescopes.
        Stars form inside clouds of gas and cosmic dust.
      `,
    },
  ]);

  assert.equal(result.overallSimilarity, 0);
  assert.equal(result.submissionBlocked, false);
});

test('blocks submission when similarity exceeds 90 percent', () => {
  const result = compareReportAgainstSources(reportText, [
    {
      sourceType: 'college_project',
      sourceId: 'test-project-2',
      title: 'Matching Project',
      contentText: reportText,
    },
  ]);

  assert.ok(result.overallSimilarity > 90);
  assert.equal(result.submissionBlocked, true);
});

test('returns zero similarity when there are no sources', () => {
  const result = compareReportAgainstSources(reportText, []);

  assert.equal(result.overallSimilarity, 0);
  assert.equal(result.submissionBlocked, false);
  assert.deepEqual(result.matches, []);
});
