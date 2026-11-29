
import { extractPdfText } from './external-projects.js';

const MAX_REPORT_BYTES = 20 * 1024 * 1024;
const MIN_REPORT_TEXT = 100;
const MAX_REPORT_TEXT = 80000;

export async function extractReportText(buffer, contentType) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('The report file is empty.');
  }

  if (buffer.length > MAX_REPORT_BYTES) {
    throw new Error('Report files must be 20 MB or smaller.');
  }

  let text = '';

  if (contentType === 'application/pdf') {
    text = await extractPdfText(buffer);
  } else if (
    contentType ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ buffer });
    text = result.value;
  } else {
    throw new Error('Only PDF and DOCX reports are supported.');
  }

  text = text.replace(/\s+/g, ' ').trim().slice(0, MAX_REPORT_TEXT);

  if (text.length < MIN_REPORT_TEXT) {
    throw new Error('The report does not contain enough readable text.');
  }

  return text;
}
