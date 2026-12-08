"use client";
import "./globals.css";
import "@relayprotocol/relay-kit-ui/styles.css";
import { Providers } from "@/app/providers/providers";
import { usePathname } from "next/navigation";
import { IBM_Plex_Sans } from "next/font/google";
import { Suspense } from "react";
import { WagmiProvider } from "@/app/providers/wagmiProvider";
import { DynamicProvider } from "@/app/providers/DynamicProvider";
import { WalletFilterProvider } from "@/app/providers/WalletFilterProvider";
import { ErrorBoundary } from "@/app/components/ErrorBoundary";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export default function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const passGlobalLayout = pathname === "/gas-station";
  if (passGlobalLayout) {
    // The Gas Station layout brings its own Dynamic setup and providers.
    return (
      <html lang="en">
        <head>
          <meta
            name="viewport"
            content="width=device-width, initial-scale=1.0"
          />
        </head>
        <body className={ibmPlexSans.className}>
          <ErrorBoundary>{children}</ErrorBoundary>
        </body>
      </html>
    );
  }

  return (
    <html lang="en" className="dark">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </head>
      <body className={ibmPlexSans.className}>
        <Suspense>
          <WalletFilterProvider>
            <WagmiProvider>
              {({ chains }) => {
                return (
                  <DynamicProvider chains={chains}>
                    <ErrorBoundary>
                      <Providers chains={chains}>{children}</Providers>
                    </ErrorBoundary>
                  </DynamicProvider>
                );
              }}
            </WagmiProvider>
          </WalletFilterProvider>
        </Suspense>
      </body>
    </html>
  );
}
