'use client'

import { WagmiProvider } from 'wagmi';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DemoThemeProvider } from './lib/demoTheme';
import { config } from './wagmi-config';

const queryClient = new QueryClient();

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={config} reconnectOnMount>
      <QueryClientProvider client={queryClient}>
        <DemoThemeProvider>{children}</DemoThemeProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
