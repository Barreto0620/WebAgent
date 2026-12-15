import { posix } from "node:path";
import JSZip from "jszip";

const RELATIONSHIP = /<Relationship\b[^>]*>/g;
const ABSOLUTE_TARGET = /\bTarget="\/([^"]+)"/;

/**
 * Corrige .xlsx com caminhos internos absolutos.
 *
 * Planilhas geradas por openpyxl (Python), .NET e alguns exportadores gravam nos arquivos
 * de relacionamento caminhos como Target="/xl/tables/table1.xml". O formato permite, mas o
 * ExcelJS só entende caminhos relativos ("../tables/table1.xml") e quebra com
 * "Cannot read properties of undefined (reading 'name')".
 *
 * Reescreve só esses caminhos (links externos ficam intactos). Arquivo sem o problema volta igual.
 */
export async function normalizeXlsx(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  let changed = false;

  for (const path of Object.keys(zip.files)) {
    if (!path.endsWith(".rels")) continue;
    const file = zip.file(path);
    if (!file) continue;
    const xml = await file.async("string");
    // "xl/worksheets/_rels/sheet1.xml.rels" → pasta da parte dona: "xl/worksheets"; "_rels/.rels" → raiz
    const ownerDir = posix.dirname(posix.dirname(path));
    const base = ownerDir === "." ? "" : ownerDir;

    const fixed = xml.replace(RELATIONSHIP, (tag) => {
      if (/\bTargetMode="External"/.test(tag)) return tag;
      const m = tag.match(ABSOLUTE_TARGET);
      if (!m) return tag;
      const relative = posix.relative(posix.join("/", base), posix.join("/", m[1]!));
      changed = true;
      return tag.replace(ABSOLUTE_TARGET, `Target="${relative}"`);
    });
    if (fixed !== xml) zip.file(path, fixed);
  }

  return changed ? zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }) : buffer;
}
