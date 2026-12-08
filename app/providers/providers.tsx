"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { SidebarProvider } from "@/app/contexts/SidebarContext";
import { RelayKitProvider } from "@/app/providers/RelayKitProvider";
import { RelayChain } from "@relayprotocol/relay-sdk";

// The wallet filter comes from the WalletFilterProvider in client-layout, which
// also wraps DynamicProvider. A second provider here would give the swap widget
// its own copy that Dynamic never reads.
export function Providers(props: {
  chains: RelayChain[];
  children: ReactNode;
}) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <RelayKitProvider chains={props.chains}>
      <QueryClientProvider client={queryClient}>
        <SidebarProvider>{props.children}</SidebarProvider>
      </QueryClientProvider>
    </RelayKitProvider>
  );
}
