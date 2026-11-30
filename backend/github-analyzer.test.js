import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareCodebases,
  compareProjectFeatures,
  extractCodeFeaturesAndStats,
  extractStudentKeyFeatures,
  parseReadmeFeatures,
} from './github-analyzer.js';
import {
  classifySimilarityBand,
  evaluateThreeScopeSimilarity,
} from './proposal-similarity.js';

test('extracts student key features from both features field and embedded description section', () => {
  const fromField = extractStudentKeyFeatures({
    features: 'Live attendance camera\nCSV attendance export\nRole-based faculty dashboard',
  });
  assert.equal(fromField.length, 3);
  assert.equal(fromField[0].label, 'Live attendance camera');

  const fromDesc = extractStudentKeyFeatures({
    description: 'Domain: Web\n\nProblem Statement:\nManual logs\n\nKey Features:\n- Automated QR check-in\n- PDF report export',
  });
  assert.equal(fromDesc.length, 2);
  assert.equal(fromDesc[1].label, 'PDF report export');
});

test('extracts README features and code capabilities from repository files', () => {
  const readmeFeatures = parseReadmeFeatures(`
# Smart Vault
## Features
- Role-based authentication for students and faculty
- Plagiarism similarity checker with 5-word shingles
`);
  assert.equal(readmeFeatures.length, 2);

  const codeStats = extractCodeFeaturesAndStats([
    {
      path: 'package.json',
      content: JSON.stringify({ dependencies: { express: '^5.0.0', nodemailer: '^7.0.0' } }),
    },
    {
      path: 'backend/server.js',
      content: `
        app.post('/api/projects/analyze', async (req, res) => {
          const similarity = compareReports(req.body);
          await transporter.sendMail({ to: req.body.email });
          res.json({ similarity });
        });
      `,
    },
    {
      path: 'frontend/src/pages/AnalyticsDashboardPage.jsx',
      content: 'export default function AnalyticsDashboardPage() { return <div>Analytics</div>; }',
    },
  ]);

  assert.ok(codeStats.capabilityKeys.has('similarity_check'));
  assert.ok(codeStats.capabilityKeys.has('email_notifications'));
  assert.ok(codeStats.discoveredRoutes.includes('/api/projects/analyze'));
  assert.ok(codeStats.discoveredPages.includes('Analytics Dashboard'));
});

test('compareCodebases detects copied code > 90% and distinct code much lower', () => {
  const sampleFiles = [
    {
      path: 'backend/attendanceEngine.js',
      content: `
        export function processClassroomFrame(videoFrame, registeredFaces) {
          const detectedStudents = [];
          for (const candidate of registeredFaces) {
            const distance = computeFaceEmbeddingDistance(videoFrame, candidate.encoding);
            if (distance < 0.48) detectedStudents.push(candidate.usn);
          }
          return exportCsvAttendanceReport(detectedStudents);
        }
      `,
    },
  ];
  const statsA = extractCodeFeaturesAndStats(sampleFiles);
  const statsB = extractCodeFeaturesAndStats(sampleFiles);
  const identical = compareCodebases(statsA, statsB);

  assert.equal(identical.comparedWithSourceCode, true);
  assert.ok(identical.codeSimilarityPercentage >= 95);

  const statsOther = extractCodeFeaturesAndStats([
    {
      path: 'contracts/SupplyTracker.sol',
      content: `
        contract ColdChainShipment {
          mapping(uint256 => address) public temperatureLoggers;
          function recordSensorReading(uint256 batchId, int256 celsius) external {
            emit TelemetryUpdated(batchId, celsius);
          }
        }
      `,
    },
  ]);
  const different = compareCodebases(statsA, statsOther);
  assert.equal(different.comparedWithSourceCode, true);
  assert.ok(different.codeSimilarityPercentage < 15);
});

test('compareProjectFeatures separates shared features vs new proposal-only features', () => {
  const proposal = {
    title: 'Smart Library & RFID Book Issue System',
    features: 'RFID book checkout\nWhatsApp overdue alerts\nAI reading recommender',
  };
  const previous = {
    title: 'Campus Library Circulation App',
    features: 'RFID book checkout\nBarcode catalog search',
  };

  const diff = compareProjectFeatures({
    proposalProject: proposal,
    previousProject: previous,
  });

  assert.equal(diff.sharedFeatures.length, 1);
  assert.match(diff.sharedFeatures[0].proposalFeature, /RFID/i);
  assert.equal(diff.proposalOnlyFeatures.length, 2);
  assert.ok(diff.proposalOnlyFeatures.some((f) => f.label.includes('WhatsApp')));
  assert.equal(diff.previousOnlyFeatures.length, 1);
  assert.match(diff.previousOnlyFeatures[0].label, /Barcode/i);
});

test('evaluateThreeScopeSimilarity flags copied GitHub source code >90% even when proposal text differs, and surfaces 85-90% teacher approval band', () => {
  const sharedFiles = [
    {
      path: 'src/plagiarismScanner.js',
      content: `
        export function calculateJaccardAndShingleMatrix(documentTokens, archiveCorpus) {
          const ngramWindows = buildConsecutiveNgramWindows(documentTokens, 5);
          const matchedOffsets = locateMatchedOffsets(ngramWindows, archiveCorpus);
          return computeFinalPercentageScore(matchedOffsets, ngramWindows.length);
        }
      `,
    },
  ];
  const snapA = {
    repoUrl: 'https://github.com/student/new-scanner',
    ...extractCodeFeaturesAndStats(sharedFiles),
    readmeFeatures: [],
  };
  const snapB = {
    repoUrl: 'https://github.com/senior/old-scanner',
    ...extractCodeFeaturesAndStats(sharedFiles),
    readmeFeatures: [],
  };

  const res = evaluateThreeScopeSimilarity({
    proposal: {
      title: 'Academic Document Originality Reviewer',
      description: 'Checks term papers uploaded by students.',
      features: 'PDF upload queue\nTeacher review notes',
      technologies: ['Node.js'],
      github_url: 'https://github.com/student/new-scanner',
    },
    studentCollegeId: 1,
    dbProjects: [
      {
        id: 'prev-proj-1',
        college_id: 1,
        college_name: 'BMSCE',
        title: 'Plagiarism Audit Suite',
        description: 'Audits institutional engineering submissions.',
        features: 'PDF upload queue',
        technologies: ['Node.js'],
        github_url: 'https://github.com/senior/old-scanner',
      },
    ],
    proposalRepoSnapshot: snapA,
    repoSnapshotsByUrl: {
      'https://github.com/student/new-scanner': snapA,
      'https://github.com/senior/old-scanner': snapB,
    },
  });

  assert.ok(res.overallSimilarity > 90);
  assert.equal(res.submissionBlocked, true);
  assert.equal(res.reviewBand, 'blocked_over_90');
  assert.ok(res.topMatch.codeComparison.comparedWithSourceCode);
  assert.ok(res.topMatch.codeComparison.codeSimilarityPercentage >= 95);
  assert.ok(res.topMatch.featureComparison.proposalOnlyFeatures.some((f) => /Teacher review notes/i.test(f.label)));

  assert.equal(classifySimilarityBand(87.5), 'warning_85_90');
  assert.equal(classifySimilarityBand(91.2), 'blocked_over_90');
  assert.equal(classifySimilarityBand(62), 'clear_under_85');
});
