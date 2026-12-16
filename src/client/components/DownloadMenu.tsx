import { Download } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { type RefObject, useState } from 'react';
import { ErrorText } from '@/components/common';
import { Button } from '@/components/ui/button';
import { absoluteLink, docxBlob, fileName, htmlDocument, pdfBlob, toBlocks } from '../export.ts';

const FORMATS = [['md', 'Markdown (.md)'], ['pdf', 'PDF (.pdf)'], ['docx', 'Word (.docx)'], ['html', 'Veb səhifə (.html)'], ['txt', 'Düz mətn (.txt)']] as const;
type Format = (typeof FORMATS)[number][0];

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `body` ekrandaki işlenmiş metnin kutusu, `content` sayfanın Markdown'ı. */
export function DownloadMenu({ title, byline, content, body }: { title: string; byline: string; content: string; body: RefObject<HTMLElement | null> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function build(format: Format, doc: HTMLElement): Promise<Blob> {
    const origin = location.origin;
    const meta = { title, byline, url: origin + location.pathname };
    const text = (s: string, type: string) => new Blob([s], { type: `${type};charset=utf-8` });
    if (format === 'md') return text(content.replaceAll('](/p/', `](${origin}/p/`), 'text/markdown');
    if (format === 'txt') return text(`${title}\n${byline}\n${meta.url}\n\n${doc.innerText}\n`, 'text/plain');
    if (format === 'html') {
      const copy = doc.cloneNode(true) as HTMLElement;
      for (const a of copy.querySelectorAll('a[href^="/"]')) a.setAttribute('href', absoluteLink(a.getAttribute('href'), origin)!);
      return text(htmlDocument(meta, copy.innerHTML), 'text/html');
    }
    return (format === 'pdf' ? pdfBlob : docxBlob)(meta, toBlocks(doc, origin));
  }

  async function download(format: Format) {
    const doc = body.current?.querySelector<HTMLElement>('.doc');
    if (!doc) return;
    setBusy(true);
    setFailed(false);
    try {
      save(await build(format, doc), fileName(title, format));
    } catch (error) {
      console.error(error);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button size="sm" variant="outline" disabled={busy}>
            <Download aria-hidden="true" />{busy ? 'Hazırlanır…' : 'Yüklə'}
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="start" sideOffset={4} className="z-50 min-w-44 rounded-xl border bg-popover p-1 text-sm shadow-lg">
            {FORMATS.map(([format, label]) => (
              <DropdownMenu.Item key={format} onSelect={() => void download(format)} className="cursor-pointer rounded-lg px-3 py-1.5 outline-none data-highlighted:bg-muted data-highlighted:text-primary">
                {label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
      <ErrorText error={failed ? { message: 'Fayl hazırlanmadı. Yenidən cəhd edin.' } : null} />
    </>
  );
}
