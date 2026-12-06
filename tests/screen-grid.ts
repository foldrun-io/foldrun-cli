// A terminal screen for tests: what a person sees after koder's bytes, as rows of text. Only what koder writes is
// understood — printable text (wide characters two cells), CR, LF, CSI A/B/C/D/G/H/K/J and 2K, ESC 7/8, a scrolling
// region (CSI r), and the modes and colours it sets (ignored). Lines that scroll off the top of a region that starts
// at row 1 go to `scrollback`, as xterm and Apple Terminal keep them.

import { displayWidth } from "../src/cells.mjs";

const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export class Screen {
  rows: string[][];
  scrollback: string[] = [];
  x = 0;
  y = 0;
  saved = { x: 0, y: 0 };
  top = 0;
  bottom: number;
  cols: number;
  height: number;
  constructor(cols: number, height: number) {
    this.cols = cols;
    this.height = height;
    this.rows = Array.from({ length: height }, () => this.blank());
    this.bottom = height - 1;
  }
  blank(): string[] {
    return Array.from({ length: this.cols }, () => " ");
  }
  lf() {
    if (this.y === this.bottom) {
      const gone = this.rows.splice(this.top, 1)[0];
      if (this.top === 0) this.scrollback.push(gone.join("").trimEnd());
      this.rows.splice(this.bottom, 0, this.blank());
    } else if (this.y < this.height - 1) this.y++;
  }
  put(g: string) {
    const w = Math.max(1, displayWidth(g));
    if (this.x + w > this.cols) {
      this.x = 0;
      this.lf();
    }
    this.rows[this.y][this.x] = g;
    for (let k = 1; k < w; k++) this.rows[this.y][this.x + k] = "";
    this.x += w;
  }
  write(data: string) {
    let i = 0;
    while (i < data.length) {
      const ch = data[i];
      if (ch === "\x1b") {
        const csi = /^\x1b\[([?>]?)([\d;]*)([ -\/]*)([@-~])/.exec(data.slice(i));
        if (csi) {
          this.csi(csi[1], csi[2], csi[4]);
          i += csi[0].length;
          continue;
        }
        const osc = /^\x1b\][^\x07\x1b]*(\x07|\x1b\\)/.exec(data.slice(i));
        if (osc) {
          i += osc[0].length;
          continue;
        }
        if (data[i + 1] === "7") this.saved = { x: this.x, y: this.y };
        if (data[i + 1] === "8") ({ x: this.x, y: this.y } = this.saved);
        i += 2;
        continue;
      }
      if (ch === "\r") this.x = 0;
      else if (ch === "\n") {
        this.lf();
        this.x = 0; // a pty turns LF into CR LF (onlcr)
      } else if (ch === "\x07" || ch === "\b") {
        if (ch === "\b") this.x = Math.max(0, this.x - 1);
      } else {
        const g = seg.segment(data.slice(i, i + 16)).containing(0)?.segment ?? ch;
        if (g >= " ") this.put(g);
        i += g.length;
        continue;
      }
      i++;
    }
  }
  csi(priv: string, params: string, final: string) {
    if (priv) return; // modes: cursor, paste, synchronized output
    const n = params.split(";").map((p) => (p === "" ? NaN : Number(p)));
    const a = Number.isNaN(n[0]) ? 1 : n[0];
    switch (final) {
      case "A":
        this.y = Math.max(this.y >= this.top ? this.top : 0, this.y - a);
        break;
      case "B":
        this.y = Math.min(this.y <= this.bottom ? this.bottom : this.height - 1, this.y + a);
        break;
      case "C":
        this.x = Math.min(this.cols - 1, this.x + a);
        break;
      case "D":
        this.x = Math.max(0, this.x - a);
        break;
      case "G":
        this.x = Math.min(this.cols - 1, a - 1);
        break;
      case "H":
        this.y = Math.min(this.height - 1, (Number.isNaN(n[0]) ? 1 : n[0]) - 1);
        this.x = Math.min(this.cols - 1, (Number.isNaN(n[1]) ? 1 : n[1]) - 1);
        break;
      case "K": {
        const m = Number.isNaN(n[0]) ? 0 : n[0];
        const row = this.rows[this.y];
        for (let k = m === 1 ? 0 : m === 2 ? 0 : this.x; k < (m === 1 ? this.x + 1 : this.cols); k++) row[k] = " ";
        break;
      }
      case "J": {
        const m = Number.isNaN(n[0]) ? 0 : n[0];
        if (m === 0) {
          this.csi("", "0", "K");
          for (let r = this.y + 1; r < this.height; r++) this.rows[r] = this.blank();
        } else if (m === 2) this.rows = Array.from({ length: this.height }, () => this.blank());
        break;
      }
      case "r":
        this.top = Number.isNaN(n[0]) ? 0 : n[0] - 1;
        this.bottom = Number.isNaN(n[1]) ? this.height - 1 : n[1] - 1;
        this.x = 0;
        this.y = 0;
        break;
      default:
        break; // m (colours), t (title stack), and the rest: nothing on the grid
    }
  }
  /** The screen as text, trailing blanks off each row. */
  text(): string {
    return this.rows.map((r) => r.join("").trimEnd()).join("\n");
  }
}
