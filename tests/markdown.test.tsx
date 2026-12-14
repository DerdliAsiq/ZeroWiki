import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Router } from 'wouter';
import { Markdown } from '../src/client/components/Markdown.tsx';

const render = (source: string) =>
  renderToStaticMarkup(<Router ssrPath="/"><Markdown>{source}</Markdown></Router>);

test.each([
  '<script>alert(1)</script>',
  '<img src=x onerror=alert(1)>',
  '<a href="javascript:alert(1)">x</a>',
  '<iframe src="https://evil.test"></iframe>',
  '[x](javascript:alert(1))',
  '[x](JaVaScRiPt:alert(1))',
  '[x](&#106;avascript:alert(1))',
  '[x]( data:text/html;base64,PHNjcmlwdD4= )',
  '[x](vbscript:msgbox)',
  '[x](mailto:a@evil.test)',
  '[x](//evil.test/a)',
  '[x](/trpc/auth.logout)',
  '<javascript:alert(1)>',
  '![x](https://evil.test/izle.png)',
  '[x][r]\n\n[r]: javascript:alert(1)',
])('tehlikeli içerik etkisiz: %s', (source) => {
  const html = render(source);
  expect(html).not.toMatch(/<(script|img|iframe)/i);
  expect(html).not.toMatch(/(href|src)="(?!https?:\/\/|#|\/p\/\d)/i);
});

test('http bağlantısı yeni sekmede, wiki bağlantısı aynı sekmede açılır', () => {
  expect(render('[a](https://owasp.org)')).toContain('<a href="https://owasp.org" target="_blank" rel="noopener noreferrer">a</a>');
  expect(render('[b](/p/12)')).toContain('<a href="/p/12">b</a>');
});

test('başlıklar içindekiler için kimlik alır', () => {
  expect(render('## Şəbəkə')).toContain('<h2 id="h-şəbəkə">');
});
