import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGithubSearchQuery,
  compareProposalAgainstSource,
  evaluateThreeScopeSimilarity,
} from './proposal-similarity.js';

const baseProposal = {
  title: 'Smart Campus Attendance & Face Recognition Portal',
  description: 'Automates classroom attendance tracking using facial recognition and real-time analytics dashboards for college faculty.',
  features: 'Live camera attendance, CSV export, student portal notifications',
  technologies: ['React', 'Python', 'PostgreSQL'],
  domain: 'Machine Learning',
  github_url: 'https://github.com/student-team/my-campus-attendance',
};

test('separates inside college, outside college, and worldwide matches', () => {
  const result = evaluateThreeScopeSimilarity({
    proposal: baseProposal,
    studentCollegeId: 1,
    excludeProjectId: 'draft-id',
    dbProjects: [
      {
        id: 'draft-id',
        college_id: 1,
        college_name: 'My College',
        title: baseProposal.title,
        description: baseProposal.description,
        technologies: baseProposal.technologies,
      },
      {
        id: 'inside-1',
        college_id: 1,
        college_name: 'My College',
        title: 'Campus Attendance Tracking App',
        description: 'Tracks classroom attendance using facial recognition and faculty dashboards.',
        technologies: ['React', 'Python'],
      },
      {
        id: 'outside-1',
        college_id: 2,
        college_name: 'PES University',
        title: 'Smart Face Recognition Attendance Portal',
        description: 'Automates college classroom attendance using facial recognition and analytics.',
        technologies: ['React', 'PostgreSQL'],
      },
      {
        id: 'outside-unrelated',
        college_id: 3,
        college_name: 'RV College',
        title: 'Blockchain Supply Chain Tracker',
        description: 'Tracks pharmaceutical cold chain logistics using smart contracts.',
        technologies: ['Solidity', 'Ethereum'],
      },
    ],
    externalReferences: [],
    worldwideGithubProjects: [
      {
        id: 999,
        name: 'campus-attendance-face-recognition',
        fullName: 'dev-world/campus-attendance-face-recognition',
        description: 'Classroom attendance tracking portal using Python facial recognition and React dashboard',
        url: 'https://github.com/dev-world/campus-attendance-face-recognition',
        stars: 420,
        language: 'Python',
        topics: ['attendance', 'face-recognition', 'react'],
      },
      {
        id: 1000,
        name: 'my-campus-attendance',
        fullName: 'student-team/my-campus-attendance',
        description: baseProposal.description,
        url: 'https://github.com/student-team/my-campus-attendance',
        stars: 0,
        language: 'JavaScript',
        topics: [],
      },
    ],
  });

  assert.equal(result.scopes.insideCollege.checkedCount, 1);
  assert.equal(result.scopes.outsideCollege.checkedCount, 2);
  assert.equal(result.scopes.worldwide.checkedCount, 1); // own repo excluded from live search

  assert.equal(result.scopes.insideCollege.matches.length, 1);
  assert.equal(result.scopes.insideCollege.matches[0].sourceType, 'inside_college');

  assert.equal(result.scopes.outsideCollege.matches.length, 1);
  assert.equal(result.scopes.outsideCollege.matches[0].college, 'PES University');

  assert.equal(result.scopes.worldwide.matches.length, 1);
  assert.equal(result.scopes.worldwide.matches[0].sourceTitle, 'dev-world/campus-attendance-face-recognition');
  assert.ok(result.overallSimilarity >= 20);
});

test('checks saved GitHub online references accurately even with large source code content', () => {
  const bigSourceCode = Array.from({ length: 400 }, (_, idx) => `const item_${idx} = renderComponent(${idx});`).join('\n');
  const result = evaluateThreeScopeSimilarity({
    proposal: baseProposal,
    studentCollegeId: 1,
    dbProjects: [],
    externalReferences: [
      {
        id: 'ref-1',
        title: 'campus-attendance-system',
        source_type: 'github',
        source_url: 'https://github.com/someone/campus-attendance-system',
        content_text: `PROJECT README:\nSmart campus attendance tracking using facial recognition and analytics dashboards.\n\nSOURCE CODE:\n${bigSourceCode}`,
      },
    ],
    worldwideGithubProjects: [],
  });

  assert.equal(result.scopes.worldwide.checkedCount, 1);
  assert.equal(result.scopes.worldwide.savedReferencesChecked, 1);
  assert.equal(result.scopes.worldwide.matches.length, 1);
  assert.ok(result.scopes.worldwide.matches[0].similarityPercentage >= 15);
});

test('flags identical proposal at > 90% and blocks submission', () => {
  const result = evaluateThreeScopeSimilarity({
    proposal: baseProposal,
    studentCollegeId: 1,
    dbProjects: [
      {
        id: 'copy-1',
        college_id: 1,
        college_name: 'My College',
        title: baseProposal.title,
        description: baseProposal.description,
        features: baseProposal.features,
        technologies: baseProposal.technologies,
        domain: baseProposal.domain,
      },
    ],
  });

  assert.ok(result.overallSimilarity > 90);
  assert.equal(result.submissionBlocked, true);
});

test('builds concise GitHub search query from proposal metadata', () => {
  const query = buildGithubSearchQuery(baseProposal);
  assert.ok(query.length > 0);
  assert.ok(query.toLowerCase().includes('campus'));
});

test('returns low similarity for unrelated source', () => {
  const { similarityPercentage } = compareProposalAgainstSource(baseProposal, {
    title: 'Solar Astronomy Telescope Calibration',
    description: 'Measures planetary orbits and deep space spectrography.',
    technologies: ['C++'],
  });
  assert.ok(similarityPercentage < 10);
});
