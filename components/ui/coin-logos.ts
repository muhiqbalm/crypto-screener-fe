/**
 * Coins with a real logo in public/coins (SVG from @web3icons/core 4.1.1, MIT).
 * A coin that is not listed keeps its coloured initials.
 */
export const COIN_LOGOS: ReadonlySet<string> = new Set([
  'AAVE',
  'ADA',
  'APT',
  'ARB',
  'ATOM',
  'AVAX',
  'BCH',
  'BNB',
  'BTC',
  'CRV',
  'DOGE',
  'DOT',
  'ETC',
  'ETH',
  'FET',
  'FIL',
  'GALA',
  'HBAR',
  'HYPE',
  'ICP',
  'INJ',
  'JUP',
  'LDO',
  'LINK',
  'LTC',
  'NEAR',
  'OP',
  'PENDLE',
  'PEPE',
  'POL',
  'SEI',
  'SHIB',
  'SOL',
  'STX',
  'SUI',
  'TAO',
  'TIA',
  'TON',
  'TRX',
  'UNI',
  'USDC',
  'USDT',
  'XLM',
  'XRP',
  'ZEC',
])

/** "1000PEPE" → "/coins/PEPE.svg"; null when there is no logo. */
export function coinLogo(coin: string): string | null {
  const c = coin.toUpperCase().replace(/^\d+/, '')
  return COIN_LOGOS.has(c) ? `/coins/${c}.svg` : null
}
