// Unit tests for the pure verdict logic. Run: node --test test/
// Node 24 strips TypeScript types natively, so this imports verdict.ts as-is.
import assert from 'node:assert/strict'
import test from 'node:test'

import { buildVerdict, extractMintAddress, formatUsd, poolAgeLabel } from '../src/features/scan/verdict.ts'

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const NOW = new Date('2026-12-12T15:00:00Z')

test('extractMintAddress handles raw, solana URI and explorer URL', () => {
  assert.equal(extractMintAddress(BONK), BONK)
  assert.equal(extractMintAddress(`solana:${BONK}?amount=1`), BONK)
  assert.equal(extractMintAddress(`https://solscan.io/token/${BONK}`), BONK)
  assert.equal(extractMintAddress('not an address'), null)
})

test('established token scores good/warn, never bad headline', () => {
  const verdict = buildVerdict(
    {
      name: 'Bonk',
      symbol: 'Bonk',
      priceUsd: 0.0000019,
      totalReserveUsd: 5_000_000,
      mintAuthority: 'no',
      freezeAuthority: 'no',
      gtScore: 54.5,
      holderCount: 1_015_312,
      top10HolderPct: 40.4,
      developerHoldingPct: 0,
      deepestPool: {
        name: 'Bonk / SOL',
        dex: 'orca',
        reserveUsd: 182_479,
        createdAt: '2026-05-01T00:00:04Z',
        buysH24: 2781,
        sellsH24: 3691,
        volumeH24Usd: 80_755,
      },
    },
    NOW,
  )
  assert.notEqual(verdict.level, 'bad')
  assert.ok(verdict.score >= 60, `score ${verdict.score}`)
  assert.equal(verdict.signals.find((s) => s.id === 'mint').level, 'good')
})

test('fresh launchpad token with active authorities is high risk', () => {
  const verdict = buildVerdict(
    {
      name: 'GUI',
      symbol: 'GUI',
      priceUsd: 0.00001,
      totalReserveUsd: 800,
      mintAuthority: 'yes',
      freezeAuthority: 'yes',
      gtScore: 21.8,
      holderCount: null,
      top10HolderPct: null,
      developerHoldingPct: 12,
      deepestPool: {
        name: 'GUI / SOL',
        dex: 'pump-fun',
        reserveUsd: 800,
        createdAt: '2026-12-12T14:30:00Z',
        buysH24: 40,
        sellsH24: 160,
        volumeH24Usd: 900,
      },
    },
    NOW,
  )
  assert.equal(verdict.level, 'bad')
  assert.equal(verdict.signals.find((s) => s.id === 'holders').level, 'unknown')
})

test('missing data is unknown, never invented', () => {
  const verdict = buildVerdict(
    {
      name: null,
      symbol: null,
      priceUsd: null,
      totalReserveUsd: null,
      mintAuthority: null,
      freezeAuthority: null,
      gtScore: null,
      holderCount: null,
      top10HolderPct: null,
      developerHoldingPct: null,
      deepestPool: null,
    },
    NOW,
  )
  assert.ok(verdict.signals.every((s) => s.level === 'unknown'))
  assert.equal(formatUsd(null), 'unknown')
  assert.equal(poolAgeLabel(null, NOW), 'unknown')
})

test('formatUsd scales', () => {
  assert.equal(formatUsd(182_479), '$182.5k')
  assert.equal(formatUsd(5_000_000), '$5.00M')
})
