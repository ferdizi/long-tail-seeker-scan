# Seeker Scan — scan before you buy

A native Android app for Solana Mobile / Seeker, built for the Superteam x
CoinGecko **Long Tail** hackathon (Seeker Mobile Apps track).

Paste a Solana token mint address, or point the camera at its QR code, and
Seeker Scan gives you a plain-language risk verdict from live CoinGecko
onchain data before you buy:

- **Liquidity** — total pool reserve, and what it means for getting out.
- **Pool age** — how long the deepest pool has survived.
- **Mint authority** — can the creator still print more tokens?
- **Freeze authority** — can the creator freeze your tokens?
- **Holder concentration** — what share the top 10 wallets control.
- **Sell pressure (24h)** — sells vs buys in the deepest pool.
- **CoinGecko GT score** — supporting trust signal.

Every signal shows its raw number. Missing data is reported as "unknown",
never guessed. The app also connects to a mobile wallet and signs through
Mobile Wallet Adapter (Wallet and Tools tabs), including `.skr` domain and
Seeker Genesis Token detection from the official template.

## Install the APK

Download the latest release APK and install it (allow "install unknown
apps" when Android asks):

**[Download Seeker Scan APK v1.0.2](https://github.com/ferdizi/long-tail-seeker-scan/releases/download/v1.0.2/seeker-scan-v1.0.2.apk)**
([all releases](https://github.com/ferdizi/long-tail-seeker-scan/releases))

The release APK bundles its JavaScript and is signed with the Expo template
debug keystore, so it installs as-is on Seeker or any Android device. To try
the wallet flow without a real wallet, install Solana Mobile's
[Fake Wallet](https://github.com/solana-mobile/fake-wallet), then open
Seeker Scan → Wallet → Connect Wallet → approve in Fake Wallet → Tools →
Sign Message.

## How CoinGecko API is used

CoinGecko onchain data is the core of the product. For each scan the app
calls, through the shared Long Tail proxy (see below):

| Endpoint | Used for |
|---|---|
| `onchain/networks/solana/tokens/{mint}` | name, symbol, price, total pool reserve |
| `onchain/networks/solana/tokens/{mint}/info` | mint/freeze authority, GT score, holder count + top-10 distribution, developer holding |
| `onchain/networks/solana/tokens/{mint}/pools` | deepest pool: reserve, creation time, 24h buys/sells and volume |

The verdict logic is pure and unit-tested (`src/features/scan/verdict.ts`,
`test/verdict.test.mjs`). Market data is attributed in the UI
("Market data by CoinGecko").

**The API key never ships in the app or APK.** All calls go to a small proxy
that holds the CoinGecko key server-side and forwards allowlisted paths:
`GET <PROXY_BASE>/cg/<coingecko-v3-path>`. The proxy base URL is baked in at
build time from `EXPO_PUBLIC_PROXY_BASE` (CI reads the `PROXY_BASE`
repository variable), and can also be pasted in the Scan tab at runtime. If
no proxy is configured or reachable, the app shows an honest error state —
it never fabricates data.

## How Solana Mobile is used

- Scaffolded from the official Solana Mobile template
  (`npx solana-mobile@latest create --template expo-kit-wallet`): Expo 58,
  React Native, Solana Kit, Uniwind.
- **Mobile Wallet Adapter** via `@wallet-ui/react-native-kit`: connect,
  disconnect, sign message, sign transaction, Sign-In With Solana, and
  sign-and-send a memo transaction.
- Seeker extras from the template: primary `.skr` domain and Seeker Genesis
  Token badge.
- Camera QR scanning (`expo-camera`) for token addresses — the
  phone-only part of the flow.
- Native Android app, not a wrapped web app. The APK is built by GitHub
  Actions (`expo prebuild` + `assembleRelease`) and attached to GitHub
  Releases.

## Run it yourself

Prerequisites: Node 24, and for a local Android build JDK 17 + Android SDK.

```bash
npm install
cp .env.example .env   # set EXPO_PUBLIC_PROXY_BASE to your proxy URL
npm test               # verdict logic unit tests
npx tsc --noEmit       # typecheck
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
# APK: android/app/build/outputs/apk/release/app-release.apk
```

You need a CoinGecko proxy for live data: any server that forwards
`GET /cg/<path>` to `https://pro-api.coingecko.com/api/v3/<path>` with your
own key in the `x-cg-pro-api-key` header works. Never commit a real key;
`.env` is gitignored and `.env.example` contains no secrets.

For development with a dev client: `npm run dev`, then open the app on a
device/emulator with a Mobile Wallet Adapter wallet (or Fake Wallet)
installed.

## Project layout

- `src/features/scan/` — the scan-before-you-buy feature: `config.ts`
  (proxy base), `api.ts` (CoinGecko via proxy), `verdict.ts` (pure risk
  logic), `scan-feature.tsx` (UI + QR scanner).
- `src/app/scan/` — Scan tab (first tab).
- `src/features/wallet/`, `src/features/tools/` — Mobile Wallet Adapter
  connect/sign flows from the official template.
- `.github/workflows/build-apk.yml` — CI: install, unit tests, typecheck,
  prebuild, `assembleRelease`, upload APK artifact.

## Screenshots

UI preview renders (real BONK data through the same verdict logic; device
screenshots are in the demo video):

![Scan tab](docs/screenshots/scan-tab.png)
![Verdict card](docs/screenshots/verdict-card.png)

## Notes

- Built during the Long Tail hackathon (December 2026) from the official
  Solana Mobile `expo-kit-wallet` template; the scan feature, verdict
  logic, branding, and CI are new work for this entry.
- Not financial advice. A good verdict is not a guarantee; do your own
  research.
