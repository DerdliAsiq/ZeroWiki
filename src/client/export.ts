// Sayfayı indirme. Kaynak, ekranda işlenmiş (temizlenmiş) .doc DOM'udur: sitenin göstermediği hiçbir şey dosyaya girmez.

/** DOM'un kullandığımız kadarı: dönüştürücü tarayıcı olmadan da sınanır. */
export type DomNode = {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<DomNode>;
  getAttribute?(name: string): string | null;
  hasAttribute?(name: string): boolean;
};

export type Run = { text: string; bold?: boolean; italics?: boolean; strike?: boolean; code?: boolean; link?: string };
export type Block =
  | { kind: 'text'; runs: Run[]; indent: number; heading?: number; marker?: string }
  | { kind: 'code'; text: string; indent: number }
  | { kind: 'table'; rows: Run[][][] }
  | { kind: 'hr' };

export type Meta = { title: string; byline: string; url: string };

// Word, XML'de geçersiz denetim karakteri görünce dosyayı açmaz.
const clean = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');
const children = (node: DomNode) => Array.from(node.childNodes);
const BLOCK = /^(P|H[1-6]|UL|OL|LI|PRE|BLOCKQUOTE|TABLE|HR|DIV|SECTION)$/;

/** Site içi bağlantı tam adres olur; sayfa içi çapa dosyada bir yere gitmediği için düşer. */
export const absoluteLink = (href: string | null | undefined, origin: string) =>
  !href || href.startsWith('#') ? undefined : href.startsWith('/') ? origin + href : href;

function inline(node: DomNode, style: Omit<Run, 'text'>, origin: string): Run[] {
  if (node.nodeType === 3) {
    const text = clean(node.textContent ?? '').replace(/\s+/g, ' ');
    return text ? [{ ...style, text }] : [];
  }
  if (node.nodeType !== 1) return [];
  const tag = node.nodeName.toUpperCase();
  if (tag === 'BR') return [{ ...style, text: '\n' }];
  if (tag === 'INPUT') return [{ ...style, text: node.hasAttribute?.('checked') ? '[x] ' : '[ ] ' }];
  const next = { ...style };
  if (tag === 'STRONG' || tag === 'B' || tag === 'TH') next.bold = true;
  if (tag === 'EM' || tag === 'I') next.italics = true;
  if (tag === 'DEL' || tag === 'S') next.strike = true;
  if (tag === 'CODE') next.code = true;
  if (tag === 'A') next.link = absoluteLink(node.getAttribute?.('href'), origin);
  return children(node).flatMap((child) => inline(child, next, origin));
}

export function toBlocks(root: DomNode, origin: string, indent = 0): Block[] {
  const blocks: Block[] = [];
  let runs: Run[] = [];
  const flush = (heading?: number) => {
    if (runs.some((r) => r.text.trim())) blocks.push({ kind: 'text', runs, indent, heading });
    runs = [];
  };
  for (const child of children(root)) {
    const tag = child.nodeName.toUpperCase();
    if (!BLOCK.test(tag)) {
      runs.push(...inline(child, {}, origin));
      continue;
    }
    flush();
    if (tag === 'HR') blocks.push({ kind: 'hr' });
    else if (tag === 'PRE') blocks.push({ kind: 'code', text: clean(child.textContent ?? '').replace(/\n$/, ''), indent });
    else if (/^H[1-6]$/.test(tag)) {
      runs = inline(child, {}, origin);
      flush(Number(tag[1]));
    } else if (tag === 'TABLE') {
      const rows: Run[][][] = [];
      const visit = (node: DomNode) => {
        for (const c of children(node)) {
          if (c.nodeName.toUpperCase() === 'TR') {
            rows.push(children(c).filter((cell) => /^T[HD]$/i.test(cell.nodeName)).map((cell) => inline(cell, {}, origin)));
          } else visit(c);
        }
      };
      visit(child);
      if (rows.length) blocks.push({ kind: 'table', rows });
    } else if (tag === 'UL' || tag === 'OL') {
      const items = children(child).filter((c) => c.nodeName.toUpperCase() === 'LI');
      const start = Number(child.getAttribute?.('start') ?? 1);
      items.forEach((item, i) => {
        const inner = toBlocks(item, origin, indent + 1);
        const marker = tag === 'OL' ? `${start + i}.` : '•';
        if (inner[0]?.kind === 'text') inner[0].marker = marker;
        else inner.unshift({ kind: 'text', runs: [], indent: indent + 1, marker });
        blocks.push(...inner);
      });
    } else blocks.push(...toBlocks(child, origin, tag === 'BLOCKQUOTE' ? indent + 1 : indent));
  }
  flush();
  return blocks;
}

const pdfRun = ({ text, bold, italics, strike, code, link }: Run) => ({
  text, bold, italics, link,
  ...(code && { background: '#f0f0f0' }),
  ...(link && { color: '#0b5ed7' }),
  ...((strike || link) && { decoration: strike ? ('lineThrough' as const) : ('underline' as const) }),
});

export function pdfDefinition(meta: Meta, blocks: Block[]) {
  const size = [20, 17, 14, 12, 11, 11];
  return {
    info: { title: meta.title },
    defaultStyle: { fontSize: 11, lineHeight: 1.25 },
    content: [
      { text: meta.title, fontSize: 24, bold: true },
      { text: `${meta.byline}\n${meta.url}`, fontSize: 9, color: '#555555', margin: [0, 4, 0, 16] as [number, number, number, number] },
      ...blocks.map((b) => {
        const margin = [('indent' in b ? b.indent : 0) * 14, 0, 0, 7] as [number, number, number, number];
        if (b.kind === 'hr') return { canvas: [{ type: 'line' as const, x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 0.5 }], margin };
        if (b.kind === 'code') return { text: b.text, preserveLeadingSpaces: true, fontSize: 9, background: '#f0f0f0', margin };
        if (b.kind === 'table') {
          const columns = Math.max(...b.rows.map((r) => r.length), 1);
          const body = b.rows.map((row) => Array.from({ length: columns }, (_, i) => ({ text: (row[i] ?? []).map(pdfRun) })));
          return { table: { headerRows: 1, widths: Array<string>(columns).fill('*'), body }, margin };
        }
        const text = [...(b.marker ? [{ text: `${b.marker} ` }] : []), ...b.runs.map(pdfRun)];
        return b.heading ? { text, fontSize: size[b.heading - 1], bold: true, margin } : { text, margin };
      }),
    ],
  };
}

export async function pdfBlob(meta: Meta, blocks: Block[]): Promise<Blob> {
  const [{ default: pdfMake }, { default: fonts }] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
  pdfMake.addVirtualFileSystem(fonts);
  return pdfMake.createPdf(pdfDefinition(meta, blocks)).getBlob();
}

export async function docxBlob(meta: Meta, blocks: Block[]): Promise<Blob> {
  const d = await import('docx');
  const run = ({ text, bold, italics, strike, code, link }: Run) => {
    const options = { text, bold, italics, strike, ...(code && { font: 'Courier New' }) };
    return link ? new d.ExternalHyperlink({ link, children: [new d.TextRun({ ...options, style: 'Hyperlink' })] }) : new d.TextRun(options);
  };
  const headings = [d.HeadingLevel.HEADING_1, d.HeadingLevel.HEADING_2, d.HeadingLevel.HEADING_3, d.HeadingLevel.HEADING_4, d.HeadingLevel.HEADING_5, d.HeadingLevel.HEADING_6];
  const body = blocks.map((b) => {
    if (b.kind === 'hr') return new d.Paragraph({ border: { bottom: { style: d.BorderStyle.SINGLE, size: 6, color: '999999' } } });
    if (b.kind === 'table') {
      const columns = Math.max(...b.rows.map((r) => r.length), 1);
      return new d.Table({
        width: { size: 100, type: d.WidthType.PERCENTAGE },
        rows: b.rows.map((row) => new d.TableRow({
          children: Array.from({ length: columns }, (_, i) => new d.TableCell({ children: [new d.Paragraph({ children: (row[i] ?? []).map(run) })] })),
        })),
      });
    }
    const indent = { left: b.indent * 360 };
    if (b.kind === 'code') {
      return new d.Paragraph({ indent, children: b.text.split('\n').map((line, i) => new d.TextRun({ text: line, font: 'Courier New', size: 18, break: i ? 1 : 0 })) });
    }
    return new d.Paragraph({
      indent,
      heading: b.heading ? headings[b.heading - 1] : undefined,
      children: [...(b.marker ? [new d.TextRun(`${b.marker} `)] : []), ...b.runs.map(run)],
    });
  });
  const document = new d.Document({
    title: meta.title,
    sections: [{
      children: [
        new d.Paragraph({ text: meta.title, heading: d.HeadingLevel.TITLE }),
        new d.Paragraph({ text: meta.byline }),
        new d.Paragraph({ children: [run({ text: meta.url, link: meta.url })] }),
        ...body,
      ],
    }],
  });
  return d.Packer.toBlob(document);
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** `body` işlenmiş DOM'un innerHTML'idir (ham HTML içermez); başlık ve künye kaçışlanır. */
export const htmlDocument = (meta: Meta, body: string) => `<!doctype html>
<html lang="az">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(meta.title)}</title>
<style>body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:16px/1.6 system-ui,sans-serif}pre{overflow-x:auto;background:#f0f0f0;padding:.75rem}table{border-collapse:collapse}th,td{border:1px solid #bbb;padding:.25rem .5rem}blockquote{margin-left:0;padding-left:1rem;border-left:3px solid #bbb}</style>
</head>
<body>
<h1>${escapeHtml(meta.title)}</h1>
<p><small>${escapeHtml(meta.byline)}<br><a href="${escapeHtml(meta.url)}">${escapeHtml(meta.url)}</a></small></p>
${body}
</body>
</html>
`;

export const fileName = (title: string, extension: string) =>
  `${title.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-').trim().slice(0, 100) || 'sehife'}.${extension}`;
