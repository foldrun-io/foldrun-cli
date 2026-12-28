# Storage and sharing

Two kinds of file live in a project, and the dashboard shows them on two
pages. **Files** is the markdown source — agents, flows, tools, knowledge —
the thing you edit and deploy. **Storage** is bytes: what agents produce
and what people upload — reports, CSVs, images, PDFs. This page is about the
second.

## Rename a stored file or folder

Open a file in Storage and choose **Rename**, or choose **Rename** on a folder row. Review the paths and confirm. From the CLI, run `cloudagent storage mv drafts/reports final/reports --to my-desk --dry-run` to preview, then remove `--dry-run` to apply. The storage index changes every path under the folder together. The bytes, provenance and secret marks stay with each file.

## Where it lives, from an agent's point of view

An agent writes a deliverable to `project/storage/` (the older
`../../storage/` is the same place) and it appears on the project's Storage page once the
agent finishes, kept and downloadable. Uploads dropped on that page land in the same
directory and are there for the next run to read.

Two neighbours are not storage:

- **`outputs/`** is the agent's scratch, archived with the run — read it from
  the run page, not from Storage.
- **`state/`** is what the next run needs — a cursor, a history line — and a
  person rarely reads it.

The rule: a value regenerated each run is `storage/`; a value accumulated
across runs is `state/`.

## Limits

One object up to 512 MB; a project up to 5 GB, shown on the Storage page.
Both are platform settings (`FOLDRUN_STORAGE_MAX_MB`,
`FOLDRUN_STORAGE_QUOTA_MB`). Storage is metered per GB-month where billing is
on.

Both limits hold for a direct upload too. An upload asks for its URL with the
file's length (`POST …/storage/upload-url` with `path`, `sha`, `size`); the
limits are checked then, and the length is signed into the URL, so the bucket
refuses a body of any other length. Recording the file afterwards measures
the object the bucket holds; the record, the limit and the quota use that,
never the length the client claimed, and an object over a limit is removed.

Storage belongs to a project that exists: a name with no project is a
`404`, never a fresh, empty store.

## Under the hood

Blobs are content-addressed and go to object storage (S3-compatible — R2, S3
— or local disk on a small install); the index of what exists stays with the
project. Uploading the same bytes under a second name costs nothing, and a
rename moves no data. A run pod never holds the bucket credential: it reads
and writes through presigned URLs, so an agent that goes wrong cannot list or
delete what other projects stored.

## Sharing a file

Some work is not done until something outside can fetch the bytes — a
Google Business Profile post will not accept image data and wants a URL it
can GET for itself. A share is a public link to one file:

```
POST /v1/projects/<ws>/shares   { "path": "storage/cover.jpg", "ttlDays": 7 }
→ https://<your-install>/s/<token>
```

or **Share** on the run page's Out column, or on the Storage page, or from
the terminal:

```
cloudagent storage share cover.jpg --to <ws>        # 7 days; --ttl 30, or --forever
cloudagent storage shares --to <ws>                 # live links; --all shows expired and revoked
cloudagent storage unshare <token|id> --to <ws>
```

- Links expire in **7 days** unless you say otherwise; `null` never expires.
- The token is 24 random bytes and never derived from the path; every failed
  fetch is the same 404, so a guesser learns nothing.
- Only `storage/`, `outputs/` and `files/` can be shared. An agent talked
  into sharing is confined to what the project produced and can never hand
  out `memory/`, a prompt, or a credential.
- Revoking is permanent; a re-share mints a new token.
- Revoking takes effect at once: a link is served `Cache-Control: private,
  no-store`, so no CDN keeps answering it after a revoke or its expiry.
- Only an admin, or the person who made a link, sees its token and can copy
  it. Everyone else sees that the file is shared, by whom and until when;
  an editor can still revoke it (by its id).
- Deleting a project revokes its links and deletes its stored files.
  Renaming one moves both: its links keep working, under the new name.
- A link answers at most 120 requests a minute to one caller (where a trusted
  proxy names the caller) and 1,200 a minute in all, then `429` with
  `Retry-After`. The file is streamed, never read whole into memory.

Files written under **`storage/public/`** get a link automatically after the
run — for the agent that needs a URL for what it just produced.

Before a file there is published it is checked, and its link serves **the
checked copy only**:

- A file that holds one of the run's secrets (as written, or encoded the way a
  tool prints it; a short one where it stands alone in text), a private key
  block or a known key shape gets **no link**, and every link it already had is
  revoked. The run's trail says `not shared: <path> — it holds the secret
  <NAME>`, naming the secret, never its value. That exact version is
  remembered: no later run publishes the same bytes. Take the secret out of the
  file, or keep the file outside `storage/public/`.
- A file that passes is kept as it is, by its hash, in the project's file
  store. Its link serves that copy, whatever happens to the file afterwards: a
  later edit, by a run or an upload, reaches the link only once the next run's
  check passes it (the link stays the same).
- A link made before this check existed serves nothing until a run checks its
  file again.

Shares need the install to know its public address (`FOLDRUN_PUBLIC_URL`);
without it the request answers `409` rather than minting a link that only
works from inside.

A share is a record the platform keeps, not a file in the project: minted
from the dashboard or after an agent's work, it lands in the platform's database,
so every web and worker process sees the same links and a link survives a
project being redeployed.

## A file that holds a secret

When a run saves its files, each one is checked for the secrets the run's
steps held (as written, or encoded the way a tool prints them), a private
key block, a known key shape and a password inside a URL. A file found
holding one is **marked**, and the run's trail says so, naming the secret,
never its value:

```
files: debug.txt — it holds the secret CRM_TOKEN. It is kept as written, but no share link serves it and only editors and above can open it; take the secret out and save the file again
```

A marked file:

- **is kept exactly as written**: CloudAgent never rewrites a file, so a config
  or a signed file still works for the next step that needs it;
- **is served by no share link**: making one is refused (`409`), and a link
  made before the mark serves nothing;
- **opens for editors and above only**: a viewer cannot download or
  preview it (`403`, with the reason). Its text is not extracted for anyone
  (`409`): download it instead;
- **is marked in Storage** (Holds a secret) and in `cloudagent storage ls`.

The mark goes when the file is saved again without the secret: by a run that
writes it clean, or by your own upload. A link made before then serves the
new copy again. A file the check could not finish is marked too, and so is
one a run saved after it was picked up on another machine, before its
secrets could be checked again. A run that does not hold the secret a mark
names cannot lift the mark by rewriting the file; your own upload always
can.

<span id="the-account-view"></span>

## The organization view

Storage at the organization level lists every project as its own section, each
closed until you open it, with each file's size, age and share state. It is a
view: a run still sees only its own project's folder.

You can upload any file, of any type, to any project from there. Use
**Upload** in the toolbar and pick the project, use the **Upload** button on
a project's section, or drop files onto that section. From a terminal,
`cloudagent storage put` does the same, and it takes folders whole:

```sh
cloudagent storage put report.pdf photos/ --into inspections/ --to blog-desk
cloudagent storage put draft.md --as drafts/today.md --to blog-desk
```

## Previews

Click a file to read it without downloading it. Images, video, audio, PDFs
and fonts play in the browser as themselves. Everything else is parsed on the
server and drawn as what it is:

| What | Formats |
|---|---|
| text and code | txt, md, mdx, json, yaml, csv as a table, source files, logs, anything that reads as text |
| office | docx, xlsx, pptx, odt, ods, odp, rtf; legacy doc, xls and ppt as their text |
| Apple and design | pages, numbers, key, sketch, xd by the preview picture inside them |
| camera and layered images | RAW (cr2, nef, arw, dng and others), psd, tiff, heic by their embedded preview; svg and svgz as a picture |
| mail and contacts | eml, mht, ics, vcf |
| notebooks and links | ipynb, url, webloc |
| archives | zip, tar, tgz, gz by their contents; 7z, rar and others by name only |
| 3D | stl, obj, ply, glb, drawn and turned by dragging |

A stored web page opens in a sandboxed frame with scripts off, and an SVG
only as an image, so a file cannot run code on the dashboard. Anything the
preview cannot read shows its first bytes, and the download button always
gives the file itself. Files over 25 MB are not previewed.
