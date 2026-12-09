import { useWalletFilter } from "@/app/hooks/useWalletContext";
import { convertRelayChainToDynamicNetwork } from "@/lib/relay";
import { isDynamicEclipseNetworkId } from "@/lib/isDynamicEclipseNetworkId";
import { patchSolanaDisconnect } from "@/lib/patchSolanaDisconnect";
import {
  ECLIPSE_NETWORK_HINT,
  remindEclipseNetworkOnConnect,
  setAuthFlowOpen,
} from "@/app/components/EclipseNetworkHint";
import { BitcoinWalletConnectors } from "@dynamic-labs/bitcoin";
import { SolanaWalletConnectors } from "@dynamic-labs/solana";
import { ETHERSCAN_TESTNET_URL } from "../components/constants";
import { EthereumWalletConnectors } from "@dynamic-labs/ethereum";
import {
  DynamicContextProvider,
  mergeNetworks,
} from "@dynamic-labs/sdk-react-core";
import { RelayChain } from "@relayprotocol/relay-sdk";
import { Locale } from "@dynamic-labs/locale";
import { usePathname } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";

const evmNetworks = [
  {
    blockExplorerUrls: [ETHERSCAN_TESTNET_URL],
    chainId: 11155111,
    chainName: "Ethereum Sepolia",
    iconUrls: ["https://app.dynamic.xyz/assets/networks/eth.svg"],
    name: "Ethereum",
    nativeCurrency: {
      decimals: 18,
      name: "Ether",
      symbol: "ETH",
    },
    networkId: 11155111,
    rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
    vanityName: "Sepolia",
    isTestnet: false,
    key: "ethereum",
  },
];

// TODO: maybe we can read it from a file
const cssOverrides = `
  @media (min-width: 640px) { 
    .modal {
      margin-left: var(--sidebar-width);
    }
  }

  div { font-family: 'IBM Plex Sans', sans-serif; }
  img[data-testid='iconic-solana'] {
    content: url('/eclipse.png');
  }
  
  .wallet-progress-stepper, .accordion-item {
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 27px;
    background: rgb(5, 5, 5);
  }
  
  .wallet-progress-stepper {border-radius: 20px;} 
  .wallet-progress-stepper div:first-of-type { background: transparent; }
  .wallet-list-item__tile, .list-tile {
    background: rgba(255, 255, 255, 0.03);
  }

  .wallet-list-item__tile:hover, .list-tile:hover {
    background-color: rgba(255, 255, 255, 0.05)!important;
  }

  .accordion-item, .default-footer__footer {background: rgb(5, 5, 5);}
  .button {background: rgba(161, 254, 160, 1); }
  .button span {color: black; font-size: 15px;}
  .button--padding-large {
    padding: 14px 20px;
  }
  .stepper {
    background: rgba(255, 255, 255, 0.03);
    padding: 8px;
    border-radius: 10px;
    padding-inline: 16px;
  }
  .badge__container {
    background: rgba(255, 255, 255, 0.03);
    color: rgba(71, 121, 255, 1);
  }
  .badge__dot {background-color: rgba(71, 121, 255, 1);}

  .tos-and-pp__link {color: rgba(161, 254, 160, 1)!important;}
  .tos-and-pp__text {color: white; font-size: 12px; font-weight: 500;}
  .dynamic-shadow-dom-content div {
    transition: none;
  }

  .bridge-welcome-layout__body {
    gap: 20px;
    padding: 0 20px 20px;
  }
  .bridge-welcome-layout__message-container { gap: 6px; }
  .portal__backdrop { display: none!important; }
  .modal-header--align-content-bottom {
    border-bottom: none!important;
    margin-bottom: 0!important;
  }
  .modal-header { 
    border-bottom: 1px rgba(255, 255, 255, 0.1) solid; 
    margin-bottom: 16px;
    padding: 20px;
  }
  .step__icon--done {
      background-color: #4779ff!important;
  }
`;

patchSolanaDisconnect();

export const eclipseWallets = [
  "backpacksol",
  "nightlysol",
  "okxsolana",
  "bybitwalletsol",
  "bitgetwalletsol",
  "fordefisol",
  "gatewalletsol"
];

export const DynamicProvider = (props: {
  children: ReactNode;
  chains: RelayChain[];
}) => {
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const { walletFilter, setWalletFilter } = useWalletFilter();
  const eclipseWalletOnly = usePathname() === "/reclaim";

  useEffect(() => {
    const dynBridge = eclipseWalletOnly
      ? {
          summary_view: {
            connection_succeed: "Your Eclipse wallet is connected.",
            title: "Eclipse wallet connected",
          },
          welcome_view: {
            button: "Continue",
            description: `Connect your Eclipse wallet to reclaim rent. ${ECLIPSE_NETWORK_HINT}`,
            title: "Connect your Eclipse wallet",
          },
        }
      : {
          // Name the chains here instead of using Dynamic's
          // {{firstBlockchainName}}/{{secondBlockchainName}}: on mobile
          // `bridgeChains` is empty, so those come out blank.
          summary_view: {
            connection_succeed:
              "Congratulations on connecting both your Ethereum and Eclipse wallets",
            title: "Welcome to {{appName}}",
          },
          welcome_view: {
            button: "Get started",
            description: `You’ll need to connect both your Ethereum and Eclipse wallets to get started. ${ECLIPSE_NETWORK_HINT}`,
            title: "Connect to {{appName}}",
          },
        };
    let attempts = 0;
    const apply = () => {
      try {
        Locale.getInstance().addResourceBundle(
          "en",
          "translation",
          { dyn_bridge: dynBridge },
          true,
          true,
        );
        return true;
      } catch {
        return false;
      }
    };
    if (apply()) return;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (apply() || attempts > 20) window.clearInterval(timer);
    }, 50);
    return () => window.clearInterval(timer);
  }, [eclipseWalletOnly]);

  useEffect(() => {
    const checkWindowSize = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    checkWindowSize();
    window.addEventListener("resize", checkWindowSize);

    return () => window.removeEventListener("resize", checkWindowSize);
  }, []);

  return (
    <DynamicContextProvider
      settings={{
        // Dynamic logs WARN-level noise while its wallet book loads ("Wallet book
        // is required", "exodusevm not found in wallet book"); keep real errors.
        logLevel: "ERROR",
        // `walletFilter` is set when the swap widget asks to link a wallet for a
        // given chain (see useOnLinkNewWallet), so the list shows only wallets
        // that can be used there. It is cleared when the modal closes.
        walletsFilter: (wallets) =>
          wallets.filter((w) => {
            const isEclipseWallet = eclipseWallets.includes(w.key);
            const isEvmWallet =
              w.walletConnector.supportedChains.includes("EVM");
            if (eclipseWalletOnly || walletFilter === "ECLIPSE") {
              return isEclipseWallet;
            }
            if (walletFilter === "EVM") {
              return isEvmWallet;
            }
            return isEvmWallet || isEclipseWallet;
          }),
        events: {
          onWalletRemoved: (args) => {
            if (args.wallet.chain === "EVM") {
              const client: any =
                //@ts-ignore
                args.wallet.connector.getWalletClient();
              client.request({
                method: "wallet_revokePermissions",
                params: [{ eth_accounts: {} }],
              });
            }
          },
          onAuthFlowOpen: () => {
            setAuthFlowOpen(true);
            const depositBox = document.getElementsByClassName(
              "deposit-container",
            )[0] as HTMLElement;
            depositBox.style.transform = "scale(0.9)";

            const mainContent = document.getElementById(
              "main-content",
            ) as HTMLElement;
            mainContent.style.filter = "blur(3px)";
          },
          onAuthFlowClose: () => {
            setAuthFlowOpen(false);
            const depositBox = document.getElementsByClassName(
              "deposit-container",
            )[0] as HTMLElement;
            depositBox.style.transform = "";

            const mainContent = document.getElementById(
              "main-content",
            ) as HTMLElement;
            mainContent.style.filter = "";
            setWalletFilter(undefined);
          },
        },
        handlers: {
          handleConnectedWallet: remindEclipseNetworkOnConnect,
        },
        environmentId: process.env.NEXT_PUBLIC_ENVIRONMENT_ID || "",
        newToWeb3WalletChainMap: eclipseWalletOnly
          ? { primary_chain: "solana", wallets: { solana: "backpacksol" } }
          : undefined,
        walletConnectors: [
          EthereumWalletConnectors,
          SolanaWalletConnectors,
          BitcoinWalletConnectors,
        ],
        mobileExperience: "redirect",
        initialAuthenticationMode: "connect-only",
        displaySiweStatement: true,
        privacyPolicyUrl: "https://www.eclipse.xyz/privacy-policy",
        termsOfServiceUrl: "https://www.eclipse.xyz/terms",
        overrides: {
          solNetworks: (networks) => {
            return networks.filter((n) =>
              isDynamicEclipseNetworkId(parseInt(n.networkId.toString())),
            );
          },
          evmNetworks: (networks) => {
            const relayNetworks = props.chains
              //@ts-ignore: todo remove when api type is updated
              .filter((chain) => chain.vmType === "evm")
              .map((chain) => {
                return convertRelayChainToDynamicNetwork(chain);
              });
            return mergeNetworks(
              evmNetworks,
              mergeNetworks(networks, relayNetworks),
            );
          },
          chainDisplayValues: {
            solana: {
              displayName: "Eclipse",
            },
          },
        },
        cssOverrides,
        // Reclaim only needs the Eclipse wallet, so the connect flow does not
        // ask for Ethereum as well.
        bridgeChains: eclipseWalletOnly
          ? [{ chain: "SOL" }]
          : [
              ...((isMobile ? [] : [{ chain: "EVM" }, { chain: "SOL" }]) as [
                { chain: "EVM" },
                { chain: "SOL" },
              ]),
            ],
      }}
    >
      {props.children}
    </DynamicContextProvider>
  );
};
