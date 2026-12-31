# Changelog

All notable changes to app.vectros.ai are documented here.
This project adheres to [Semantic Versioning](https://semver.org).

## 1.1.0 — 2026-12-30

### Changed

- **The context switcher names the account when you belong to several.** It is turned off while a save is under way, for at most 30 seconds.
- **Built on SDK 1.1.0.**

### Fixed

- **"Load more" in search now stops when there are no more results.** Before, it could stay after the last result, and each press ran
  another billed search. It could also be missing although more results existed.
- Search now also says when results may be missing because an item could not be checked, or because you have access to more groups than
  one search can check. It says so even when nothing was found.
- When loading more results fails, the results already shown stay.
- After you switch account in another tab or app, the app no longer reads or saves in the new account while it shows the old one. It moves to the account you are signed in to, and tells you if a change was not sent.
- If you sign out in another tab, or someone else signs in there, the app now shows this when you return to its tab. Before, it kept showing the last person's data until the next request.
- The context switcher no longer stays off when a page does not finish loading.
- A PDF that kept its own text when its scanned pages could not be read can now be read and asked about.
- When you switch context or account, the record editor starts again, so that text typed for one is not saved in the other. Unsaved text is lost.
- A link opened while signed out keeps its record type or folder after you sign in. Before, only the page was kept.
- The help on keeping a file's extracted text says that scans and images are not read with OCR when this is off.
- A version history whose first page is empty no longer says that there is no history when earlier entries exist.
- When your sign-in is accepted, or you open a page, but your account cannot be loaded, the app now says so and lets you try again. Before, it showed the empty sign-in form.
- **Sign out ends your other sign-ins after a break, too.** If the app had been idle for more than an hour, it signed you out here only.

## 1.0.0 — 2026-12-24

### Changed

- **Built on SDK 1.0.0.**

### Fixed

- **If you own several accounts, the context list shows the contexts of the active account.** Switch accounts in the admin app.
- After you switch tenant in another tab, an open page moves to the tenant your session is in.
- A document over 51,000,000 bytes is refused when you choose it, with a message that names the limit. Images, audio, video and archives of
  a recognized type can be up to 100 MB.
- A new record that you create for another owner uses the record type's schema that applies to that owner.

### Security

- **Updated the `vite` build tool to 8.1.7** (GHSA-p4f5-76q4-ffq7).

## 0.24.1 — 2026-12-11

### Changed

- **The app is built on SDK 0.53.0.**

## 0.24.0 — 2026-12-06

### Changed

- **The owner-scope box on Search and Ask takes up to 50 entries, and one namespace may repeat**, meaning any of its values: `org:a, org:b` searches content in either org. An entry named twice, or a second namespace named more than once, is flagged in the box and not sent. Needs API 0.52.0 or later.
- **The app is built on SDK 0.52.0.**
- **The Ownership help says a Custom scope must use a namespace registered for the app context.** API 0.52.0 or later refuses one that does not.
- **Two new indexing failure reasons are shown as errors, with the API's explanation:** semantic indexing that could not finish in one run (`INDEXING_DEADLINE_EXCEEDED`), and text over the indexing size limit (`INDEXING_TOO_LARGE`). Needs API 0.52.0 or later.
- **The delete confirmation for a record says an audit entry is written only when the record's type keeps version history.** With API 0.52.0 or later, deleting a record of a type with version history turned off leaves only a tombstone.
- **History names the API key (`key:<keyId>`) as the author of a change made with the account's root key or a scoped token minted without a user**, and shows a Deleted entry when a record of a type that keeps version history, or an unfinished document upload, is removed because its expiration passed. Needs API 0.52.0 or later.

### Fixed

- **A failed save in the Add document, Edit document and Folder dialogs now shows the server's message** under the general error, as the record editor already did.
- **In the Edit document dialog and the record editor, an Overwrite that fails for a reason other than a newer version now shows that error and the server's message.** It showed the version-conflict notice again.

### Security

- **Signing out no longer remembers the page you left** as the place to return to at the next sign-in.
- **Updated React Router to 8.5.3** to pick up fixes for published security advisories.
- **Updated the `cross-spawn` build-time dependency to 7.1.2** to pick up a fix for a published command-injection advisory on Windows.

## 0.23.0 — 2026-11-25

### Changed

- **The app is built on SDK 0.51.0.**
- **An empty file cannot be uploaded.** Add document and Replace file say the file is empty and send nothing.

### Fixed

- **Replace file says when a file is over the 100 MB limit.**
- **An image's page no longer offers the original file.** It offers Download image, a copy of the processed image, and says when an image has no download.

## 0.22.2 — 2026-11-14

### Changed

- **The app is built on SDK 0.50.0.**
- **Uploads send the file's exact size** (Add document, Replace file), so the upload is bound to that size and media type and a file
  that does not match is refused before anything is stored. The upload sends every header the API requires for it. An empty file is
  sent without a size.
- **A public-media document type takes an image upload only.** For a type with `fileProfile: PUBLIC_MEDIA`, Add document's file
  picker offers the type's image formats, with no index mode and no "Keep the extracted text" switch. Its documents have no
  text, so Ask is unavailable, and Replace file is offered only until the image has arrived;
  a refused replacement says what to do instead.
- **The document page shows the detected type**: what the file's content was detected as, which decides whether text is extracted.

## 0.22.1 — 2026-11-07

### Added

- **History shows the agent behind a change.** When an agent run made a change on someone's behalf, the record and document history shows
  which agent and run made it ("via agent … · run …", the tool on hover) beside the person whose access it used. A change made
  directly shows no agent. Needs an API that returns `actingVia` (0.49.0 and later); with an earlier API the history looks as before.

### Changed

- **The app is built on SDK 0.49.0.**

### Fixed

- **A file whose text is still being extracted no longer shows an error.** The document page says so, checks again every few seconds and
  shows the text when it is ready; Ask stays disabled until then, on the page and in the Documents list.
- **A file with no extractable text no longer shows an error.** For an image, a scanned page or a protected file, the document page says
  no text could be extracted and that the original can still be downloaded, and Ask is disabled on the page and in the Documents list.

## 0.22.0 — 2026-10-25

### Added

- **The model list shows the long-prompt rate.** A model priced by prompt length lists, beside its standard credit rate, the
  rate charged for a prompt longer than its threshold (for example, for Claude Haiku 5.5, "prompts over 100,000 tokens:
  0.055/0.275 cr per 1k tokens"). The threshold and both rates come from the model catalog, and both are the US rates. Models without a second rate are
  unchanged.

### Fixed

- **The model list shows the rate a default request is billed.** Requests are served from a US region by default and billed
  the catalog's US rate, which is the base rate multiplied by the model's region premium (about 10% more for most models, no
  difference for the rest). The list showed the base rate and so understated the cost of a default request; it now shows the
  US rate.

### Security

- **Build tooling updated to patched releases.** `vite` is now 8.1.6 and `source-map-js` resolves to 1.2.2. Both are used
  only while building the app, so the built app is unchanged. If you forked the app, raise your `vite` pin to 8.1.6 or later.

### Changed

- **A provider-routed call refused because the account's provider waiver is not in force now says which case it is.** The
  platform answers with a `403` and an `errorCode`: `WAIVER_NOT_SIGNED`, `WAIVER_TEXT_CHANGED` or `WAIVER_REVOKED`.
  Ask, Chat and "Ask this document" show a message for that case that says what an account owner does in the developer
  portal (Model Providers). Any other `403`, and a `403` with a code the app does not know, keeps the list of
  possible causes. The codes need platform 0.48.0 or later.
- **A call refused before the answer starts shows the platform's message instead of the SDK's error text.** When Ask, Chat or
  "Ask this document" is refused (a busy or interrupted pre-paid balance, a rate limit, a missing permission), the alert shows
  the platform's message, which for the retryable refusals says so in plain words (a busy balance is not a shortage, and the
  call can be tried again in a moment). When the response carries no message, the alert shows a line with the status that says
  to try again for a timeout, a rate limit or a server error. A failure with no status, such as an error event in the stream or
  a network error, is shown as before. This needs `@vectros-ai/react` 0.16.0 or later.
- **The Account page names what the Admin app manages.** It lists account details and two-factor authentication.
- **The note under Ask citations says the sources are not click-through in this app.**
- **The README names the model list's credit rates.** It says the picker lists each model's credit rate and, where a model
  has one, the long-prompt rate.
- **The schema pages name the CLI or SDK for authoring schemas.** The empty state and the subtitle both say so; the Admin
  app has no schema pages.
- **The `.env.example` comments use customer wording.** The variable notes name the settings a fork changes.
- **Source comments describe the code as it is.** Behaviour is unchanged.
- **Built against SDK 0.48.0.** Ask, Chat and "Ask this document" do not set the new optional `reasoning` request field, so
  their streams are unchanged. The record and document editors already offer reload or overwrite on a `409`; an overwrite that
  meets another write to the same item at the same moment now also gets that `409` instead of replacing the other change.
  A provider-routed call whose stored provider key cannot be opened is refused with a `503` before the answer starts, and
  the alert shows the platform's message. A person whose external subject was stored only through `PUT /v1/users/{id}` is
  not given your account in their sign-in or tenant switcher; invite them instead. See
  the [SDK changelog](https://github.com/vectros-ai/vectros-api-spec/blob/main/CHANGELOG.md) for the full release.

## 0.21.0 — 2026-10-12

### Added

- **Route a call to your own model provider from Ask, Chat and "Ask this document".** Each screen has an optional
  "Provider alias" field. Leave it blank and the call uses the platform-hosted models. Type the alias of an active
  provider configuration on your account and that one call is served by your account owner's own model provider
  instead. The account owner manages provider configurations and the risk waiver in the developer portal; the app only
  handles the alias you type, never the provider's endpoint or key, and does not store the alias between visits. The
  alias on "Ask this document" is cleared each time the drawer opens. The alias and model are trimmed and stripped of
  invisible characters (such as a zero-width space picked up when pasting).
- **A notice while an alias is set.** The screen states that the call will be served by your account owner's own model
  provider, not a Vectros-hosted model, that your request and the content used to answer it leave the Vectros perimeter,
  and that the provider's own terms apply and its own billing may apply. Assistive technology announces the notice.
- **A provider model field in place of the model picker.** With an alias set, the platform model list and its credit
  rates are replaced by an optional "Provider model" field for a model id on your provider. Leave it blank to use the
  provider configuration's default model. The model you typed is cleared when you clear or change the alias, so it is
  never sent to a different provider.
- **Readable errors for a provider-routed call.** A refused call (HTTP 403) lists what to check: the alias spelling (it
  is case-sensitive), that its provider configuration is active and belongs to this app's environment, that your account
  owner has accepted the risk waiver and, if your account has accepted the Business Associate Agreement with Vectros in
  the developer portal, that your account owner has also attested that provider configuration there; it also says that
  your access may not allow the action. A request rejected as invalid (HTTP 400) shows the API's own message and, when
  no Provider model was entered, adds that the configuration may have no default model. Any other HTTP error shows the
  API's own message, or a short line with the status.

### Changed

- **The model controls moved.** On Ask they sit above the retrieval scope controls, on their own row; on Chat and "Ask
  this document" the Provider alias field sits beside the model picker.
- **The Chat empty-state line now says "Start a conversation. This app doesn't save messages: they live only in this session."**
- **Built against SDK 0.47.0.** The model picker has always used the default model reported by `GET /v1/models`, so Ask, Chat and "Ask this document" use Claude Haiku 5.5 once the platform reports it as the default. See the
  [SDK changelog](https://github.com/vectros-ai/vectros-api-spec/blob/main/CHANGELOG.md) for the full release.
- **The comment in the served `index.html` says forks can re-brand the app by editing one file.**

### Security

- **Build and test dependencies updated to patched releases.** `brace-expansion`, `js-yaml`, `nanoid`, `undici` and `vitest` (with its coverage plugin) now resolve to versions that fix their published advisories, and `postcss` is raised so that the patched `nanoid` is the one it uses. These
  packages are used while building and testing the app and are not part of the built app, so the app's behavior is
  unchanged. If you forked the app, the `overrides` block in `package.json` keeps the patched floors for `js-yaml`,
  `nanoid`, `postcss` and `undici` in place when you regenerate your lockfile. `brace-expansion` is fixed in the
  committed lockfile, and `vitest` with its coverage plugin by their exact `devDependencies` pins.

## 0.20.0 — 2026-10-01

### Added

- **Deleting a non-empty folder deletes its contents.** The confirmation dialog checks the folder's actual
  contents and names what will be removed (the documents, records and sub-folders your account can see, including
  nested sub-folders), and a
  progress indicator shows the deletion as it runs. If the deletion stops partway (a network error or a permission
  change), the dialog reports how much was removed and offers a Retry that continues from where it stopped.

### Changed

- **Adding a document with an External ID asks you to choose a type, or "Untyped (no schema)".** The platform
  requires a type, or an explicit confirmation that the document is untyped, whenever an External ID is supplied.
  When your account has document types and you have typed an External ID without opening the Type list, the dialog
  asks you to choose before it submits. While the types load, or if they cannot be loaded, the dialog says so and
  holds the submit until they have loaded or you retry. A typed document, or one with no External ID, is unaffected.
- **Replacing the file of an untyped document that has an External ID confirms that the document is untyped for you.**

## 0.19.2 — 2026-09-22

### Security

- **A document's "Download original" link is opened only when it is an https URL.** The app asks the API
  for a short-lived download link and opens the result in a new tab. It now opens the link only when it
  is an https URL. A link that is present but not https is refused with its own message ("not a secure
  (https) address", with no "try again", because trying again cannot change it); no link at all still
  shows "couldn't generate a download link".
- **The addresses the app sends a file to, or reads one from, are used only when they are https URLs.**
  Adding a document, replacing a document's file and the in-page file view each use an address the API
  returns (a presigned storage URL). The upload or read now goes ahead only for an https address, and
  the address used is the one that was checked; anything else stops the action and shows its usual error.

### Changed

- **Repinned to `@vectros-ai/sdk` 0.45.0.** No client-side behavior change from the pin bump alone: this app is a
  data-plane explorer with no identity/control-plane call site, so it consumes nothing of 0.45.0's issuer-verification
  surface.

## 0.19.1 — 2026-09-17

### Fixed

- **Removed a stale, unused reference to org/client as "built-in" namespaces.** org and client are
  ordinary registrations (not built-ins); the constant this app never actually consumed, and the
  comments describing it that way, are gone. No behavioral change — this app has no namespace
  registry client and never gated on the constant.
- **Uploading or replacing a document's file now works against an API that makes presigned upload
  URLs single-use.**
  Such an API bakes a conditional-write header into the upload URL's signature and names it in the
  upload response (`requiredHeaderName` / `requiredHeaderValue`); a PUT without that header is
  rejected by storage with a 403. The app now sends whatever header the response names, and no
  extra header when the response names none, so it works against API versions on either side of
  the change.
- **File upload and file replace were completely broken when this app is deployed behind
  CloudFront.** The browser's own Content-Security-Policy blocked the upload PUT outright, before
  it ever reached the network, because the deployed policy's `connect-src` allowed only the host
  used to fetch a document back down, not the (different) host the upload PUT targets. Every
  upload and replace failed with a generic "please check your input and try again," regardless of
  file, network, or account. The policy now allows the upload's host too, alongside the existing
  download one.
- **Running a search again with an unchanged query now re-runs it.** Search served the previous
  result from cache and sent no request, so an item indexed a few seconds after the first search
  stayed missing however often the search was repeated. It now searches again, starting from the
  first page, so a search with several pages loaded is not re-issued once per loaded page. Search
  also gains a "Refresh results" button on its results, empty, and error states, which does the
  same. Going back to an earlier search, or the network reconnecting, no longer re-issues every
  page that search had loaded either: going back runs its first page once, and a reconnect runs
  nothing.
- **Typing an owner scope on Search no longer runs a search per keystroke.** After a search had
  run, each keystroke that formed a valid entry (`org:a`, `org:ac`, and so on) started another
  search, and every search is billed. The owner scope is now applied once it stops changing, or at
  once when you press Search, and a value that means the same as the one already applied runs
  nothing.
- **Pressing "Look up" again with an unchanged lookup now re-runs it** on the Records and Documents
  explorers, instead of serving the cached result. Their Refresh buttons already re-ran the lookup;
  only "Look up" did not.
- **Four source comments and the README's project-layout diagram carried repo-relative internal
  paths** (a sibling reference app's monorepo-relative path in four places, and the README's tree
  root labeled with this app's own monorepo-relative path) that resolve to nothing in this app's
  own public mirror — the mirrored tree root IS the app, so a path prefixed with the monorepo
  location is a broken link there even before considering it as an internal reference. Reworded
  all to state the same guidance without the monorepo-relative prefix; no behavioral change.

- **One more internal path, found on a later sweep**: `.env.example`'s comment on the shared
  Cognito pool named a sibling internal tool by monorepo-relative path — that tool isn't
  source-mirrored at all, so the path is a broken/leaking reference either way.
  Reworded to name it descriptively. No behavioral change.

- **A second, separate leak in the same file, found by a post-merge audit**: `.env.example`'s
  setup instructions named this app's own build/deploy config by monorepo-relative path (a CFN
  template and a CI deploy-pipeline file), neither of which is source-mirrored — the paths were
  dangling in the public repo regardless. Reworded to describe the mechanism without the paths,
  matching the wording already used for the equivalent instructions in the admin reference app's
  own `.env.example`. No behavioral change.

### Changed

- **Repinned to `@vectros-ai/sdk` 0.44.0.** No API surface this app uses changed shape beyond the
  presigned-upload fix already noted above.

## 0.19.0 — 2026-09-07

### Added

- **Search and Ask can narrow by more than one ownership dimension at once.** The
  owner-scope box on Search and on the AI workspace's Ask tab now takes a
  comma-separated list — `org:acme, client:pilot` narrows to one client within one
  org, rather than forcing a choice between the two. A single dimension is sent as
  before; several are sent as the search/RAG `scopeFilters` array, which the API
  treats as mutually exclusive with the single-dimension `scope` field. Up to 16
  dimensions, each namespace named at most once; a filter that breaks either rule
  is flagged in the box instead of firing a request the API would reject.
- **Document lookups can be narrowed by a sort-key window.** A fully-specified
  exact lookup on the Documents explorer now offers the same `Sort from` / `Sort to`
  bounds the Records explorer already had. The documents lookup endpoint has
  accepted these bounds since the previous API release; this app withheld the
  control on the mistaken premise that it did not, so the feature was unreachable
  from the UI.
- **The schema viewer shows the `inline` field flag.** A field declared `inline`
  stays on the record row when the payload is stored out of line, so it appears in
  list and lookup projections without requesting the payload. Schemas that opt in
  to firing triggers also surface `triggersEnabled` in the capability chips.

### Changed

- **A retrieval score in the AI workspace's citations is now labeled, and shown to
  three decimals.** Retrieval runs in hybrid mode, where the score is a Reciprocal
  Rank Fusion value — small and tightly clustered (about 0.016 for a passage ranked
  top on one retrieval leg, about 0.033 for one ranked top on both) rather than a
  0–1 confidence. Rendered bare to two decimals it read as "2% relevant", which is
  not what it means. Search results are unaffected: the percentage there is the
  semantic similarity, which genuinely is 0–1.
- **A search result's date is labeled "Indexed".** It is when the item entered the
  search index — usually when it was created, but later for anything re-indexed
  onto a new entry. The item's own creation time is on its detail page.
- Bundled `@vectros-ai/sdk` updated to the 0.43.0 line.

### Fixed

- **A failed file upload no longer leaves a document behind with no file in it.**
  Adding a document by file is two steps: the document is created, then the bytes
  are sent. If the second step failed, the first was left standing — a document
  with nothing in it, absent from search and impossible to download, which you then
  had to find and delete by hand from its own page. (It was never permanent: the
  platform expires an upload that never completes after 24 hours. It was just yours
  to look at until then.) The dialog now deletes the document it created when the
  upload fails, and reports the upload error rather than a cleanup one. A document
  matched by an existing **External ID** is never deleted this way — it was there
  before the upload started.
- **Replacing a file no longer leaves a stray document behind in the one case where
  it could.** Replacing normally re-uses the document you are already looking at and
  creates nothing. But if its External ID no longer matches anything — the document
  was deleted elsewhere, or its type changed — the platform creates a new document
  instead, and a failed upload stranded that one. It is now cleaned up on failure,
  and only ever in that case.
- **The AI workspace's "sources were trimmed" notice no longer asserts a cause it
  cannot know.** Two independent things drop a retrieved source: it did not fit the
  model's context window, or it carried no usable text to ground an answer. Only the
  first is a budget problem you can act on; the notice claimed it for both, sending
  you after a remedy that does not exist. It now reports the cause the API gives,
  and falls back to a cause-neutral wording for a value it does not recognize.
- **Folder-delete now says records too.** A folder counts as non-empty if it holds
  documents, **records**, or sub-folders; both messages named only documents and
  sub-folders. Note the pre-delete warning still cannot see records — this page
  lists none — so a folder holding only records shows no warning and is refused by
  the server, which is the authoritative check either way.
- **The sort-key window is no longer offered on a range-enabled lookup field.** Such
  a field is stored as an ordered row rather than in a fast lookup slot, so it has no
  sort key to narrow and the API refuses `sortFrom`/`sortTo` on one outright — the
  control was offered anyway (exact is the default match mode), so every submission
  was a guaranteed error. Range over that field's own value with the From/To bounds
  instead; the sort window narrows an equality lookup by a *second* field. This
  affected the records explorer only; the documents explorer's new window (above)
  is offered under the corrected rule from the start.
- **The owner-scope box now refuses every namespace the API refuses.** It knew four
  reserved words plus `user`; the API forbids ten. `document:acme`, `record:…`,
  `entity:…`, `versions:…` and `lookup:…` validated cleanly and were then rejected
  by the server — the exact outcome this validation exists to prevent.
- Corrected the sort-window hint on the Documents explorer, which stated that the
  documents lookup endpoint has no sort-key bounds. It does.
- Corrected the stack table in the README, which named react-router v7 while the
  app has been on v8.

## 0.18.0 — 2026-08-28

### Changed

- Bundled `@vectros-ai/sdk` refreshed to the current release's staging build.
- **`ApiErrorAlert`/`RequestIdCaption` and the API-error extraction helpers
  (`extractErrorMessage`/`extractRequestId`/`statusCodeOf`/`isVersionConflict`) now come from
  `@vectros-ai/react`**, not a local copy — these were byte-identical (comment-only diffs) across
  this app, `admin-app`, and `casework-spa`, so they've been promoted to the shared package
  (`@vectros-ai/react` 0.10.0), continuing this app's own established pattern of consuming the
  shared inference/schema-UI modules rather than keeping local duplicates. No behavior change;
  every call site now imports from `@vectros-ai/react`, `lib/recordEditor.ts`'s `isVersionConflict`
  re-export now points at the package instead of the deleted local `lib/apiError.ts`, and this
  app's own `error.requestId` message catalog entry was removed in favor of the package's base
  catalog entry.

## 0.17.0 — 2026-08-27

### Changed

- **`ChatPage`/`AskPage`/`DocumentAskDrawer`/`InferenceErrorAlert` now consume `useInferenceStream`/
  `reduceInferenceEvent`/`InferenceStreamState` from `@vectros-ai/react`** instead of this app's own
  local `hooks/useInferenceStream.ts`/`lib/inferenceStream.ts`, which are deleted. Those files were
  promoted (copied) into the shared package's own `inference` module and exported from its barrel,
  but this app was never switched over to consume the shared copy — it kept a near-byte-identical
  local duplicate (only the `Vectros` type import path differed: `../api/vectrosApi` vs
  `@vectros-ai/sdk`, both re-exporting the same SDK type). No behavior change — same reducer, same
  hook, same cancellation/stale-run-guard semantics; verified with the full test suite (450/450
  green) after the switch.

## 0.16.0 — 2026-08-27

### Added

- **Composite lookup: the leading-run PARTIAL tuple is now offered, not just the fully-specified
  case.** A composite lookup (`LookupPanel`, declared over several fields at once) previously required
  a value for every declared leg before Apply enabled. The API also accepts a leading run — a lookup
  over `[status, area]` may match on `status` alone — and returns every match grouped by the field(s)
  left unspecified. The panel now offers this: a leg is disabled until its predecessor has a value
  (so its own state can never express a gap the API wouldn't accept), Apply enables once the first leg
  is filled, and a hint names which field(s) the results will be grouped by. The records explorer shows
  a matching "grouped by: …" note and drops client-side column sorting while a grouped result set is
  displayed — sorting would silently flatten the server's adjacency-expressed grouping back into one
  undifferentiated order. The sort-key window (`sortFrom`/`sortTo`) still requires every leg filled,
  unchanged — narrowing is only continuous within one fully-specified combination.

### Changed

- **Repinned to `@vectros-ai/sdk` 0.41.0.** No API surface this app uses changed shape — same
  no-usage-display, Cognito-only, no-error-branching footprint noted at the 0.40.0 repin below still
  holds, and this app doesn't adopt the new `roleIds` access-profile field or the issuer-update
  endpoint; see the [SDK changelog](https://github.com/vectros-ai/sdk/blob/main/CHANGELOG.md) for the
  full release.

## 0.15.0 — 2026-08-25

### Changed

- **Repinned to `@vectros-ai/react` 0.9.0** and switched the schema-driven record form/list rendering
  stack (`schemaSurfaces`/`recordForm`/`recordColumns`/`RecordFormFields`) to import it from the
  package instead of the app-local copies under `src/lib`/`src/components`, which are removed. No
  behavior change — this app's own tests port unchanged and still pass; the four `recordForm.*`
  message strings move to the package's base English catalog (already merged in via `baseMessagesEn`).
  `RecordEditorPage.tsx`'s dual-mode (typed/raw) + optimistic-concurrency (409) pattern stays app-local
  reference wiring around the shared primitives.

## 0.14.0 — 2026-08-19

### Changed

- **Repinned to `@vectros-ai/react` 0.8.0** — the multi-tenant developer-portal methods
  (`getMemberships`/`getActiveTenant`/`listAppContexts`/etc.) moved out of the package's generic
  `useAuth()` surface into a `tenancyProvider` prop on `CurrentTenantProvider` (see that package's
  CHANGELOG for the full reasoning). `main.tsx` now passes the same Cognito adapter to both
  `<AuthProvider>` and `<CurrentTenantProvider tenancyProvider={...}>`; `CurrentContextProvider` now
  reads `getActivePartnerUserId`/`listAppContexts` from `useCurrentTenant()` instead of `useAuth()`.
  No user-visible behavior change.
- **Repinned to `@vectros-ai/sdk` 0.40.0.** No API surface this app uses changed shape — this app has
  no usage/billing display (the admin reference app has that), doesn't call `/v1/auth/token/exchange`
  (Cognito-only), and has no error-code/message branching touched by this release's changes; see the
  [SDK changelog](https://github.com/vectros-ai/sdk/blob/main/CHANGELOG.md) for the full release.

## 0.13.0 — 2026-08-12

### Changed

- **Repinned to `@vectros-ai/sdk` 0.39.0.**

## 0.12.0 — 2026-08-05

### Changed

- **Repinned to `@vectros-ai/sdk` 0.38.0.**

### Added

- **Support for composite lookups** — a schema lookup declared over more than
  one field at once (e.g. `status` and `area` together). A schema's detail
  page shows a composite's declared identity — its member field names joined
  by comma (e.g. `status,area`), the same spelling the API's `field` query
  parameter uses. Records can be looked up by one: the lookup panel offers a
  composite as one value input per declared field, matching on all of them at
  once. A value is required for every declared field for now — matching on a
  leading subset of them (which the API supports, returning results grouped
  by the fields you left out) isn't exposed yet. Composite lookups are
  record-only, so this doesn't apply to documents.
- **An exact records lookup can now be narrowed to a window of when it
  happened.** Optional "Sort from" / "Sort to" bounds, offered alongside an
  exact (or composite) match, narrow results to a range of the lookup's own
  sort order — by default when the record was created, unless the lookup
  sorts by something else. Either bound may be given alone. Only offered
  where the bound's units are unambiguous (the default creation-time sort, or
  a lookup explicitly sorted by last-updated); a lookup sorted by a custom
  field doesn't show the window, since there'd be no way to say what a
  typed-in value means for it.

## 0.11.2 — 2026-08-04

### Fixed

- **Lists that span more than one page are complete again.** Every list the app drains itself — the
  context switcher's profile listing, the schema enumeration, the folder pickers, and the document
  list — paged by taking the last row's `id` as the next `startFrom`. That is not what `startFrom` means: the API returns an
  opaque `nextCursor` in each page, and `startFrom` is that cursor echoed back. Feeding it a row id
  resumed from the wrong position on any listing whose cursor is more than a plain row key — an
  ownership-scope filter, for one — and is refused outright by newer API versions, which authenticate
  the cursor and answer a fabricated one with a 400. The context switcher is the widest blast radius:
  a principal holding more profiles than fit on one page could fail to load the app at all. The
  paginator now hands the envelope's cursor straight back.

- **A page that comes back short or empty no longer ends a drain.** Server-side filtering is applied
  to each page after that page's cursor is captured, so a filtered listing routinely yields an empty
  page with rows still behind it — normal for any credential carrying a data scope. The drain
  terminated on `data.length < limit` and silently dropped everything past such a page. Only a null
  cursor ends it now, and a listing that is still not exhausted at the page ceiling raises an error
  rather than quietly returning a partial result. A listing of exactly the ceiling's worth of rows
  still drains completely: a full final page carries a live cursor, so confirming exhaustion costs
  one request beyond the last page of data, and that request is not charged against the ceiling.

- **A folder list that fails to load now says so, on Ask, Search, and document detail.** All three
  fell back to an empty list, so a failure was indistinguishable from a context with no folders: the
  scope picker simply did not appear. On Ask that is the worst of the three — you could ask a question
  believing it was scoped to a folder when the scoping control had never loaded. Each surface now
  shows an error explaining what is missing and what the results or answer actually cover.

## 0.11.1 — 2026-08-03

### Fixed

- **The ownership-scope filter now rejects a value the API would reject.** The filter box checked only
  that a value was non-empty and free of whitespace, so entries containing a colon or other
  punctuation were sent and came back as an error from the server. It now applies the same grammar the
  API does — 1-128 characters, a letter or digit first, then letters, digits, `_` and `-` — and flags
  the value inline instead.

## 0.11.0 — 2026-07-27

### Security

- Upgrade `react-router` to `^8.3.0`, clearing five published advisories that
  covered every 6.x/7.x release and 8.x up to 8.2.0. Three of the five are
  specific to server-side rendering and React Server Components, which this app
  does not use; the two that can reach a browser-only app are an open redirect
  via backslashes in link targets and inefficient route matching.

  Note that the upgrade does **not** by itself make a link target safe: an
  attacker-controlled value passed to `<Link to>` or `navigate()` can still
  resolve off-origin. Validate any redirect target you accept from a URL or
  from user input before routing to it — this app builds every navigation
  target from a literal path, so it has no such input today.

### Changed

- **Minimum React and Node versions are now higher**, following the router
  upgrade above. Forks need **React 19.2.7+** (this app pins 19.2.8) and
  **Node 22.22.0+**; `engines.node` was narrowed to `>=22.22.0` to match.

### Added

- **A schema's lineage is now shown.** A record type can have a shared base
  schema plus one or more per-owner customizations of it. The schema browser
  now shows, for each schema, whether it's the shared base or a customization
  of one (with a link to the base); a schema's own detail page shows the same,
  linking through to whichever schema it customizes.
- Route-matching regression tests covering that a static path segment still
  out-ranks a sibling dynamic one — `/records/new` opens the create editor
  rather than a record whose id is the literal string "new" — and that a record
  or document id survives being encoded into a link and read back out,
  including ids containing `+`, `@`, `:`, `/`, `?`, `#` and `%`.

### Fixed

- **Record views now resolve the right schema when a type has more than one.**
  The records list, the record detail view, and the "new record" type picker
  previously matched a record type by name against the full schema list —
  correct only while every type name mapped to exactly one schema. Now that a
  type can have a shared base plus per-owner customizations sharing its name,
  that match could silently pick an unrelated schema and show the wrong
  fields. Each of these now resolves the caller's own schema for a type the
  same way creating a record already did, and a type with more than one
  schema no longer shows indistinguishable duplicate entries in its picker.
- **The documents list could hide documents of a type with more than one
  schema.** Switching to a type whose name has both a shared base schema and a
  customization of it filtered documents by matching a single resolved schema
  — so every document filed under the type's OTHER schema silently
  disappeared from the typed view instead of just showing the wrong columns.
  The list now scopes by the type name itself, so every document of the
  selected type stays visible regardless of which specific schema governs it;
  the "add document" type picker and its documented default no longer show
  duplicate entries for the same type name either.
- **The documents type filter could briefly show "All types"** right after
  picking a specific type, and could stay stuck that way if the type's schema
  failed to load — even though the list underneath was already correctly
  filtered. The filter now always reflects the type you picked.
- **Search's type filter could show a duplicate, unselectable entry** for a
  type with more than one schema (a shared base plus your own customization
  of it), the same issue already fixed on the records and documents pages.

## 0.10.0 — 2026-07-22

### Added

- **A failed index now explains itself.** When a record or document has an index
  status of Failed, the detail page shows the reason and whether the content is
  still partly findable (several failures leave one search leg serving it); the
  records and documents lists show the reason on hover. A failure with no reason
  attached falls back to a generic "retry, and contact support if it persists."
- **A failed record save shows the server's reason.** Creating or editing a
  record that the API rejects now shows the specific explanation — for example, a
  field whose number falls outside the supported range, with the suggestion to
  send large whole numbers as strings — beneath the generic message, instead of
  dropping it.

### Security

- Pin `fast-xml-parser` to a non-vulnerable version (`^5.10.1`) via an override —
  above a published denial-of-service advisory in a transitive dependency.

## 0.9.1 — 2026-07-20

### Fixed

- Reference fields that point at a **sensitive** lookup field now resolve to a
  link on the record detail page. Previously the lookup behind those links was
  rejected, so the reference stayed unresolved and the value rendered as plain
  text with no way to reach the target record.

## 0.9.0 — 2026-07-18

### Changed

- Updated to `@vectros-ai/sdk` 0.35.0. A record's or document's ownership is now
  carried entirely by its ownership scopes (shown as chips on the detail pages);
  the retired `orgId`/`clientId` fields are gone. The Owner row shows the owning
  user, or a dash when an item is owned only by scopes.

## 0.8.0 — 2026-07-11

### Added

- **Ownership scopes on your data** — when you create a record, folder, or
  ingested document you can now choose its ownership: inherit your credential's
  identity (the default), keep it private to you, or set specific namespaced
  scopes such as `org` or a custom `group` (up to two). Record and document
  detail pages show an item's ownership scopes, and you can filter records,
  documents, search results, and Ask retrieval by owner scope in `namespace:value`
  form (for example `group:eng-team`). Uploaded files inherit your credential's
  identity.

## 0.7.1 — 2026-07-10

### Changed

- **Dependency maintenance** — updated `aws-amplify`, `vite`, `vitest`, and the
  Vectros SDK to their current releases and cleared known advisories in
  transitive dependencies. No functional changes.

## 0.7.0 — 2026-07-08

### Added

- **Update-available banner** — after a new version of the app is deployed, an
  already-open tab now shows a dismissible "a new version is available" prompt
  with a Refresh action, so a long-running session can move to the latest build
  instead of eventually hitting a stale-asset error. The refresh is always
  user-initiated.

## 0.6.2 — 2026-07-05

### Added

- **"Keep the extracted text" control on file uploads.** When adding a document by file, choose
  whether to retain the text extracted from it. On by default: the text stays retrievable and
  answerable by AI Q&A. Off: it's discarded once indexing finishes — search and the original-file
  download keep working, but the text can't be read back or asked about. The choice is fixed at
  upload. (Text ingest always keeps its body, so the control appears only in file-upload mode.)

## 0.6.1 — 2026-07-05

### Changed

- Removed the "Keep the raw text retrievable" switch from the text-ingest dialog: text-ingested
  documents always retain their body now, so the toggle no longer did anything. A retention
  control for file uploads (where the choice is real) arrives with the next SDK update.

## 0.6.0 — 2026-07-03

Initial open-source release (starting at 0.6.0 to reflect the internal iteration history) of app.vectros.ai — the data-plane reference
application for the Vectros platform, and a forkable example of building a
data app on the Vectros API.

### Added

- Records explorer: browse by type with schema-driven columns, client-side
  sort and filtering, server-side lookups (exact, range, and prefix on the
  schema's lookup fields), and a dual-mode create/edit editor with
  optimistic-concurrency conflict handling.
- Documents: browse by type and folder, server-side lookups (by external ID
  or any schema lookup field), typed metadata, an in-app Markdown viewer
  with click-to-view for file-backed documents, signed downloads, and
  document create via file upload or text ingest (with optional external
  IDs and update-if-exists semantics).
- Document and record curation: archive (soft-retract from search and AI
  recall, fully recoverable) and restore, plus replace-a-document's-file
  with automatic re-extraction and re-indexing.
- Folders: create, rename, and delete, with folder-scoped listing and
  "ask this folder" deep links into the AI workspace.
- Hybrid search: one ranked result set across records and documents, with
  ranking-mode, content-source, folder, and type filters.
- AI workspace: multi-turn chat over your data, single-shot ask with
  citations, and per-document Q&A, with a model picker.
- Audit-trail version history on records and documents, a context switcher,
  and a single-file re-brand surface (`src/brand.ts`).
