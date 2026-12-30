# Generate files

Open a file in **Storage**, choose **Generate**, select a format and check the quoted price. The new file appears at the project’s storage root. For example, open `brief.md` and choose PDF to create `brief.md.pdf`. A marked secret cannot be used as a source.

From your computer, preview the price with `--dry-run`. Omit it to have the CLI fetch a fresh quote and run the job with that price as its ceiling.

```sh
cloudagent generate pdf brief.md --to studio --dry-run
cloudagent generate pdf brief.md --as summary.pdf --to studio
cloudagent generate xlsx figures.json --template default --to studio
cloudagent generate zip brief.md figures.json --to studio
cloudagent generate png --from charts/chart.svg --as chart.png --to studio
```

## Inputs

Send `POST /v1/projects/{project}/storage/generate` with project write access. Use a new filename, without directories; a missing extension is added. The API defaults to `output.<format>`. Supply exactly one of `markdown`, `spec`, `files` or a stored source `path`. The CLI and dashboard read a JSON file as the spec itself, an SVG drawing as `spec.svg`, an HTML page as `spec.html`, and other text as Markdown. ZIP takes the original bytes.

```json
{"format":"pptx","name":"review.pptx","template":"default","spec":{"slides":[{"title":"Week 1","body":"Three orders shipped."}]},"quote":true}
```

A quote returns `{name,usd}` without rendering. To create the file, remove `quote` and send the returned dollar amount as `max_usd`. Use a new Idempotency-Key for the write and reuse it for retries. Success returns `{wrote,size,usd}` with size in bytes.

| Format | Input |
|---|---|
| txt, md | `markdown` or `spec: {"text":"Hello"}`. UTF-8, preserved literally. |
| json, yaml | Any JSON value in `spec`, pretty printed. |
| xml | `spec: {"text":"<a>…</a>"}`. Kept as written once it is known to be well formed. UTF-8, no doctype. |
| csv, xlsx | `spec: {"rows":[["Item","Count"],["Tea",3]]}`. Up to 10,000 rows and 256 cells per row. XLSX freezes and styles the header. Strings are literal. CSV preserves values, so check untrusted formulas before opening in a spreadsheet. |
| docx, pdf | `markdown` or `spec: {"text":"# Report\nThree orders"}`: headings, lists, tables, bold and code. PDF also takes a [deck](#decks) or a [page](#pages). |
| pptx | A [deck](#decks), or Markdown: a slide starts at each `# ` or `## ` heading, or after a line containing `---`. |
| svg, png | `spec: {"svg":"<svg width='120' height='80'>…</svg>"}`. Static shapes, paths, groups and text only. Integer width and height up to 2048. No links, scripts, styles or embedded images. PNG also takes `markdown` (the first page), a [deck](#decks) (every slide on one picture) or a [page](#pages). |
| zip, tar | `files: [{"name":"a.txt","base64":"SGk="}]`. Up to 100 unique flat names. |
| gz | `files` with exactly one file. For a `.tar.gz`, make the tar first. |

Word and Excel files use the built-in `default` template. The request limit is 4 MiB including base64 and the output limit is 32 MiB. Rendering stops after 20 seconds. Each job is quoted before work starts. Unpriced formats return 503, a higher price than your ceiling or an existing filename returns 409, and an invalid render spec returns 422.

## Decks

One spec makes an editable PowerPoint file, a PDF with a page for each slide, or one PNG that shows them all. Text, tables and charts stay editable in PowerPoint.

```json
{
  "accent": "#0F766E",
  "footer": "Nika Coffee",
  "slides": [
    {"layout": "title", "title": "Open a second branch in May", "subtitle": "Plan for the partners"},
    {"layout": "chart", "title": "Weekends carry half the week", "notes": "Monday is low: the office is closed.",
     "chart": {"type": "column", "labels": ["Sat", "Sun", "Mon"], "series": [{"name": "Guests", "values": [310, 280, 120]}]}},
    {"layout": "closing", "title": "We need a yes by 1 March"}
  ]
}
```

| Layout | Fields |
|---|---|
| `title`, `section`, `closing` | `title`, `subtitle`, `body` |
| `content` | `title`, `body` (lines, `- ` for bullets), `image` |
| `columns` | `title`, `columns`: 2 or 3 of `{title, body}` |
| `numbers` | `title`, `numbers`: 1 to 4 of `{value, label}` |
| `table` | `title`, `rows`: up to 15 rows of 8 cells, the first the header |
| `chart` | `title`, `chart`: `type` is `bar`, `column`, `line`, `pie` or `doughnut`; up to 24 labels and 6 series, or 8 slices |
| `quote` | `title`, `quote`, `by` |
| `image` | `title`, `image`, `caption` |

Every slide also takes `notes`, what the speaker says. An `image` is `{"base64": "…", "alt": "…"}`, a PNG or JPEG. Without a `layout`, the fields decide it. The direction follows the language of the words; `dir: "rtl"` or `"ltr"` sets it. Up to 80 slides. Text that does not fit its slide is refused with the slide's number.

`template` picks the look: `default`, `dark`, `editorial` or `bold`.

## Pages

A PDF or PNG can be drawn from one HTML page, as a browser shows it: `spec: {"html": "…", "width": 1080, "height": 1350}`. `artboard` is the `id` of one element to draw; without it, the one element with the class `artboard` is drawn, or the whole page. A PNG has two pixels for each of the page's. A PDF follows the page's own `@page` size.

The page must carry everything it shows: pictures as `data:` addresses, styles in a `<style>`. Scripts and addresses on the internet are refused. Persian fonts: Vazirmatn, Lalezar, Markazi Text. Latin: Manrope, Archivo, Archivo Black, IBM Plex Sans, IBM Plex Mono, Spectral.

## Files on your computer

`--here` makes the file with no project and saves it beside its source. It uses the key Claude Code has, and is paid from your credits.

```sh
cloudagent generate pptx deck.json --here --template editorial
cloudagent generate png poster.html#front --here --as poster.png
```

It reads and saves in the folder you run it in, and nowhere else. Pictures, fonts and stylesheets the source names there are sent with it. An existing file is kept unless you add `--replace`. `--dry-run` shows the price.

In Claude Code, `/slides`, `/design` and `/whiteboard` do this for you: Claude writes the source, makes the file, looks at it and corrects it. The setup adds them. In Claude Desktop, type `/design` and pick `cloudagent:design-page`.

An app calls `POST /v1/generate` on the model host with an API key:

```json
{"input": {"format": "pptx", "name": "deck.pptx", "template": "dark", "spec": {"slides": []}}, "options": {"max_usd": 0.05}}
```

The answer is `{id, tool, status, result: {name, usd, size, base64}, usage}`. `options.quote: true` returns the price alone. A refused job costs nothing. At most 20 files a minute, three at once, for one organization. A file over 12 MB is refused: use smaller pictures.

The first file after a quiet time can take a minute or more to start. Without the header `Foldrun-Keepalive: json` such a call answers `503` with `Retry-After`, uncharged; send it again. With the header the reply is kept open and is always `200`, so look for `error` in its body.

## Agents and flows

```yaml
tools: [generate]
limits: {generate.pptx: 10, generate.pdf: 3}
```

In a cloud step, call `generate` with a filename, format and inline input. The agent sees `project/storage/<name>` and the run copies it back to storage. A local agent needs a cloud run. The CLI reaches the hosted service directly. For Messages, use [file_generate](api-usage#generate-output-files).

The gallery skills `slides`, `design` and `whiteboard` teach an agent to make these well. A deck every Saturday takes one agent and one flow:

```markdown
---
name: reporter
description: Turns the week's figures into a short deck.
tools: [read, write, generate]
skills: [slides]
---

You make one short deck from the figures you are given. Use only those
figures. Look at the picture of the deck before you make the final file.
```

```markdown
---
trigger: schedule
schedule: "0 8 * * 6"
timezone: Asia/Tehran
owner: ana@example.com
---

1. [[reporter]] — Make a deck of five slides about last week from project/storage/week.csv. Save it as weekly-<date>.pptx, with today's date in the name.
```
