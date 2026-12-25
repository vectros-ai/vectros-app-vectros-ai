// ---------------------------------------------------------------------------
// AddDocumentDialog — create a document (document writes).
//
// Two modes:
//   - Upload a file: uploadDocument() returns a presigned S3 PUT URL; we PUT the
//     raw bytes straight to it (no Authorization header — the URL is self-
//     authenticating). The document then indexes asynchronously (PENDING_INDEX).
//     The two steps are not one transaction, so a failed PUT compensates: the
//     document this call created is deleted again (best effort) rather than left
//     behind with no file in it. A document merely MATCHED by externalId is never
//     deleted — it predates the call, and the response carries no way to tell a
//     real one from an earlier failure's leftover.
//   - Ingest text: ingestDocument() stores supplied text directly.
//
// Both place the document in the selected folder (or the context's default root)
// and pick an index mode (HYBRID recommended). An optional TYPE binds the
// document to a document-surface schema: its declared fields render as a typed
// metadata form (validated on save, queryable as search filters). An optional
// EXTERNAL ID makes the create idempotent (and is the key for "Replace file"
// later): repeating a create with the same externalId returns the EXISTING
// document — for text ingest the submitted content is then NOT applied unless
// "update if it exists" (the `upsert` flag) is on, so that outcome is surfaced
// loudly rather than closing as if it saved; a re-upload always replaces the
// file and re-indexes. Owns its mutation + documents-query invalidation.
// Scoped to the active (tenant, context) by the bearer token.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import type { SelectChangeEvent } from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import {
  ApiErrorAlert,
  RecordFormFields,
  SubmitButton,
  coerceFieldValue,
  distinctTypes,
  extractErrorMessage,
  isReservedPayloadKey,
  schemasForSurface,
  validateFields,
  withField,
} from '@vectros-ai/react';
import { FormattedMessage, useIntl } from 'react-intl';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useActiveContextId, useActiveTenantId } from '../auth';
import { vectrosApiClient } from '../api/vectrosApi';
import type { FolderResponse } from '../api/vectrosApi';
import { dataQueryKeys } from '../lib/dataQueryKeys';
import { formatBytes } from '../lib/formatBytes';
import { httpsUrlOrNull } from '../lib/httpsUrl';
import { listAllSchemas } from '../lib/listAllSchemas';
import { presignedPutHeaders } from '../lib/presignedUpload';
import { TOO_LARGE_MESSAGE, exceededUploadLimit } from '../lib/uploadLimits';
import { folderMenuItems } from './folderMenuItems';
import { OwnershipScopeField } from './OwnershipScopeField';
import type { OwnershipScopeSelection } from './OwnershipScopeField';

const NO_FOLDER = '';
const NO_TYPE = '';
const INDEX_MODES = ['HYBRID', 'SEMANTIC', 'TEXT'] as const;
type IndexMode = (typeof INDEX_MODES)[number];

interface AddDocumentDialogProps {
  readonly open: boolean;
  readonly folders: ReadonlyArray<FolderResponse>;
  /** Folder to pre-select as the upload target (the list's current folder). */
  readonly defaultFolderId?: string | undefined;
  /** Document type to pre-select — the list's active type view. */
  readonly defaultTypeName?: string | undefined;
  readonly onClose: () => void;
}

/** The image types a public-media type accepts when it names none. */
const PUBLIC_MEDIA_DEFAULT_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function AddDocumentDialog({
  open,
  folders,
  defaultFolderId,
  defaultTypeName,
  onClose,
}: AddDocumentDialogProps): React.JSX.Element {
  const tenant = useActiveTenantId();
  const context = useActiveContextId();
  const intl = useIntl();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<'upload' | 'ingest'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [indexMode, setIndexMode] = useState<IndexMode>('HYBRID');
  // File-upload text-retention choice (upload mode only; fixed at ingest and
  // immutable after). Default true — keep the extracted text retrievable and
  // answerable. Text ingest always retains its body, so this does not apply there.
  const [storeText, setStoreText] = useState(true);
  const [folderId, setFolderId] = useState<string>(NO_FOLDER);
  // The chosen document TYPE, not a schema id — a type can have more than one
  // schema (a lineage's shared base plus the caller's own `basedOn` variant),
  // so the picker offers one option per distinct type name and the actual
  // schema to bind is resolved separately below.
  const [selectedTypeName, setSelectedTypeName] = useState<string>(NO_TYPE);
  // Whether the user has looked at the Type list. The selector DEFAULTS to "Untyped", so a value nobody
  // touched is a default, not a choice; see `needsExplicitType`.
  const [typeTouched, setTypeTouched] = useState(false);
  // Typed metadata (the document `payload`), edited via the schema-driven form
  // when a type is selected. Reset alongside the type — fields belong to it.
  const [payload, setPayload] = useState<Record<string, unknown>>({});
  const [externalId, setExternalId] = useState('');
  const [upsert, setUpsert] = useState(false);
  // Ownership scopes for text ingest (the file-upload path inherits identity).
  const [scopeSel, setScopeSel] = useState<OwnershipScopeSelection>({
    scopes: undefined,
    valid: true,
  });
  // Set when a text ingest matched an existing externalId WITHOUT upsert — the
  // submitted content was NOT applied, which must not look like a save.
  const [existingUnchanged, setExistingUnchanged] = useState(false);

  // Document-surface types drive the optional Type picker. Shared query key —
  // cached with every other schema consumer; on failure the picker simply
  // hides (untyped creates keep working).
  const schemasQuery = useQuery({
    queryKey: dataQueryKeys.schemas(tenant, context),
    queryFn: () => listAllSchemas(tenant, context),
  });
  const docTypes = schemasForSurface(schemasQuery.data ?? [], 'document');
  // One picker option per distinct type name — never one per schema row (a
  // base + the caller's own variant would otherwise render two
  // indistinguishable, identically-labeled options for the same type).
  const docTypeOptions = distinctTypes(docTypes);
  // An External ID on a document left at the defaulted "Untyped", while the Type list is on screen and was
  // never opened: ask for an explicit choice instead of confirming one on the user's behalf. While the types
  // are still loading, or if loading them failed, the list is not on screen, so that counts too: a tenant that
  // has types must not be confirmed untyped because the answer was slow or never came.
  const needsExplicitType =
    (docTypes.length > 0 || schemasQuery.isPending || schemasQuery.isError) &&
    selectedTypeName === NO_TYPE &&
    externalId.trim() !== '' &&
    !typeTouched;
  // The schema that actually governs `selectedTypeName` for THIS caller,
  // resolved by name through the API's ownership-shadowing walk (the caller's
  // own variant when one exists, otherwise the shared base) — never picked
  // out of the raw list above, which is ambiguous once a type has more than
  // one schema.
  const resolvedSchemaQuery = useQuery({
    queryKey: dataQueryKeys.schemaByType(tenant, context, selectedTypeName),
    queryFn: async () =>
      (
        await vectrosApiClient(tenant, context).schemas.listSchemas({ recordType: selectedTypeName })
      ).data?.[0],
    enabled: selectedTypeName !== NO_TYPE,
  });
  const activeSchema = resolvedSchemaQuery.data;
  // A public-media type holds images: a file upload only, never indexed and with no text. The API refuses a text document of it
  // and a document-level indexMode; there is no text to keep either, so the form offers none of the three for it.
  const isPublicMedia = activeSchema?.fileProfile === 'PUBLIC_MEDIA';
  // Reserved identifier keys (externalId / ownership ids) are top-level
  // document fields, never payload entries — keep them out of the form.
  const schemaFields = (activeSchema?.fields ?? []).filter(
    (f) => !isReservedPayloadKey(f.fieldId),
  );
  const fieldErrors = activeSchema ? validateFields(schemaFields, payload) : {};

  // A public-media type takes a file only: picking one while in text mode switches to the upload.
  useEffect(() => {
    if (isPublicMedia && mode === 'ingest') setMode('upload');
  }, [isPublicMedia, mode]);

  // Reset the form each time the dialog opens, defaulting the target folder to
  // the folder the list is currently viewing (so adding from a folder lands the
  // document there) — falling back to the context root when viewing all.
  useEffect(() => {
    if (!open) return;
    setMode('upload');
    setFile(null);
    setTitle('');
    setText('');
    setIndexMode('HYBRID');
    setStoreText(true);
    setFolderId(defaultFolderId ?? NO_FOLDER);
    // Adding from a by-type view pre-selects that type (still changeable).
    setSelectedTypeName(defaultTypeName ?? NO_TYPE);
    setTypeTouched(false);
    setPayload({});
    setExternalId('');
    setUpsert(false);
    setExistingUnchanged(false);
  }, [open, defaultFolderId, defaultTypeName]);

  const mutation = useMutation({
    mutationFn: async (): Promise<{ ingestReturnedExisting: boolean }> => {
      const client = vectrosApiClient(tenant, context);
      const folderPart = folderId === NO_FOLDER ? {} : { folderId };
      const externalIdPart = externalId.trim() === '' ? {} : { externalId: externalId.trim() };
      // Typed create: bind the RESOLVED schema (never a raw picker id — see
      // resolvedSchemaQuery above) and send the form-authored metadata
      // (validated against the schema server-side).
      const resolvedSchemaId = activeSchema?.id;
      const typePart =
        selectedTypeName === NO_TYPE || !resolvedSchemaId ? {} : { schemaId: resolvedSchemaId };
      const payloadPart =
        selectedTypeName !== NO_TYPE && Object.keys(payload).length > 0 ? { payload } : {};
      // The API refuses an externalId that arrives without a schemaId unless the caller confirms an untyped
      // document is intended (externalId is unique per schema, so a forgotten type would otherwise mint a
      // second, untyped copy). The Type selector defaults to "Untyped", so that default alone is NOT a
      // confirmation: the flag goes out once the user has made the choice, or when there is no choice to make
      // (the tenant has no document types). `needsExplicitType` holds the submit back until then.
      const confirmUntypedPart =
        selectedTypeName === NO_TYPE && externalId.trim() !== '' && !needsExplicitType
          ? { confirmUntyped: true }
          : {};

      if (mode === 'upload') {
        if (!file) throw new Error('no file selected');
        // Backstop the UI guard (canSubmit) so an oversize file can never reach
        // the presigned PUT (which would 200 then fail at index time).
        const overLimit = exceededUploadLimit(file);
        if (overLimit !== null) {
          throw new Error(intl.formatMessage({ id: TOO_LARGE_MESSAGE[overLimit] }));
        }
        // The upload declares the file's exact length, which must be at least 1 byte.
        if (file.size === 0) {
          throw new Error(intl.formatMessage({ id: 'addDocument.fileEmpty' }));
        }
        const fileType = file.type || 'application/octet-stream';
        const created = await client.documents.uploadDocument({
          fileName: file.name,
          fileType,
          // The exact byte length, which binds the upload: the URL is signed for this length and for the media type the
          // response names, so a body that does not match is refused before anything is stored. An empty file is refused above.
          size: file.size,
          ...(isPublicMedia ? {} : { indexMode, storeText }),
          ...typePart,
          ...payloadPart,
          ...folderPart,
          ...externalIdPart,
          ...confirmUntypedPart,
        });
        // A document row EXISTS from here on, so every failure below has to undo
        // it — otherwise a failed upload leaves behind a document with no file in
        // it: unopenable in the viewer, undownloadable, and absent from search,
        // which the user then has to hunt down and delete by hand from its detail
        // page. Both branches count: a missing presigned URL strands the document
        // just as surely as a rejected PUT.
        try {
          // The URL came from the API and the bytes go to whatever it names, so only an https address is
          // used, and the value written to is the one that was checked.
          const uploadUrl = httpsUrlOrNull(created.uploadUrl);
          if (!uploadUrl) throw new Error('upload did not return an https presigned URL');
          // PUT the raw bytes straight to S3 — the presigned URL is self-
          // authenticating, so NO Authorization header (one would break the
          // signature). Every header the response requires is part of the
          // signature, the Content-Type of a bound upload among them.
          const put = await fetch(uploadUrl, {
            method: 'PUT',
            headers: presignedPutHeaders(created, fileType),
            body: file,
          });
          if (!put.ok) throw new Error(`file upload failed: ${put.status}`);
        } catch (uploadError) {
          // Compensate ONLY a document this call actually minted. A matched
          // externalId comes back `created: false` carrying the id of a document
          // that existed BEFORE this call — deleting that would destroy the
          // user's own data to tidy up ours. `=== true` deliberately: an absent
          // flag means "cannot prove we created it", which must fall on the side
          // of keeping the document. (One case the flag cannot distinguish: a
          // RETRY after a failed compensation matches the earlier phantom and so
          // also reports `created: false`. Declining to delete is still right —
          // the response carries no way to tell that phantom from a real
          // document — but it does mean a phantom whose first cleanup failed
          // stays until the platform's own 24h expiry reaps it.)
          if (created.created === true && created.id) {
            // Best effort, and deliberately a statement rather than a `.catch()`
            // on the returned promise: a client method that throws SYNCHRONOUSLY
            // would escape a trailing `.catch`, skip the rethrow below, and
            // replace the upload error the user actually needs with a cleanup one.
            try {
              await client.documents.deleteDocument({ id: created.id });
            } catch {
              // Nothing to do — a credential may hold documents:c and not
              // documents:d, and the original error is the one that matters.
            }
          }
          // NOTE: a `fetch` that REJECTS (network drop, missing CORS header) can
          // still have transmitted the body, so S3 may hold the object. This path
          // then deletes a document whose bytes did in fact land. The client
          // cannot tell the two apart, and leaving a phantom is the worse default.
          throw uploadError;
        }
        // A matched externalId (created:false) still replaced the file and
        // re-indexes — a real write either way, so no special outcome here.
        return { ingestReturnedExisting: false };
      }

      const doc = await client.documents.ingestDocument({
        // `upsert` applies the submitted content to an existing externalId
        // match (0.31 semantics) — without it the match is returned UNCHANGED.
        // Guarded on a non-empty externalId: the switch hides when the id is
        // erased but its state persists, and upsert is meaningless without
        // the identity key it matches on.
        ...(upsert && externalId.trim() !== '' ? { upsert: true } : {}),
        ...confirmUntypedPart,
        body: {
          title: title.trim(),
          text,
          indexMode,
          ...typePart,
          ...payloadPart,
          ...folderPart,
          ...externalIdPart,
          // Omit `scopes` to inherit the token's full identity; `[]` = private.
          // (Text ingest only — the file-upload path inherits identity.)
          ...(scopeSel.scopes === undefined ? {} : { scopes: scopeSel.scopes }),
        },
      });
      // created:false without upsert = the submitted title/text were NOT
      // applied. Surface it (closing silently would fake a save).
      return { ingestReturnedExisting: doc.created === false && !upsert };
    },
    onSuccess: ({ ingestReturnedExisting }) => {
      void queryClient.invalidateQueries({ queryKey: dataQueryKeys.documents(tenant, context) });
      if (ingestReturnedExisting) {
        setExistingUnchanged(true);
        return;
      }
      onClose();
    },
  });

  // The server's message on a failed save (e.g. a 400 naming the cause), shown under the generic line.
  const serverDetail = extractErrorMessage(mutation.error);

  const exceededLimit = file !== null ? exceededUploadLimit(file) : null;
  const fileTooLarge = exceededLimit !== null;
  const fileEmpty = file !== null && file.size === 0;
  // A selected type must have finished resolving to its governing schema
  // before submit — otherwise a submit mid-resolution would silently create
  // an UNTYPED document instead of the typed one the user asked for.
  const typeReady = selectedTypeName === NO_TYPE || typeof activeSchema?.id === 'string';
  const canSubmit =
    !mutation.isPending &&
    typeReady &&
    !needsExplicitType &&
    Object.keys(fieldErrors).length === 0 &&
    (mode === 'upload'
      ? file !== null && !fileTooLarge && !fileEmpty
      : title.trim() !== '' && text.trim() !== '' && scopeSel.valid);

  return (
    <Dialog open={open} onClose={() => !mutation.isPending && onClose()} fullWidth maxWidth="sm">
      <DialogTitle>
        <FormattedMessage id="addDocument.title" />
      </DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ mt: 1 }}>
          {mutation.isError && (
            <ApiErrorAlert error={mutation.error}>
              <FormattedMessage id="addDocument.error" />
              {serverDetail && (
                <Typography variant="caption" component="p" sx={{ mt: 0.5, opacity: 0.85 }}>
                  {serverDetail}
                </Typography>
              )}
            </ApiErrorAlert>
          )}
          {existingUnchanged && (
            <Alert severity="warning">
              <FormattedMessage id="addDocument.existingUnchanged" />
            </Alert>
          )}

          <ToggleButtonGroup
            value={mode}
            exclusive
            size="small"
            onChange={(_e, next: 'upload' | 'ingest' | null) => next !== null && setMode(next)}
            aria-label={intl.formatMessage({ id: 'addDocument.modeLabel' })}
          >
            <ToggleButton value="upload">
              <FormattedMessage id="addDocument.modeUpload" />
            </ToggleButton>
            <ToggleButton value="ingest" disabled={isPublicMedia}>
              <FormattedMessage id="addDocument.modeIngest" />
            </ToggleButton>
          </ToggleButtonGroup>
          {isPublicMedia && (
            <Typography variant="caption" color="text.secondary">
              <FormattedMessage id="addDocument.publicMediaHelp" />
            </Typography>
          )}

          {mode === 'upload' ? (
            <Box>
              <input
                ref={fileInputRef}
                type="file"
                hidden
                // A public-media type accepts only its image types (all four when it names none).
                accept={isPublicMedia ? (activeSchema?.contentTypes ?? PUBLIC_MEDIA_DEFAULT_TYPES).join(',') : undefined}
                aria-label={intl.formatMessage({ id: 'addDocument.fileLabel' })}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  // A new pick replaces the last attempt's outcome, so a stale error never sits beside this file's message
                  // (an upload still in progress keeps its outcome).
                  if (!mutation.isPending) mutation.reset();
                }}
              />
              <Button
                variant="outlined"
                startIcon={<UploadFileIcon />}
                onClick={() => fileInputRef.current?.click()}
              >
                <FormattedMessage id={file ? 'addDocument.changeFile' : 'addDocument.chooseFile'} />
              </Button>
              {file ? (
                // Clear, removable confirmation of the chosen file (name + size).
                <Chip
                  label={`${file.name} · ${formatBytes(file.size)}`}
                  onDelete={() => setFile(null)}
                  color={fileTooLarge || fileEmpty ? 'error' : 'default'}
                  variant="outlined"
                  sx={{ mt: 1.5, maxWidth: '100%' }}
                />
              ) : (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                  <FormattedMessage id="addDocument.noFileChosen" />
                </Typography>
              )}
              {exceededLimit !== null && (
                <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>
                  <FormattedMessage id={TOO_LARGE_MESSAGE[exceededLimit]} />
                </Typography>
              )}
              {fileEmpty && (
                <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5 }}>
                  <FormattedMessage id="addDocument.fileEmpty" />
                </Typography>
              )}
              {mutation.isPending && (
                <LinearProgress sx={{ mt: 1.5 }} aria-label={intl.formatMessage({ id: 'addDocument.uploading' })} />
              )}
              {/* File-only retention choice — text ingest always keeps its body; a public-media type has no text. */}
              {!isPublicMedia && (
                <>
                  <FormControlLabel
                    sx={{ mt: 1.5, display: 'block' }}
                    control={
                      <Switch checked={storeText} onChange={(e) => setStoreText(e.target.checked)} />
                    }
                    label={intl.formatMessage({ id: 'addDocument.storeText' })}
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    <FormattedMessage id="addDocument.storeTextHelp" />
                  </Typography>
                </>
              )}
            </Box>
          ) : (
            <>
              <TextField
                label={intl.formatMessage({ id: 'addDocument.titleLabel' })}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                size="small"
              />
              <TextField
                label={intl.formatMessage({ id: 'addDocument.textLabel' })}
                value={text}
                onChange={(e) => setText(e.target.value)}
                required
                multiline
                minRows={6}
                size="small"
              />
            </>
          )}

          {/* Optional document type — binds a document-surface schema; its
              declared fields render as a typed metadata form below. */}
          {docTypes.length > 0 && (
            <FormControl size="small">
              <InputLabel id="add-doc-type-label">
                <FormattedMessage id="addDocument.typeLabel" />
              </InputLabel>
              <Select
                labelId="add-doc-type-label"
                label={intl.formatMessage({ id: 'addDocument.typeLabel' })}
                value={selectedTypeName}
                onOpen={() => setTypeTouched(true)}
                onChange={(e: SelectChangeEvent) => {
                  setTypeTouched(true);
                  setSelectedTypeName(e.target.value);
                  setPayload({}); // metadata fields belong to the selected type
                }}
              >
                <MenuItem value={NO_TYPE}>
                  {intl.formatMessage({ id: 'addDocument.typeNone' })}
                </MenuItem>
                {docTypeOptions.map((s) => (
                  <MenuItem key={s.typeName} value={s.typeName}>
                    {s.displayName && s.displayName.length > 0 ? s.displayName : s.typeName}
                  </MenuItem>
                ))}
              </Select>
              {needsExplicitType && (
                <FormHelperText>
                  <FormattedMessage id="addDocument.typeNeedsChoice" />
                </FormHelperText>
              )}
            </FormControl>
          )}

          {activeSchema && schemaFields.length > 0 && (
            <RecordFormFields
              fields={schemaFields}
              value={payload}
              errors={fieldErrors}
              renderHints={activeSchema.renderHints}
              rawOnlyNoteId="documentForm.notEditableHere"
              onChange={(field, input) =>
                setPayload(withField(payload, field.fieldId, coerceFieldValue(field, input)))
              }
            />
          )}

          {!isPublicMedia && (
            <FormControl size="small">
              <InputLabel id="add-doc-index-label">
                <FormattedMessage id="addDocument.indexModeLabel" />
              </InputLabel>
              <Select
                labelId="add-doc-index-label"
                label={intl.formatMessage({ id: 'addDocument.indexModeLabel' })}
                value={indexMode}
                onChange={(e: SelectChangeEvent) => setIndexMode(e.target.value as IndexMode)}
              >
                {INDEX_MODES.map((m) => (
                  <MenuItem key={m} value={m}>
                    {m}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          )}

          {folders.length > 0 && (
            <FormControl size="small">
              <InputLabel id="add-doc-folder-label">
                <FormattedMessage id="addDocument.folderLabel" />
              </InputLabel>
              <Select
                labelId="add-doc-folder-label"
                label={intl.formatMessage({ id: 'addDocument.folderLabel' })}
                value={folderId}
                onChange={(e: SelectChangeEvent) => setFolderId(e.target.value)}
              >
                <MenuItem value={NO_FOLDER}>
                  {intl.formatMessage({ id: 'addDocument.folderNone' })}
                </MenuItem>
                {folderMenuItems(folders)}
              </Select>
            </FormControl>
          )}

          {/* External ID — the idempotency / cross-reference / re-upload key. */}
          <TextField
            label={intl.formatMessage({ id: 'addDocument.externalIdLabel' })}
            value={externalId}
            onChange={(e) => setExternalId(e.target.value)}
            size="small"
            helperText={intl.formatMessage({ id: 'addDocument.externalIdHelp' })}
          />
          {needsExplicitType && schemasQuery.isPending && (
            <FormHelperText>
              <FormattedMessage id="addDocument.typesLoading" />
            </FormHelperText>
          )}
          {needsExplicitType && schemasQuery.isError && (
            <Stack direction="row" spacing={1} alignItems="center">
              <FormHelperText error>
                <FormattedMessage id="addDocument.typesFailed" />
              </FormHelperText>
              <Button size="small" onClick={() => void schemasQuery.refetch()}>
                <FormattedMessage id="addDocument.typesRetry" />
              </Button>
            </Stack>
          )}
          {mode === 'ingest' && externalId.trim() !== '' && (
            <FormControlLabel
              control={<Switch checked={upsert} onChange={(e) => setUpsert(e.target.checked)} />}
              label={intl.formatMessage({ id: 'addDocument.upsert' })}
            />
          )}

          {mode === 'ingest' ? (
            <OwnershipScopeField key={open ? 'open' : 'closed'} onChange={setScopeSel} />
          ) : (
            <Typography variant="caption" color="text.secondary">
              <FormattedMessage id="ownershipScope.uploadInheritNote" />
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={mutation.isPending}>
          <FormattedMessage id="addDocument.cancel" />
        </Button>
        <SubmitButton
          variant="contained"
          onClick={() => {
            setExistingUnchanged(false); // a retry starts a fresh outcome
            mutation.mutate();
          }}
          disabled={!canSubmit}
          pending={mutation.isPending}
        >
          <FormattedMessage id={mode === 'upload' ? 'addDocument.upload' : 'addDocument.ingest'} />
        </SubmitButton>
      </DialogActions>
    </Dialog>
  );
}
