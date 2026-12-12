// CoinGecko onchain data via the shared Long Tail proxy.
// The proxy holds the API key server-side; this app never sees it.
// Endpoints verified live 12 Dec 2026 (see ENDPOINTS.md in the hackathon
// workspace): tokens/{mint}, tokens/{mint}/info, tokens/{mint}/pools.

import type { TokenRiskInput } from './verdict'

export class ProxyNotConfiguredError extends Error {
  constructor() {
    super('Data proxy is not configured yet. Paste the proxy URL below, then scan again.')
    this.name = 'ProxyNotConfiguredError'
  }
}

export class TokenNotFoundError extends Error {
  constructor(mint: string) {
    super(`CoinGecko has no Solana token for ${mint}. Check the address, or the token may be too new to be indexed.`)
    this.name = 'TokenNotFoundError'
  }
}

type Json = Record<string, unknown>

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

async function proxyGet(proxyBase: string, path: string): Promise<Json> {
  const base = proxyBase.replace(/\/+$/, '')
  if (!base) throw new ProxyNotConfiguredError()
  let response: Response
  try {
    response = await fetch(`${base}/cg/${path}`, { headers: { accept: 'application/json' } })
  } catch {
    throw new Error(`Cannot reach the data proxy at ${base}. Check the URL and your connection. No data was loaded.`)
  }
  if (response.status === 404) throw new TokenNotFoundError(path.split('/').slice(-2, -1)[0] ?? '')
  if (!response.ok) {
    throw new Error(`Data proxy returned HTTP ${response.status}. No data was loaded, nothing here is guessed.`)
  }
  return (await response.json()) as Json
}

function attributes(payload: Json): Json {
  const data = payload.data as Json | undefined
  return (data?.attributes as Json | undefined) ?? {}
}

export async function fetchTokenRisk(proxyBase: string, mint: string): Promise<TokenRiskInput> {
  const [tokenPayload, infoPayload, poolsPayload] = await Promise.all([
    proxyGet(proxyBase, `onchain/networks/solana/tokens/${mint}`),
    proxyGet(proxyBase, `onchain/networks/solana/tokens/${mint}/info`),
    proxyGet(proxyBase, `onchain/networks/solana/tokens/${mint}/pools?page=1`),
  ])

  const token = attributes(tokenPayload)
  const info = attributes(infoPayload)
  const holders = (info.holders as Json | undefined) ?? {}
  const distribution = (holders.distribution_percentage as Json | undefined) ?? {}

  const pools = Array.isArray(poolsPayload.data) ? (poolsPayload.data as Json[]) : []
  const poolAttrs = pools
    .map((pool) => ({
      attrs: (pool.attributes as Json | undefined) ?? {},
      dex: str(((pool.relationships as Json | undefined)?.dex as Json | undefined)?.data
        ? (((pool.relationships as Json).dex as Json).data as Json).id
        : null),
    }))
    .sort((a, b) => (num(b.attrs.reserve_in_usd) ?? 0) - (num(a.attrs.reserve_in_usd) ?? 0))
  const deepest = poolAttrs[0]
  const txns = deepest ? ((deepest.attrs.transactions as Json | undefined)?.h24 as Json | undefined) : undefined
  const volume = deepest ? (deepest.attrs.volume_usd as Json | undefined) : undefined

  return {
    name: str(token.name) ?? str(info.name),
    symbol: str(token.symbol) ?? str(info.symbol),
    priceUsd: num(token.price_usd),
    totalReserveUsd: num(token.total_reserve_in_usd),
    mintAuthority: str(info.mint_authority),
    freezeAuthority: str(info.freeze_authority),
    gtScore: num(info.gt_score),
    holderCount: num(holders.count),
    top10HolderPct: num(distribution.top_10),
    developerHoldingPct: num(info.developer_holding_percentage),
    deepestPool: deepest
      ? {
          name: str(deepest.attrs.name),
          dex: deepest.dex,
          reserveUsd: num(deepest.attrs.reserve_in_usd),
          createdAt: str(deepest.attrs.pool_created_at),
          buysH24: num(txns?.buys),
          sellsH24: num(txns?.sells),
          volumeH24Usd: num(volume?.h24),
        }
      : null,
  }
}
