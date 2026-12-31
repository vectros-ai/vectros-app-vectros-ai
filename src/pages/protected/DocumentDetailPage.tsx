// ---------------------------------------------------------------------------
// DocumentDetailPage — read-only document view (path: `/documents/:documentId`).
//
// Shows a document's details (title, type, status, indexing mode, folder,
// ownership, file type/size, version, timestamps), its typed metadata (the
// schema-validated `payload`, labelled and ordered by the schema, with
// undeclared free-form keys as JSON), and its text body (when the document
// stored it — `getDocumentText`) in a rendered-Markdown / raw toggle view (see
// MarkdownView for the safety posture; large bodies default to raw). A
// "download original" action mints a short-lived signed URL on demand
// (`getDocumentDownloadUrl`) and opens it.
//
// Writes: edit metadata (title + folder via DocumentEditDialog), delete
// (confirm-gated), archive/restore (the document lifecycle `status` —
// archiving soft-retracts the document from search/recall while keeping it
// retrievable), and — for file-backed documents created with an `externalId` —
// "Replace file": re-initiating the upload with the same externalId re-issues
// a presigned URL to the SAME document, and the new bytes re-extract and
// re-index it. Renders inside RequireContext, so the active context is
// resolved.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import ArchiveOutlined from '@mui/icons-material/ArchiveOutlined';
import ArrowBack from '@mui/icons-material/ArrowBack';
import DeleteOutline from '@mui/icons-material/DeleteOutline';
import EditOutlined from '@mui/icons-material/EditOutlined';
import FileDownload from '@mui/icons-material/FileDownload';
import UnarchiveOutlined from '@mui/icons-material/UnarchiveOutlined';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import { FormattedDate, FormattedMessage, useIntl } from 'react-intl';
import {
  ApiErrorAlert,
  ConfirmDialog,
  LoadingBlock,
  MetaList,
  MetaRow,
  RequestIdCaption,
  fieldLabel,
  errorCodeOf,
  formatCellValue,
} from '@vectros-ai/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useActiveContextId, useActiveTenantId } from '../../auth';
import { vectrosApiClient } from '../../api/vectrosApi';
import type { FolderResponse } from '../../api/vectrosApi';
import { dataQueryKeys } from '../../lib/dataQueryKeys';
import {
  documentIndexStatusColor,
  documentIndexStatusLabel,
  documentStatusLabel,
} from '../../lib/documentLabels';
import { formatBytes } from '../../lib/formatBytes';
import { httpsUrlOrNull } from '../../lib/httpsUrl';
import { TOO_LARGE_MESSAGE, exceededUploadLimit } from '../../lib/uploadLimits';
import { presignedPutHeaders } from '../../lib/presignedUpload';
import { drainPages } from '../../lib/drainPages';
import { listAllSchemas } from '../../lib/listAllSchemas';
import {
  defaultTextView,
  isInlineViewableMarkdownFile,
  orderedPayloadFields,
} from '../../lib/documentTypes';
import { MarkdownView } from '../../components/MarkdownView';
import { DocumentEditDialog } from '../../components/DocumentEditDialog';
import { DocumentAskDrawer } from '../../components/DocumentAskDrawer';
import { VersionHistory } from '../../components/VersionHistory';
import { OwnershipScopeChips } from '../../components/OwnershipScopeChips';
import { IndexFailureAlert } from '../../components/IndexFailureAlert';
import { askUnavailableReason, hasNoExtractedText, isPublicMediaDocument, isTextExtractionRunning } from '../../lib/documentText';
import { useNavigateInPlace } from '../../lib/useNavigateInPlace';

// How often to re-read a document whose file text is still being extracted.
const EXTRACTION_POLL_MS = 3000;

export function DocumentDetailPage(): React.JSX.Element {
  const tenant = useActiveTenantId();
  const context = useActiveContextId();
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { documentId = '' } = useParams();
  const place = { tenant, context, id: documentId };
  const navigateInPlace = useNavigateInPlace(place);

  const [downloading, setDownloading] = useState(false);
  // Why the last download did not open: the link could not be fetched (worth retrying), or the API
  // returned an address that is not https and was refused (retrying cannot change that).
  // 'noMedia': an image with no download (rejected, still being processed, or taken down), which trying again does not change.
  const [downloadError, setDownloadError] = useState<'failed' | 'refused' | 'noMedia' | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  // The hidden file input driving "Replace file" (re-upload → re-index).
  const replaceInputRef = useRef<HTMLInputElement>(null);
  // A replacement file refused before any request (empty, or over the size limit): the message to show instead of the
  // generic replace error, which would wrongly suggest that trying again helps.
  const [replacePickError, setReplacePickError] = useState<'addDocument.fileEmpty' | (typeof TOO_LARGE_MESSAGE)[keyof typeof TOO_LARGE_MESSAGE] | null>(null);
  // The text card's view mode. null = "not chosen yet" — the effective view is
  // then derived from the Markdown-detection default once the text is known.
  const [textView, setTextView] = useState<'rendered' | 'raw' | null>(null);
  // File-mode docs have no stored text; viewing them in-app is opt-in per
  // document (a click fetches the original via its presigned URL).
  const [fileViewRequested, setFileViewRequested] = useState(false);

  // Same-route param changes reuse this component instance — start each
  // document with a fresh toggle + no pending file fetch.
  useEffect(() => {
    setTextView(null);
    setFileViewRequested(false);
  }, [documentId]);

  const documentQuery = useQuery({
    queryKey: dataQueryKeys.document(tenant, context, documentId),
    queryFn: () => vectrosApiClient(tenant, context).documents.getDocument({ id: documentId }),
    enabled: documentId !== '',
    // Right after an upload the text is not there yet; read the document again until extraction has finished.
    refetchInterval: (query) => (isTextExtractionRunning(query.state.data) ? EXTRACTION_POLL_MS : false),
  });

  // The document's schema resolves its typeName + drives the typed-metadata
  // panel. Cheap + cached (shared with the list surfaces); the view degrades
  // gracefully to raw payload JSON while loading or on failure.
  const schemasQuery = useQuery({
    queryKey: dataQueryKeys.schemas(tenant, context),
    queryFn: () => listAllSchemas(tenant, context),
  });

  // Folders feed the edit dialog's folder picker.
  const foldersQuery = useQuery({
    queryKey: dataQueryKeys.folders(tenant, context),
    queryFn: () =>
      drainPages<FolderResponse>((startFrom) =>
        vectrosApiClient(tenant, context).folders.listFolders(
          startFrom === undefined ? { limit: 100 } : { startFrom, limit: 100 },
        ),
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      vectrosApiClient(tenant, context).documents.deleteDocument({ id: documentId }),
    // The page can show another document when the answer comes.
    onMutate: () => ({
      ...place,
      typeName: (schemasQuery.data ?? []).find(
        (s) => s.id !== undefined && s.id === documentQuery.data?.schemaId,
      )?.typeName,
    }),
    onSuccess: (_data, _variables, madeIn) => {
      const { tenant, context, id, typeName } = madeIn;
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.documents(tenant, context) });
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.document(tenant, context, id) });
      // Land on the by-type view the user came from when the type is known
      // (mirrors the records explorer's delete).
      navigateInPlace(
        madeIn,
        typeName
          ? `/documents?type=${encodeURIComponent(typeName)}`
          : '/documents',
      );
    },
  });

  const doc = documentQuery.data;
  // A file the API could extract no text from keeps `storeText: true` but has no text to fetch, and while a file's
  // text is still being extracted the text request is a 404 as well.
  // A document of a public-media type holds an image and never has text; its file cannot be replaced once the upload has left
  // PENDING_UPLOAD. Known from its type (the document itself carries `media` only once the image has been processed).
  const docTypeIsPublicMedia = (schemasQuery.data ?? []).some(
    (s) => s.id !== undefined && s.id === doc?.schemaId && s.fileProfile === 'PUBLIC_MEDIA',
  );
  const publicMedia = isPublicMediaDocument(doc) || docTypeIsPublicMedia;
  const noTextExtracted = hasNoExtractedText(doc) || publicMedia;
  // The API gives an image a download only once it is processed (READY or PUBLISHED) and not taken down; in any other state the
  // page must not say what the download is, since there is none yet (or none at all).
  const imageDownloadable =
    publicMedia &&
    (doc?.media?.state === 'READY' || doc?.media?.state === 'PUBLISHED') &&
    !doc?.media?.takenDown;
  const textPending = isTextExtractionRunning(doc);
  const askUnavailable = publicMedia ? 'noText' : askUnavailableReason(doc);
  const hasText = doc?.storeText === true && !noTextExtracted && !textPending;

  // Archive / restore — the document lifecycle `status`. Archiving soft-
  // retracts the document (pulled from search + AI recall, kept + recoverable);
  // restoring re-indexes it. PATCH sends ONLY the status: merge-patch preserves
  // omitted fields, so no title carry-forward is needed.
  const statusMutation = useMutation({
    mutationFn: (status: 'ACTIVE' | 'ARCHIVED') =>
      vectrosApiClient(tenant, context).documents.patchDocument({ id: documentId, status }),
    onMutate: () => place,
    onSuccess: (_data, _variables, { tenant, context, id }) => {
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.document(tenant, context, id) });
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.documents(tenant, context) });
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.documentVersions(tenant, context, id) });
      setArchiveConfirmOpen(false);
    },
  });

  // Replace file — re-initiate the upload with the document's own externalId.
  // The API re-issues a presigned URL to the SAME document (idempotent by
  // externalId), and uploading new bytes re-extracts + re-indexes it. Only
  // possible when the document was created WITH an externalId — that key IS
  // the re-upload identity, so a document without one has no replace path.
  //
  // Compensation here is NARROWER than the add-document dialog's, and the
  // difference is the whole point. Usually this mints nothing: the externalId
  // matches, the API re-issues a URL to the document that already exists, and a
  // failed PUT leaves its stored file and extracted text alone — so deleting
  // would destroy a document the user already had. But the match is a lookup,
  // not a guarantee: if it MISSES (the document was deleted in another tab, or
  // its type binding moved) the API falls through and creates a BRAND NEW
  // document, which a failed PUT then strands exactly like the dialog's case.
  // So compensate on `created === true` and nothing else — the API's own
  // statement that this call, not an earlier one, brought the document into
  // existence.
  const replaceMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!doc?.externalId) throw new Error('document has no externalId');
      // Backstop mirror of the add-document guard: an oversize file would PUT
      // "successfully" then land in FAILED at index time with no explanation.
      const overLimit = exceededUploadLimit(file);
      if (overLimit !== null) {
        throw new Error(intl.formatMessage({ id: TOO_LARGE_MESSAGE[overLimit] }));
      }
      // The upload declares the file's exact length, which must be at least 1 byte.
      if (file.size === 0) {
        throw new Error(intl.formatMessage({ id: 'addDocument.fileEmpty' }));
      }
      const client = vectrosApiClient(tenant, context);
      const fileType = file.type || 'application/octet-stream';
      const issued = await client.documents.uploadDocument({
        fileName: file.name,
        fileType,
        // The exact byte length, which binds the upload (see the add-document dialog).
        size: file.size,
        externalId: doc.externalId,
        // A typed document's externalId lives in its type's namespace — the
        // re-upload must name the same schema to match the existing document
        // (instead of falling through to a fresh, schemaless create).
        ...(doc.schemaId ? { schemaId: doc.schemaId } : {}),
        // An untyped document has no schema to name, and the API refuses an externalId without one
        // unless an untyped document is confirmed as intended. Here it is: this page is showing one.
        ...(doc.schemaId ? {} : { confirmUntyped: true }),
      });
      try {
        // The URL came from the API and the bytes go to whatever it names, so only an https address is
        // used, and the value written to is the one that was checked.
        const uploadUrl = httpsUrlOrNull(issued.uploadUrl);
        if (!uploadUrl) throw new Error('upload did not return an https presigned URL');
        // PUT the raw bytes straight to S3 — the presigned URL is self-
        // authenticating, so NO Authorization header (one would break the
        // signature). Every header the response requires is part of the
        // signature, the Content-Type of a bound upload among them.
        const put = await fetch(uploadUrl, {
          method: 'PUT',
          headers: presignedPutHeaders(issued, fileType),
          body: file,
        });
        if (!put.ok) throw new Error(`file upload failed: ${put.status}`);
      } catch (replaceError) {
        // Only when the externalId lookup MISSED and this call minted a new
        // document (see the header). On the ordinary match `created` is false and
        // the document — the one this page is showing — is left strictly alone.
        if (issued.created === true && issued.id) {
          try {
            await client.documents.deleteDocument({ id: issued.id });
          } catch {
            // Best effort; the replace error is the one worth reporting.
          }
        }
        throw replaceError;
      }
    },
    onSuccess: () => {
      // Extraction/re-indexing is asynchronous — the refreshed document shows
      // the in-flight indexStatus; the stored text + preview refresh once done.
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.document(tenant, context, documentId) });
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.documents(tenant, context) });
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.documentText(tenant, context, documentId) });
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.documentFileText(tenant, context, documentId) });
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.documentVersions(tenant, context, documentId) });
    },
  });

  // Same-route navigation to another document: drop the previous document's replace outcome, so a message about a file picked
  // for one document is never shown on another.
  const resetReplace = replaceMutation.reset;
  useEffect(() => {
    setReplacePickError(null);
    resetReplace();
  }, [documentId, resetReplace]);

  const handleReplaceFilePicked = (file: File | undefined): void => {
    if (file) {
      const overLimit = exceededUploadLimit(file);
      const refused = file.size === 0 ? 'addDocument.fileEmpty' : overLimit !== null ? TOO_LARGE_MESSAGE[overLimit] : null;
      setReplacePickError(refused);
      if (refused) replaceMutation.reset();
      else replaceMutation.mutate(file);
    }
    // Allow re-picking the same file later (onChange fires only on change).
    if (replaceInputRef.current) replaceInputRef.current.value = '';
  };

  // Extracted text is a separate endpoint, fetched only when the document stored
  // it. Keyed independently so it caches/invalidates on its own.
  const textQuery = useQuery({
    queryKey: dataQueryKeys.documentText(tenant, context, documentId),
    queryFn: () => vectrosApiClient(tenant, context).documents.getDocumentText({ id: documentId }),
    enabled: documentId !== '' && hasText,
  });

  // The click-to-view path for file-mode Markdown docs (no stored text): mint
  // the short-lived presigned URL, then fetch the original client-side (the
  // upload bucket's CORS allows browser GETs). Enabled only after the user
  // asks — a page view must not silently pull the file.
  const fileViewEligible =
    doc !== undefined &&
    !hasText &&
    isInlineViewableMarkdownFile(doc.title, doc.fileType, doc.fileSize);
  const fileTextQuery = useQuery({
    queryKey: dataQueryKeys.documentFileText(tenant, context, documentId),
    queryFn: async () => {
      const res = await vectrosApiClient(tenant, context).documents.getDocumentDownloadUrl({
        id: documentId,
      });
      const url = httpsUrlOrNull(res.downloadUrl);
      if (!url) throw new Error('no https download URL');
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`file fetch failed: ${resp.status}`);
      return resp.text();
    },
    enabled: documentId !== '' && fileViewRequested && fileViewEligible,
  });

  // Audit-trail version history — its own query so a failure degrades to an
  // inline error without blocking the document view.
  const versionsQuery = useQuery({
    queryKey: dataQueryKeys.documentVersions(tenant, context, documentId),
    queryFn: async () => {
      // First page only; `hasMore` keeps a long audit trail from looking complete.
      const page = await vectrosApiClient(tenant, context).documents.getDocumentVersions({
        id: documentId,
      });
      return { versions: page.data ?? [], hasMore: page.nextCursor != null };
    },
    enabled: documentId !== '',
  });

  const handleDownload = async (): Promise<void> => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const res = await vectrosApiClient(tenant, context).documents.getDocumentDownloadUrl({
        id: documentId,
      });
      // Opened only when it is an https URL; the value written is the one that was checked.
      const url = httpsUrlOrNull(res.downloadUrl);
      if (url) {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        // An address that is present but not https is refused for good; no address at all is a failure
        // to get the link.
        setDownloadError(res.downloadUrl ? 'refused' : 'failed');
      }
    } catch (err) {
      setDownloadError(errorCodeOf(err) === 'NO_DOWNLOAD_FOR_MEDIA' ? 'noMedia' : 'failed');
    } finally {
      setDownloading(false);
    }
  };

  // Resolve the document's schema → typeName (undefined while schemas load, or
  // for a schemaless document).
  const docSchema = (schemasQuery.data ?? []).find(
    (s) => s.id !== undefined && s.id === documentQuery.data?.schemaId,
  );
  const typeName = docSchema?.typeName;

  // Back to the list, preserving the document's type so the list lands on the
  // by-type view the user came from (mirrors the records explorer).
  const backButton = (
    <Button
      component={RouterLink}
      to={typeName ? `/documents?type=${encodeURIComponent(typeName)}` : '/documents'}
      startIcon={<ArrowBack />}
      size="small"
      sx={{ alignSelf: 'flex-start' }}
    >
      <FormattedMessage id="documentDetail.back" />
    </Button>
  );

  if (documentQuery.isPending) {
    return (
      <Stack spacing={3}>
        {backButton}
        <LoadingBlock label={intl.formatMessage({ id: 'documentDetail.loading' })} />
      </Stack>
    );
  }

  if (documentQuery.isError || !doc) {
    return (
      <Stack spacing={3}>
        {backButton}
        <ApiErrorAlert error={documentQuery.error}>
          <FormattedMessage id="documentDetail.error" />
        </ApiErrorAlert>
      </Stack>
    );
  }

  // File-backed documents (those with a captured MIME type) can be downloaded.
  const isFileBacked = typeof doc.fileType === 'string' && doc.fileType.length > 0;

  // Typed metadata: the payload split into schema-declared fields (labelled +
  // ordered by the schema) and undeclared free-form pass-through keys (JSON).
  // Blank declared fields are dropped rather than rendered as dashes — sparse
  // payloads are the norm. A by-id GET carries the FULL payload even when list
  // responses externalize it, so this view is never the truncated subset.
  const payload = (doc.payload ?? {}) as Record<string, unknown>;
  const schemaFields = docSchema?.fields ?? [];
  const renderHints = docSchema?.renderHints;
  const declaredRows = orderedPayloadFields(schemaFields, renderHints)
    .map((f) => ({
      fieldId: f.fieldId,
      label: fieldLabel(f, renderHints),
      value: payload[f.fieldId],
    }))
    .filter((row) => row.value !== undefined && row.value !== null && row.value !== '');
  const declaredIds = new Set(schemaFields.map((f) => f.fieldId));
  const undeclaredEntries = Object.entries(payload).filter(([key]) => !declaredIds.has(key));
  const showMetadata = declaredRows.length > 0 || undeclaredEntries.length > 0;

  // The body text: the stored extracted text when the document kept it, else
  // the click-fetched original of a file-mode doc. The effective view is the
  // user's explicit toggle, else the detection default. Size = the API's byte
  // count when present (UTF-16 length under-counts multi-byte text, so it's
  // only the fallback).
  const text = hasText ? (textQuery.data?.text ?? '') : (fileTextQuery.data ?? '');
  const bodySizeBytes = (hasText ? doc.textBytes : doc.fileSize) ?? text.length;
  const effectiveTextView = textView ?? defaultTextView(doc.title, doc.fileType, bodySizeBytes);
  const bodyLoaded = hasText ? textQuery.isSuccess : fileTextQuery.isSuccess;

  return (
    <Stack spacing={3}>
      {backButton}

      {/* The folder drain feeds the edit dialog's picker. If it failed, the
          picker would offer an empty list, which reads as "no folders exist"
          and invites moving the document out of the folder it is in. */}
      {foldersQuery.isError && (
        <ApiErrorAlert error={foldersQuery.error}>
          <FormattedMessage id="documentDetail.foldersError" />
        </ApiErrorAlert>
      )}

      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', sm: 'row' },
          alignItems: { sm: 'flex-start' },
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h4" component="h1" sx={{ fontWeight: 700, wordBreak: 'break-word' }}>
            {doc.title && doc.title.length > 0
              ? doc.title
              : intl.formatMessage({ id: 'documentDetail.untitled' })}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ mt: 0.5, flexWrap: 'wrap' }}>
            {typeName && (
              <Typography variant="body2" color="text.secondary">
                {typeName}
              </Typography>
            )}
            <Typography variant="body2" color="text.secondary" sx={{ fontFamily: 'monospace' }}>
              {doc.id}
            </Typography>
          </Stack>
        </Box>
        <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
          <Tooltip
            title={askUnavailable ? intl.formatMessage({ id: `documents.askUnavailable.${askUnavailable}` }) : ''}
          >
            <span>
              <Button
                variant="outlined"
                size="small"
                disabled={askUnavailable !== null}
                onClick={() => setAskOpen(true)}
              >
                <FormattedMessage id="ai.docAsk.button" />
              </Button>
            </span>
          </Tooltip>
          <Button
            startIcon={<EditOutlined />}
            variant="outlined"
            size="small"
            onClick={() => setEditOpen(true)}
          >
            <FormattedMessage id="documentDetail.edit" />
          </Button>
          {doc.status === 'ARCHIVED' ? (
            <Button
              startIcon={<UnarchiveOutlined />}
              variant="outlined"
              size="small"
              onClick={() => statusMutation.mutate('ACTIVE')}
              disabled={statusMutation.isPending}
            >
              <FormattedMessage id="documentDetail.restore" />
            </Button>
          ) : (
            <Button
              startIcon={<ArchiveOutlined />}
              variant="outlined"
              size="small"
              onClick={() => setArchiveConfirmOpen(true)}
            >
              <FormattedMessage id="documentDetail.archive" />
            </Button>
          )}
          <Button
            startIcon={<DeleteOutline />}
            color="error"
            variant="outlined"
            size="small"
            onClick={() => setConfirmOpen(true)}
          >
            <FormattedMessage id="documentDetail.delete" />
          </Button>
        </Stack>
      </Box>

      {/* Archived state — say what it means and how to undo it. */}
      {doc.status === 'ARCHIVED' && (
        <Alert severity="warning">
          <FormattedMessage id="documentDetail.archivedBanner" />
        </Alert>
      )}
      {/* Restore failures surface here (archive failures show in its dialog). */}
      {statusMutation.isError && !archiveConfirmOpen && (
        <ApiErrorAlert error={statusMutation.error}>
          <FormattedMessage id="documentDetail.restoreError" />
        </ApiErrorAlert>
      )}

      {/* Metadata */}
      <Card>
        <CardContent>
          <Typography variant="h6" component="h2" sx={{ fontWeight: 700, mb: 1 }}>
            <FormattedMessage id="documentDetail.metaTitle" />
          </Typography>
          <MetaList>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldStatus' })}>
              {/* Lifecycle status (caller-controlled) + the processing state
                  as a chip — the same split the record detail shows. */}
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="body2">{documentStatusLabel(intl, doc.status)}</Typography>
                {doc.indexStatus && (
                  <Chip
                    size="small"
                    variant="outlined"
                    label={documentIndexStatusLabel(intl, doc.indexStatus)}
                    color={documentIndexStatusColor(doc.indexStatus)}
                  />
                )}
              </Stack>
              <IndexFailureAlert indexStatus={doc.indexStatus} indexFailure={doc.indexFailure} />
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldIndexMode' })}>
              <Typography variant="body2">{doc.indexMode ?? '—'}</Typography>
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldExternalId' })}>
              <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                {doc.externalId ?? '—'}
              </Typography>
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldFolder' })}>
              <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                {doc.folderId ?? '—'}
              </Typography>
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldOwner' })}>
              <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                {doc.userId ?? '—'}
              </Typography>
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldScopes' })}>
              <OwnershipScopeChips scopes={doc.scopes} />
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldType' })}>
              <Typography variant="body2">{doc.fileType ?? '—'}</Typography>
            </MetaRow>
            {/* What the file's content was detected as, which decides whether text is extracted; it can differ from the type
                declared at upload. Absent until extraction has run. */}
            {doc.detectedType && (
              <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldDetectedType' })}>
                <Typography variant="body2">{doc.detectedType}</Typography>
              </MetaRow>
            )}
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldSize' })}>
              <Typography variant="body2">{formatBytes(doc.fileSize)}</Typography>
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldVersion' })}>
              <Typography variant="body2">{doc.version ?? '—'}</Typography>
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldCreated' })}>
              <Typography variant="body2">
                {doc.createdAt ? (
                  <FormattedDate
                    value={doc.createdAt}
                    year="numeric"
                    month="short"
                    day="numeric"
                    hour="2-digit"
                    minute="2-digit"
                  />
                ) : (
                  '—'
                )}
              </Typography>
            </MetaRow>
            <MetaRow label={intl.formatMessage({ id: 'documentDetail.fieldUpdated' })}>
              <Typography variant="body2">
                {doc.lastModified ? (
                  <FormattedDate
                    value={doc.lastModified}
                    year="numeric"
                    month="short"
                    day="numeric"
                    hour="2-digit"
                    minute="2-digit"
                  />
                ) : (
                  '—'
                )}
              </Typography>
            </MetaRow>
          </MetaList>

          {isFileBacked && (
            <Stack spacing={1} sx={{ mt: 2 }}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap' }}>
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<FileDownload />}
                  onClick={() => void handleDownload()}
                  disabled={downloading}
                >
                  <FormattedMessage
                    id={
                      downloading
                        ? 'documentDetail.downloading'
                        : publicMedia
                          ? 'documentDetail.downloadImage'
                          : 'documentDetail.download'
                    }
                  />
                </Button>
                {/* Replace file (re-upload → re-extract → re-index). Keyed on the
                    document's externalId, so a document created without one has
                    no replace path — teach that instead of hiding the action. */}
                <input
                  ref={replaceInputRef}
                  type="file"
                  hidden
                  aria-label={intl.formatMessage({ id: 'documentDetail.replaceFileAria' })}
                  onChange={(e) => handleReplaceFilePicked(e.target.files?.[0])}
                />
                {publicMedia && doc.indexStatus !== 'PENDING_UPLOAD' ? null : doc.externalId ? (
                  <Button
                    variant="outlined"
                    size="small"
                    startIcon={<UploadFileIcon />}
                    onClick={() => replaceInputRef.current?.click()}
                    disabled={replaceMutation.isPending}
                  >
                    <FormattedMessage
                      id={
                        replaceMutation.isPending
                          ? 'documentDetail.replaceFileUploading'
                          : 'documentDetail.replaceFile'
                      }
                    />
                  </Button>
                ) : (
                  <Tooltip title={intl.formatMessage({ id: 'documentDetail.replaceFileNoExternalId' })}>
                    {/* span: MUI tooltips need an enabled wrapper around a disabled button */}
                    <span>
                      <Button variant="outlined" size="small" startIcon={<UploadFileIcon />} disabled>
                        <FormattedMessage id="documentDetail.replaceFile" />
                      </Button>
                    </span>
                  </Tooltip>
                )}
              </Stack>
              {downloadError && (
                <Alert severity="error" role="alert" sx={{ alignSelf: 'flex-start' }}>
                  <FormattedMessage
                    id={
                      downloadError === 'refused'
                        ? 'documentDetail.downloadRefused'
                        : downloadError === 'noMedia'
                          ? 'documentDetail.downloadNoMedia'
                          : 'documentDetail.downloadError'
                    }
                  />
                </Alert>
              )}
              {replaceMutation.isSuccess && (
                <Alert severity="success" sx={{ alignSelf: 'flex-start' }}>
                  <FormattedMessage id="documentDetail.replaceFileSuccess" />
                </Alert>
              )}
              {replacePickError && (
                <Alert severity="error" role="alert" sx={{ alignSelf: 'flex-start' }}>
                  <FormattedMessage id={replacePickError} />
                </Alert>
              )}
              {replaceMutation.isError && (
                <ApiErrorAlert error={replaceMutation.error}>
                  <FormattedMessage
                    id={
                      errorCodeOf(replaceMutation.error) === 'PUBLIC_MEDIA_IMMUTABLE'
                        ? 'documentDetail.replaceFilePublicMedia'
                        : 'documentDetail.replaceFileError'
                    }
                  />
                </ApiErrorAlert>
              )}
            </Stack>
          )}
        </CardContent>
      </Card>

      {/* Typed metadata — the document's structured payload: schema-declared
          fields labelled/ordered by the schema, free-form keys as JSON. */}
      {showMetadata && (
        <Card>
          <CardContent>
            <Typography variant="h6" component="h2" sx={{ fontWeight: 700, mb: 1 }}>
              <FormattedMessage id="documentDetail.metadataTitle" />
            </Typography>
            {declaredRows.length > 0 && (
              <MetaList>
                {declaredRows.map((row) => (
                  <MetaRow key={row.fieldId} label={row.label}>
                    <Typography variant="body2">{formatCellValue(row.value)}</Typography>
                  </MetaRow>
                ))}
              </MetaList>
            )}
            {undeclaredEntries.length > 0 && (
              <>
                {declaredRows.length > 0 && (
                  <Typography variant="subtitle2" sx={{ mt: 2, mb: 0.5 }}>
                    <FormattedMessage id="documentDetail.metadataOther" />
                  </Typography>
                )}
                <Box
                  component="pre"
                  sx={{
                    m: 0,
                    p: 2,
                    borderRadius: 1,
                    backgroundColor: 'action.hover',
                    overflowX: 'auto',
                    fontSize: '0.8125rem',
                    fontFamily: 'monospace',
                  }}
                >
                  {JSON.stringify(Object.fromEntries(undeclaredEntries), null, 2)}
                </Box>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Text body — rendered-Markdown / raw toggle over the stored text. */}
      <Card>
        <CardContent>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              mb: 1,
            }}
          >
            <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
              <FormattedMessage id="documentDetail.textTitle" />
            </Typography>
            {bodyLoaded && text.length > 0 && (
              <ToggleButtonGroup
                size="small"
                exclusive
                value={effectiveTextView}
                onChange={(_e, next: 'rendered' | 'raw' | null) => {
                  if (next !== null) setTextView(next);
                }}
                aria-label={intl.formatMessage({ id: 'documentDetail.viewAria' })}
              >
                <ToggleButton value="rendered">
                  <FormattedMessage id="documentDetail.viewRendered" />
                </ToggleButton>
                <ToggleButton value="raw">
                  <FormattedMessage id="documentDetail.viewRaw" />
                </ToggleButton>
              </ToggleButtonGroup>
            )}
          </Box>
          {!hasText && !fileViewRequested ? (
            // No stored text: a viewable file-mode doc gets a positive
            // click-to-view offer (the content IS the file — don't lead with
            // a storage-internals disclaimer); everything else explains why
            // there's nothing to show, with download as the remaining path.
            <Stack spacing={1} alignItems="flex-start">
              <Typography variant="body2" color="text.secondary">
                <FormattedMessage
                  id={
                    fileViewEligible
                      ? 'documentDetail.fileViewIntro'
                      : publicMedia
                        ? imageDownloadable
                          ? 'documentDetail.imageNoText'
                          : 'documentDetail.imageNoTextOnly'
                        : noTextExtracted
                          ? 'documentDetail.textNotExtracted'
                        : textPending
                          ? 'documentDetail.textPending'
                          : 'documentDetail.textNotStored'
                  }
                />
              </Typography>
              {fileViewEligible && (
                <Button variant="outlined" size="small" onClick={() => setFileViewRequested(true)}>
                  <FormattedMessage id="documentDetail.fileViewLoad" />
                </Button>
              )}
            </Stack>
          ) : (hasText ? textQuery.isPending : fileTextQuery.isPending) ? (
            <LoadingBlock
              label={intl.formatMessage({ id: 'documentDetail.textLoading' })}
              py={3}
              size={24}
            />
          ) : hasText && textQuery.isError ? (
            <ApiErrorAlert error={textQuery.error}>
              <FormattedMessage id="documentDetail.textError" />
            </ApiErrorAlert>
          ) : !hasText && fileTextQuery.isError ? (
            <ApiErrorAlert error={fileTextQuery.error}>
              <FormattedMessage id="documentDetail.fileViewError" />
            </ApiErrorAlert>
          ) : text.length > 0 && effectiveTextView === 'rendered' ? (
            <MarkdownView>{text}</MarkdownView>
          ) : (
            <Box
              component="pre"
              sx={{
                m: 0,
                p: 2,
                borderRadius: 1,
                backgroundColor: 'action.hover',
                overflowX: 'auto',
                maxHeight: 480,
                overflowY: 'auto',
                fontSize: '0.8125rem',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
              }}
            >
              {text.length > 0 ? text : intl.formatMessage({ id: 'documentDetail.textEmpty' })}
            </Box>
          )}
        </CardContent>
      </Card>

      {/* Audit-trail history */}
      <Card component="section" aria-label={intl.formatMessage({ id: 'history.title' })}>
        <CardContent>
          <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
            <FormattedMessage id="history.title" />
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            <FormattedMessage id="history.subtitle" />
          </Typography>
          {versionsQuery.isPending ? (
            <LoadingBlock label={intl.formatMessage({ id: 'history.loading' })} py={3} size={24} />
          ) : versionsQuery.isError ? (
            <ApiErrorAlert error={versionsQuery.error}>
              <FormattedMessage id="history.error" />
            </ApiErrorAlert>
          ) : (
            <VersionHistory
              versions={versionsQuery.data.versions}
              hasMore={versionsQuery.data.hasMore}
            />
          )}
        </CardContent>
      </Card>

      <DocumentEditDialog
        open={editOpen}
        document={doc}
        schema={docSchema}
        folders={foldersQuery.data ?? []}
        onClose={() => setEditOpen(false)}
      />

      {doc.id && (
        <DocumentAskDrawer
          open={askOpen}
          documentId={doc.id}
          documentTitle={doc.title}
          onClose={() => setAskOpen(false)}
        />
      )}

      {/* Archive is reversible but changes search visibility — confirm it and
          say exactly what happens (restore is one click, no confirm). */}
      <ConfirmDialog
        open={archiveConfirmOpen}
        onClose={() => {
          setArchiveConfirmOpen(false);
          statusMutation.reset(); // drop a prior failure so reopening starts clean
        }}
        onConfirm={() => statusMutation.mutate('ARCHIVED')}
        pending={statusMutation.isPending}
        title={<FormattedMessage id="documentDetail.archiveConfirmTitle" />}
        body={
          <FormattedMessage
            id="documentDetail.archiveConfirmBody"
            values={{
              title:
                doc.title && doc.title.length > 0
                  ? doc.title
                  : intl.formatMessage({ id: 'documentDetail.untitled' }),
            }}
          />
        }
        confirmLabel={<FormattedMessage id="documentDetail.archiveConfirm" />}
        cancelLabel={<FormattedMessage id="documentDetail.deleteCancel" />}
        error={
          statusMutation.isError ? (
            <>
              <FormattedMessage id="documentDetail.archiveError" />
              <RequestIdCaption error={statusMutation.error} />
            </>
          ) : undefined
        }
      />

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          deleteMutation.reset(); // drop a prior failure so reopening starts clean
        }}
        onConfirm={() => deleteMutation.mutate()}
        pending={deleteMutation.isPending}
        title={<FormattedMessage id="documentDetail.deleteConfirmTitle" />}
        body={<FormattedMessage id="documentDetail.deleteConfirmBody" />}
        confirmLabel={<FormattedMessage id="documentDetail.deleteConfirm" />}
        cancelLabel={<FormattedMessage id="documentDetail.deleteCancel" />}
        error={
          deleteMutation.isError ? (
            <>
              <FormattedMessage id="documentDetail.deleteError" />
              <RequestIdCaption error={deleteMutation.error} />
            </>
          ) : undefined
        }
      />
    </Stack>
  );
}
