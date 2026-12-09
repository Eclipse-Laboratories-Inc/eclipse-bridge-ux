// Dynamic's network ids for Eclipse, as the environment's settings report them
// (`networkId` with `genesisHash` EAQLJCV2… for mainnet, CX4huckiV9… for testnet).
export enum DynamicEclipseNetworkIds {
  Mainnet = 201,
  Testnet = 202,
}

export function isDynamicEclipseNetworkId(
  value: number,
): value is DynamicEclipseNetworkIds {
  return value in DynamicEclipseNetworkIds;
}
