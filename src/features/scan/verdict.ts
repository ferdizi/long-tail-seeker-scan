// Plain-language risk verdict for a Solana token, computed only from real
// CoinGecko onchain data. Pure functions, no React Native imports, so the
// logic is unit-tested with plain Node (test/verdict.test.mjs).
//
// Every signal is shown to the user with its raw number. A signal with no
// data is reported as "unknown", never guessed.

export type SignalLevel = 'good' | 'warn' | 'bad' | 'unknown'

export interface Signal {
  id: string
  label: string
  level: SignalLevel
  detail: string
}

export interface TokenRiskInput {
  name: string | null
  symbol: string | null
  priceUsd: number | null
  totalReserveUsd: number | null
  mintAuthority: string | null // CoinGecko: "yes" | "no" | null
  freezeAuthority: string | null
  gtScore: number | null
  holderCount: number | null
  top10HolderPct: number | null
  developerHoldingPct: number | null
  deepestPool: {
    name: string | null
    dex: string | null
    reserveUsd: number | null
    createdAt: string | null
    buysH24: number | null
    sellsH24: number | null
    volumeH24Usd: number | null
  } | null
}

export interface Verdict {
  headline: string
  level: Exclude<SignalLevel, 'unknown'>
  score: number // 0..100, higher = safer. Only from known signals.
  signals: Signal[]
}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** Extract a Solana mint address from pasted text or a scanned QR payload. */
export function extractMintAddress(raw: string): string | null {
  const text = raw.trim()
  if (BASE58.test(text)) return text
  // solana:<address>?... payment / deep-link payloads
  const solanaUri = text.match(/^solana:([1-9A-HJ-NP-Za-km-z]{32,44})/)
  if (solanaUri) return solanaUri[1]
  // Explorer / aggregator URLs containing the mint
  const inUrl = text.match(/([1-9A-HJ-NP-Za-km-z]{32,44})/)
  return inUrl ? inUrl[1] : null
}

export function formatUsd(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return 'unknown'
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}k`
  if (value >= 1) return `$${value.toFixed(2)}`
  return `$${value.toPrecision(3)}`
}

export function poolAgeLabel(createdAt: string | null, now: Date = new Date()): string {
  if (!createdAt) return 'unknown'
  const created = new Date(createdAt).getTime()
  if (!Number.isFinite(created)) return 'unknown'
  const hours = Math.max(0, (now.getTime() - created) / 3_600_000)
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes old`
  if (hours < 48) return `${hours.toFixed(1)} hours old`
  const days = hours / 24
  if (days < 90) return `${Math.round(days)} days old`
  return `${(days / 30.44).toFixed(1)} months old`
}

function authoritySignal(id: string, label: string, value: string | null, riskText: string): Signal {
  if (value === 'no') return { id, label, level: 'good', detail: 'Renounced. Nobody can do this anymore.' }
  if (value === 'yes') return { id, label, level: 'bad', detail: riskText }
  return { id, label, level: 'unknown', detail: 'CoinGecko has no data for this yet.' }
}

export function buildVerdict(input: TokenRiskInput, now: Date = new Date()): Verdict {
  const signals: Signal[] = []

  // Liquidity: total reserve across pools.
  const reserve = input.totalReserveUsd ?? input.deepestPool?.reserveUsd ?? null
  if (reserve == null) {
    signals.push({ id: 'liquidity', label: 'Liquidity', level: 'unknown', detail: 'No pool reserve data.' })
  } else if (reserve >= 100_000) {
    signals.push({
      id: 'liquidity',
      label: 'Liquidity',
      level: 'good',
      detail: `${formatUsd(reserve)} in pools. Selling a normal size should not crash the price.`,
    })
  } else if (reserve >= 10_000) {
    signals.push({
      id: 'liquidity',
      label: 'Liquidity',
      level: 'warn',
      detail: `Only ${formatUsd(reserve)} in pools. Even a small sell can move the price a lot.`,
    })
  } else {
    signals.push({
      id: 'liquidity',
      label: 'Liquidity',
      level: 'bad',
      detail: `Just ${formatUsd(reserve)} in pools. Getting your money back out may be impossible.`,
    })
  }

  // Pool age.
  const createdAt = input.deepestPool?.createdAt ?? null
  if (!createdAt) {
    signals.push({ id: 'age', label: 'Pool age', level: 'unknown', detail: 'No pool creation time.' })
  } else {
    const hours = Math.max(0, (now.getTime() - new Date(createdAt).getTime()) / 3_600_000)
    const label = poolAgeLabel(createdAt, now)
    if (hours >= 24 * 30) {
      signals.push({ id: 'age', label: 'Pool age', level: 'good', detail: `Deepest pool is ${label}. It survived the launch phase.` })
    } else if (hours >= 24) {
      signals.push({ id: 'age', label: 'Pool age', level: 'warn', detail: `Deepest pool is ${label}. Still very young.` })
    } else {
      signals.push({
        id: 'age',
        label: 'Pool age',
        level: 'bad',
        detail: `Deepest pool is ${label}. Most launchpad tokens are dead within a week.`,
      })
    }
  }

  signals.push(
    authoritySignal('mint', 'Mint authority', input.mintAuthority, 'Still active. The creator can print more tokens and dilute you.'),
  )
  signals.push(
    authoritySignal('freeze', 'Freeze authority', input.freezeAuthority, 'Still active. The creator can freeze your tokens so you cannot sell.'),
  )

  // Holder concentration.
  if (input.top10HolderPct == null) {
    signals.push({
      id: 'holders',
      label: 'Holder concentration',
      level: 'unknown',
      detail: 'Holder distribution not computed yet (common for brand-new tokens).',
    })
  } else if (input.top10HolderPct <= 30) {
    signals.push({
      id: 'holders',
      label: 'Holder concentration',
      level: 'good',
      detail: `Top 10 wallets hold ${input.top10HolderPct.toFixed(1)}%${input.holderCount ? ` of ${input.holderCount.toLocaleString()} holders` : ''}.`,
    })
  } else if (input.top10HolderPct <= 60) {
    signals.push({
      id: 'holders',
      label: 'Holder concentration',
      level: 'warn',
      detail: `Top 10 wallets hold ${input.top10HolderPct.toFixed(1)}%. A few wallets can dump on you.`,
    })
  } else {
    signals.push({
      id: 'holders',
      label: 'Holder concentration',
      level: 'bad',
      detail: `Top 10 wallets hold ${input.top10HolderPct.toFixed(1)}%. This is controlled by a handful of wallets.`,
    })
  }

  // Sell pressure in the deepest pool, last 24h.
  const buys = input.deepestPool?.buysH24 ?? null
  const sells = input.deepestPool?.sellsH24 ?? null
  if (buys == null || sells == null || buys + sells === 0) {
    signals.push({ id: 'pressure', label: 'Sell pressure (24h)', level: 'unknown', detail: 'No trades in the deepest pool in 24h.' })
  } else {
    const sellShare = (sells / (buys + sells)) * 100
    const detail = `${sells.toLocaleString()} sells vs ${buys.toLocaleString()} buys in the deepest pool (${sellShare.toFixed(0)}% sells).`
    if (sellShare <= 55) signals.push({ id: 'pressure', label: 'Sell pressure (24h)', level: 'good', detail })
    else if (sellShare <= 70) signals.push({ id: 'pressure', label: 'Sell pressure (24h)', level: 'warn', detail })
    else signals.push({ id: 'pressure', label: 'Sell pressure (24h)', level: 'bad', detail: `${detail} People are rushing for the exit.` })
  }

  // CoinGecko GT score as a supporting signal.
  if (input.gtScore == null) {
    signals.push({ id: 'gtscore', label: 'CoinGecko GT score', level: 'unknown', detail: 'No GT score yet.' })
  } else if (input.gtScore >= 60) {
    signals.push({ id: 'gtscore', label: 'CoinGecko GT score', level: 'good', detail: `${input.gtScore.toFixed(0)}/100.` })
  } else if (input.gtScore >= 35) {
    signals.push({ id: 'gtscore', label: 'CoinGecko GT score', level: 'warn', detail: `${input.gtScore.toFixed(0)}/100. Middling trust signals.` })
  } else {
    signals.push({ id: 'gtscore', label: 'CoinGecko GT score', level: 'bad', detail: `${input.gtScore.toFixed(0)}/100. Weak trust signals.` })
  }

  const points: Record<SignalLevel, number | null> = { good: 100, warn: 45, bad: 0, unknown: null }
  const known = signals.map((s) => points[s.level]).filter((p): p is number => p != null)
  const score = known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : 0
  const badCount = signals.filter((s) => s.level === 'bad').length

  let level: Verdict['level']
  let headline: string
  if (badCount >= 2 || score < 35) {
    level = 'bad'
    headline = 'High risk. Think twice before buying.'
  } else if (badCount === 1 || score < 70) {
    level = 'warn'
    headline = 'Mixed signals. Buy only what you can lose.'
  } else {
    level = 'good'
    headline = 'Looks established. Still do your own research.'
  }

  return { headline, level, score, signals }
}
