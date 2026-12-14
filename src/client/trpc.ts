import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { createTRPCClient, httpLink, TRPCClientError } from '@trpc/client';
import type { inferRouterOutputs } from '@trpc/server';
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query';
import type { AppRouter } from '../server/router.ts';

// Oturum düştüyse (süre doldu, hesap kapatıldı) giriş ekranına dön.
const onError = (error: unknown) => {
  if (error instanceof TRPCClientError && error.data?.code === 'UNAUTHORIZED') {
    void queryClient.invalidateQueries(trpc.auth.me.queryFilter());
  }
};

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  // Küçük uygulama: her değişiklikten sonra açık sorgular yenilenir.
  // Kaydetme hatasında yönlendirme yok: oturum bitmişse bile yazılan metin ekranda kalır.
  mutationCache: new MutationCache({ onSuccess: () => queryClient.invalidateQueries() }),
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
});

export const trpc = createTRPCOptionsProxy<AppRouter>({
  client: createTRPCClient<AppRouter>({ links: [httpLink({ url: '/trpc' })] }),
  queryClient,
});

export type Output = inferRouterOutputs<AppRouter>;
export type User = NonNullable<Output['auth']['me']>;
