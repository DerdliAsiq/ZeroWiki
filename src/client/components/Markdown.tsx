import ReactMarkdown from 'react-markdown';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { Link } from 'wouter';

// İzin verilenler: http/https, wiki içi /p/<no> ve sayfa içi #çapa. Ham HTML hiç işlenmez.
const SAFE_URL = /^(https?:\/\/|\/p\/\d+(#\S*)?$|#)/i;
const safeUrl = (url: string) => (SAFE_URL.test(url) ? url : '');

export function Markdown({ children }: { children: string }) {
  return (
    <div className="doc">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeSlug, { prefix: 'h-' }]]}
        urlTransform={safeUrl}
        components={{
          // İlk sürümde resim yok: yalnız açıklaması gösterilir.
          img: ({ alt }) => <span>{alt}</span>,
          a({ href, children, node: _, ...props }) {
            if (!href) return <span>{children}</span>;
            if (href.startsWith('/p/')) return <Link href={href} {...props}>{children}</Link>;
            if (href.startsWith('#')) return <a href={href} {...props}>{children}</a>;
            return <a href={href} {...props} target="_blank" rel="noopener noreferrer">{children}</a>;
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
