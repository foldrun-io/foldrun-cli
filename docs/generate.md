# Generate files

Open a file in **Storage**, choose **Generate**, select a format and check the quoted price. The new file appears at the project’s storage root. For example, open `brief.md` and choose PDF to create `brief.md.pdf`. A marked secret cannot be used as a source.

From your computer, preview the price with `--dry-run`. Omit it to have the CLI fetch a fresh quote and run the job with that price as its ceiling.

```sh
foldrun generate pdf brief.md --to studio --dry-run
foldrun generate pdf brief.md --as summary.pdf --to studio
foldrun generate xlsx figures.json --template default --to studio
foldrun generate zip brief.md figures.json --to studio
foldrun generate png --from charts/chart.svg --as chart.png --to studio
```

## Inputs

Send `POST /v1/projects/{project}/storage/generate` with project write access. Use a new filename including its extension, without directories. The API defaults to `output.<format>`. Supply exactly one of `markdown`, `spec`, `files` or a stored source `path`. The CLI and dashboard read a JSON file as the spec itself, an SVG drawing as `spec.svg`, and other text as Markdown. ZIP takes the original bytes.

```json
{"format":"pptx","name":"review.pptx","template":"default","spec":{"slides":[{"title":"Week 1","body":"Three orders shipped."}]},"quote":true}
```

A quote returns `{name,usd}` without rendering. To create the file, remove `quote` and send the returned dollar amount as `max_usd`. Use a new Idempotency-Key for the write and reuse it for retries. Success returns `{wrote,size,usd}` with size in bytes.

| Format | Input |
|---|---|
| txt, md | `markdown` or `spec: {"text":"Hello"}`. UTF-8, preserved literally. |
| json | Any JSON value in `spec`, pretty printed. |
| csv, xlsx | `spec: {"rows":[["Item","Count"],["Tea",3]]}`. Up to 10,000 rows and 256 cells per row. XLSX freezes and styles the header. Strings are literal. CSV preserves values, so check untrusted formulas before opening in a spreadsheet. |
| docx, pdf | `markdown` or `spec: {"text":"# Report\nThree orders"}`. A line starting with `# ` is a heading. Other lines are paragraphs. |
| pptx | `spec: {"slides":[{"title":"Sales","body":"Three orders"}]}` or Markdown with a title on the first line and slides separated by a line containing `---`. Up to 80 editable widescreen slides, 75 characters per title and 500 per body. |
| svg, png | `spec: {"svg":"<svg width='120' height='80'><circle cx='40' cy='40' r='30'/></svg>"}`. Static shapes, paths, groups and text only. Integer width and height up to 2048. No links, scripts, styles or embedded images. PNG also accepts `markdown` and renders the first page at 144 dpi. |
| zip | `files: [{"name":"a.txt","base64":"SGk="}]`. Up to 100 unique flat names. |

Office files use the built-in `default` template. The request limit is 4 MiB including base64 and the output limit is 32 MiB. Rendering stops after 20 seconds. Each job is quoted before work starts. Unpriced formats return 503, a higher price than your ceiling or an existing filename returns 409, and an invalid render spec returns 422.

## Agents and flows

```yaml
tools: [generate]
limits: {generate.pptx: 10, generate.pdf: 3}
```

In a cloud step, call `generate` with a filename, format and inline input. The agent sees `project/storage/<name>` and the run copies it back to storage. A local agent needs a cloud run. The CLI reaches the hosted service directly. For Messages, use [file_generate](api-usage#generate-output-files).
