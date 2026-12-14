import { diffLines } from 'diff';

/** Satır farkı. Renk tek başına yeterli olmasın diye +/− işareti ve ekran okuyucu metni de var. */
export function Diff({ before, after }: { before: string; after: string }) {
  if (before === after) return <p className="text-sm text-muted-foreground">Mətn dəyişməyib.</p>;
  // Sonda satır sonu: yoksa son satır boş yere "değişti" görünür.
  const parts = diffLines(`${before}\n`, `${after}\n`);
  return (
    <div className="overflow-x-auto rounded-md border bg-card py-2 font-mono text-sm break-words whitespace-pre-wrap">
      {parts.flatMap((part, i) =>
        part.value.replace(/\n$/, '').split('\n').map((line, j) => (
          <div key={`${i}-${j}`} className={`flex gap-2 px-3 ${part.added ? 'bg-success/15' : part.removed ? 'bg-destructive/15' : ''}`}>
            <span aria-hidden="true" className="w-3 shrink-0 select-none">{part.added ? '+' : part.removed ? '−' : ''}</span>
            {(part.added || part.removed) && <span className="sr-only">{part.added ? 'Əlavə edilib:' : 'Silinib:'}</span>}
            <span className="min-w-0">{line || ' '}</span>
          </div>
        )),
      )}
    </div>
  );
}
