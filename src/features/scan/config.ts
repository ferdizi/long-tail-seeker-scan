// Seeker Scan configuration.
//
// The CoinGecko API key NEVER ships in this app. All market data comes from
// the shared Long Tail proxy, which holds the key server-side and forwards
// allowlisted paths: GET <PROXY_BASE>/cg/<coingecko-v3-path>
//
// Set the proxy base at build time with EXPO_PUBLIC_PROXY_BASE (CI reads it
// from the PROXY_BASE repository variable), or paste it in the Scan tab at
// runtime. Empty means "not wired yet" and the UI says so honestly instead
// of showing invented data.
export const PROXY_BASE: string = (
  process.env.EXPO_PUBLIC_PROXY_BASE || 'https://long-tail-coingecko-proxy.vercel.app'
).replace(/\/+$/, '')

export const COINGECKO_ATTRIBUTION = 'Market data by CoinGecko'
