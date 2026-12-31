import { describe, expect, it } from 'vitest';
import {
  askUnavailableReason,
  hasNoExtractedText,
  isPublicMediaDocument,
  isTextExtractionRunning,
} from './documentText';

describe('documentText', () => {
  it.each(['OK', 'TRUNCATED'])('an extraction outcome of %s leaves text', (outcome) => {
    const doc = { indexStatus: 'INDEXED', extraction: { outcome } };
    expect(hasNoExtractedText(doc)).toBe(false);
    expect(askUnavailableReason(doc)).toBeNull();
  });

  it.each(['NO_TEXT', 'ENCRYPTED', 'UNSUPPORTED', 'TOO_LARGE', 'UNREADABLE', 'A_NEW_OUTCOME'])(
    'an extraction outcome of %s leaves no text',
    (outcome) => {
      const doc = { indexStatus: 'SKIPPED', extraction: { outcome } };
      expect(hasNoExtractedText(doc)).toBe(true);
      expect(askUnavailableReason(doc)).toBe('noText');
    },
  );

  it.each(['OCR_FAILED', 'OCR_NOT_FUNDED'])(
    'a PDF that ends %s has text only when it reports where its text came from',
    (outcome) => {
      const kept = { indexStatus: 'INDEXED', extraction: { outcome }, textSource: 'EXTRACTED' };
      expect(hasNoExtractedText(kept)).toBe(false);
      expect(askUnavailableReason(kept)).toBeNull();
      const none = { indexStatus: 'SKIPPED', extraction: { outcome } };
      expect(askUnavailableReason(none)).toBe('noText');
    },
  );

  it.each(['PENDING_UPLOAD', 'UPLOADED', 'EXTRACTING'])(
    'a file whose extraction has not reported yet is pending while it is %s',
    (indexStatus) => {
      const doc = { indexStatus };
      expect(isTextExtractionRunning(doc)).toBe(true);
      expect(askUnavailableReason(doc)).toBe('pending');
    },
  );

  it.each(['PENDING_INDEX', 'INDEXED', 'STORED', 'FAILED'])(
    'a document with no extraction reported is not pending when it is %s (text ingested, or extracted before the field existed)',
    (indexStatus) => {
      const doc = { indexStatus };
      expect(isTextExtractionRunning(doc)).toBe(false);
      expect(askUnavailableReason(doc)).toBeNull();
    },
  );

  it('a reported extraction ends the pending state', () => {
    expect(
      isTextExtractionRunning({ indexStatus: 'EXTRACTING', extraction: { outcome: 'OK' } }),
    ).toBe(false);
  });

  it('an unknown document has nothing to say', () => {
    expect(hasNoExtractedText(undefined)).toBe(false);
    expect(isTextExtractionRunning(undefined)).toBe(false);
    expect(askUnavailableReason(undefined)).toBeNull();
  });
});

describe('a public-media document (it carries `media`)', () => {
  it('has no text, so neither the text nor a question is offered', () => {
    const doc = { indexStatus: 'SKIPPED', media: { state: 'READY' } };
    expect(isPublicMediaDocument(doc)).toBe(true);
    expect(hasNoExtractedText(doc)).toBe(true);
    expect(askUnavailableReason(doc)).toBe('noText');
  });

  it('a document without `media` is not one', () => {
    expect(isPublicMediaDocument({ indexStatus: 'INDEXED' })).toBe(false);
    expect(isPublicMediaDocument({ media: null })).toBe(false);
    expect(isPublicMediaDocument(undefined)).toBe(false);
  });
});
