import { useQuery } from '@tanstack/react-query';
import { Bold, Code, Heading2, Italic, Link2, List, ListOrdered, Quote } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { byteLength, LIMITS } from '../../shared/rules.ts';
import { trpc } from '../trpc.ts';
import { Markdown } from './Markdown.tsx';

const linkText = (s: string) => s.replace(/[[\]\\]/g, '\\$&');

export function Editor({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const pages = useQuery(trpc.pages.list.queryOptions());
  const size = byteLength(value);
  // Telefonda yazma ve önizleme sekmeli; geniş ekranda ikisi birden görünür.
  const [preview, setPreview] = useState(false);

  const selection = () => area.current!.value.slice(area.current!.selectionStart, area.current!.selectionEnd);
  // Seçili metni (yoksa yer tutucuyu) işaretlerle sarar; sonrasında metin seçili kalır, yazınca yerine geçer.
  const insert = (before: string, placeholder: string, after = '', change = (s: string) => s) => {
    const el = area.current!;
    el.focus();
    const start = el.selectionStart;
    const inner = change(selection() || placeholder);
    // execCommand: geri alma (Ctrl+Z) çalışmaya devam etsin.
    document.execCommand('insertText', false, before + inner + after);
    el.setSelectionRange(start + before.length, start + before.length + inner.length);
  };
  const wrap = (mark: string) => insert(mark, 'mətn', mark);
  const prefix = (mark: (index: number) => string) => {
    const el = area.current!;
    // Seçim satır ortasında başlasa da işaret satır başına gelir.
    const lineStart = el.selectionStart && el.value.lastIndexOf('\n', el.selectionStart - 1) + 1;
    el.setSelectionRange(lineStart, el.selectionEnd);
    if (!selection().includes('\n')) insert(mark(0), 'mətn');
    else insert('', '', '', (s) => s.split('\n').map((line, i) => mark(i) + line).join('\n'));
  };

  const tools = [
    ['Qalın', Bold, () => wrap('**')],
    ['Kursiv', Italic, () => wrap('_')],
    ['Başlıq', Heading2, () => prefix(() => '## ')],
    ['Siyahı', List, () => prefix(() => '- ')],
    ['Nömrəli siyahı', ListOrdered, () => prefix((i) => `${i + 1}. `)],
    ['Sitat', Quote, () => prefix(() => '> ')],
    ['Kod', Code, () => (selection().includes('\n') ? insert('\n```\n', '', '\n```\n') : insert('`', 'kod', '`'))],
    ['Keçid', Link2, () => insert('[', 'keçid mətni', '](https://)', linkText)],
  ] as const;

  return (
    <div className="space-y-2">
      <div className="flex gap-1 md:hidden">
        <Button type="button" size="sm" variant={preview ? 'ghost' : 'secondary'} aria-pressed={!preview} onClick={() => setPreview(false)}>Yaz</Button>
        <Button type="button" size="sm" variant={preview ? 'secondary' : 'ghost'} aria-pressed={preview} onClick={() => setPreview(true)}>Önizləmə</Button>
      </div>
      <div
        role="toolbar" aria-label="Mətn alətləri"
        className={`flex-wrap items-center gap-1 md:flex ${preview ? 'hidden' : 'flex'}`}
      >
        {tools.map(([label, Icon, run]) => (
          <Button key={label} type="button" variant="outline" size="icon-sm" aria-label={label} title={label} onClick={run}>
            <Icon />
          </Button>
        ))}
        <NativeSelect
          aria-label="Səhifəyə keçid əlavə et"
          value=""
          onChange={(e) => {
            const page = pages.data?.find((p) => p.id === Number(e.target.value));
            if (page) insert('[', page.title, `](/p/${page.id})`, linkText);
          }}
        >
          <NativeSelectOption value="">Səhifəyə keçid…</NativeSelectOption>
          {pages.data?.map((p) => <NativeSelectOption key={p.id} value={p.id}>{p.title}</NativeSelectOption>)}
        </NativeSelect>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className={`space-y-1.5 ${preview ? 'hidden md:block' : ''}`}>
          <Label htmlFor={id}>Mətn</Label>
          <Textarea
            id={id} ref={area} value={value} onChange={(e) => onChange(e.target.value)}
            className="min-h-96 font-mono text-sm" aria-describedby={`${id}-size`} spellCheck={false}
          />
          <p id={`${id}-size`} className={`text-sm ${size > LIMITS.pageBytes ? 'text-destructive' : 'text-muted-foreground'}`}>
            {(size / 1024).toFixed(1)} / {LIMITS.pageBytes / 1024} KB
          </p>
        </div>
        <section aria-label="Önizləmə" className={`space-y-1.5 ${preview ? '' : 'hidden md:block'}`}>
          <p className="hidden text-sm font-medium md:block">Önizləmə</p>
          <div className="min-h-96 overflow-x-auto rounded-md border bg-card p-4">
            <Markdown>{value}</Markdown>
          </div>
        </section>
      </div>
    </div>
  );
}
