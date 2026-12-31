// ---------------------------------------------------------------------------
// Whether a document has text to read or to ask about — shared by the documents
// list and the detail page.
//
// A file's text is extracted after the upload. Until that finishes `extraction`
// is absent and the text request answers 404; once it finishes, `extraction`
// says how it went. `OK` and `TRUNCATED` leave text behind. So does any outcome
// of a document that reports a `textSource`: a PDF keeps its own text when its
// scanned pages could not be read. Otherwise the API stores no text, answers the
// text request with 404 and refuses a question about the document with 409.
// ---------------------------------------------------------------------------

/** The extraction outcomes that always leave text behind. */
const TEXT_OUTCOMES: ReadonlySet<string> = new Set(['OK', 'TRUNCATED']);

/** `indexStatus` values of a file whose text is still being produced. */
const EXTRACTION_RUNNING: ReadonlySet<string> = new Set([
  'PENDING_UPLOAD',
  'UPLOADED',
  'EXTRACTING',
]);

/** The parts of a document response these checks read; a response is assignable to it, and so are plain strings. */
interface DocumentTextState {
  indexStatus?: string | undefined;
  extraction?: { outcome?: string | undefined } | undefined;
  media?: unknown;
  /** Where the text came from. Absent while a file-backed document has no text. */
  textSource?: string | undefined;
}

/**
 * True for a document of a public-media type, which carries `media`: it holds an image and never has text (the API answers its
 * text request with 409 and refuses a replacement file once it has arrived).
 */
export function isPublicMediaDocument(doc: DocumentTextState | undefined): boolean {
  return doc?.media !== undefined && doc.media !== null;
}

/** True when the document has no text to read: extraction finished and left none, or it is a public-media document. */
export function hasNoExtractedText(doc: DocumentTextState | undefined): boolean {
  if (isPublicMediaDocument(doc)) return true;
  if (doc?.textSource) return false;
  const outcome = doc?.extraction?.outcome;
  return outcome !== undefined && !TEXT_OUTCOMES.has(outcome);
}

/** True while a file's text is still being extracted, so there is nothing to read or ask about yet. */
export function isTextExtractionRunning(doc: DocumentTextState | undefined): boolean {
  return (
    doc !== undefined &&
    doc.extraction === undefined &&
    doc.indexStatus !== undefined &&
    EXTRACTION_RUNNING.has(doc.indexStatus)
  );
}

/** Why a question about the document cannot be asked, or null when it can. */
export function askUnavailableReason(
  doc: DocumentTextState | undefined,
): 'noText' | 'pending' | null {
  if (hasNoExtractedText(doc)) return 'noText';
  if (isTextExtractionRunning(doc)) return 'pending';
  return null;
}
