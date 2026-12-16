import { expect, test } from 'vitest';
import { type DomNode, docxBlob, fileName, htmlDocument, pdfDefinition, toBlocks } from '../src/client/export.ts';

const text = (value: string): DomNode => ({ nodeType: 3, nodeName: '#text', textContent: value, childNodes: [] });
const el = (nodeName: string, childNodes: (DomNode | string)[] = [], attrs: Record<string, string> = {}): DomNode => {
  const nodes = childNodes.map((c) => (typeof c === 'string' ? text(c) : c));
  return {
    nodeType: 1, nodeName, childNodes: nodes,
    textContent: nodes.map((n) => n.textContent).join(''),
    getAttribute: (name) => attrs[name] ?? null,
    hasAttribute: (name) => name in attrs,
  };
};

const doc = el('DIV', [
  el('H2', ['Giriş']), '\n',
  el('P', ['Bax: ', el('A', ['XSS'], { href: '/p/3' }), ' və ', el('STRONG', ['vacib']), el('A', [' çapa'], { href: '#h-x' })]),
  el('UL', ['\n', el('LI', ['bir', el('OL', [el('LI', ['iç'])])]), el('LI', [el('P', ['iki'])])]),
  el('PRE', [el('CODE', ['ls -la\n  cd /\n'])]),
  el('TABLE', [el('THEAD', [el('TR', [el('TH', ['a']), el('TH', ['b'])])]), el('TBODY', [el('TR', [el('TD', ['1'])])])]),
  el('HR'),
]);
const meta = { title: 'Ad <b>', byline: 'Müəllif', url: 'https://w.example/p/1' };

test('işlenmiş DOM bloklara çevrilir: bağlantılar tam adres, iç içe liste, kod, tablo', () => {
  const blocks = toBlocks(doc, 'https://w.example');
  expect(blocks.map((b) => b.kind)).toEqual(['text', 'text', 'text', 'text', 'text', 'code', 'table', 'hr']);
  expect(blocks[0]).toMatchObject({ heading: 2 });
  expect(blocks[1]).toMatchObject({ runs: [{ text: 'Bax: ' }, { text: 'XSS', link: 'https://w.example/p/3' }, { text: ' və ' }, { text: 'vacib', bold: true }, { text: ' çapa', link: undefined }] });
  expect(blocks.slice(2, 5)).toMatchObject([{ marker: '•', indent: 1 }, { marker: '1.', indent: 2 }, { marker: '•', indent: 1 }]);
  expect(blocks[5]).toMatchObject({ text: 'ls -la\n  cd /' });
});

test('html başlığı kaçışlar; docx gerçek zip üretir; pdf tablosu kısa satırı tamamlar', async () => {
  const blocks = toBlocks(doc, 'https://w.example');
  expect(htmlDocument(meta, '<p>x</p>')).toContain('<h1>Ad &#60;b&#62;</h1>');
  const bytes = new Uint8Array(await (await docxBlob(meta, blocks)).arrayBuffer());
  expect(String.fromCharCode(bytes[0]!, bytes[1]!)).toBe('PK');
  const table = pdfDefinition(meta, blocks).content.find((c) => 'table' in c) as { table: { body: unknown[][] } };
  expect(table.table.body.map((row) => row.length)).toEqual([2, 2]);
  expect(fileName('a/b:"c', 'pdf')).toBe('a-b-c.pdf');
});
