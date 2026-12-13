import { CameraView, useCameraPermissions } from 'expo-camera'
import { useCallback, useRef, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'

import { fetchTokenRisk } from './api'
import { COINGECKO_ATTRIBUTION, PROXY_BASE } from './config'
import { buildVerdict, extractMintAddress, formatUsd, type SignalLevel, type TokenRiskInput, type Verdict } from './verdict'

const EXAMPLE_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' // BONK

const LEVEL_COLOR: Record<SignalLevel, string> = {
  good: '#16a34a',
  warn: '#d97706',
  bad: '#dc2626',
  unknown: '#6b7280',
}
const LEVEL_ICON: Record<SignalLevel, string> = { good: '✓', warn: '!', bad: '✕', unknown: '?' }

export function ScanFeature() {
  const [mintInput, setMintInput] = useState('')
  const [proxyBase, setProxyBase] = useState(PROXY_BASE)
  const [showProxyField, setShowProxyField] = useState(!PROXY_BASE)
  const [scanning, setScanning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ mint: string; input: TokenRiskInput; verdict: Verdict } | null>(null)
  const [permission, requestPermission] = useCameraPermissions()
  const scanLock = useRef(false)

  const runScan = useCallback(
    async (raw: string) => {
      const mint = extractMintAddress(raw)
      if (!mint) {
        setError('That does not contain a Solana token address. Paste the mint address, or scan its QR code.')
        return
      }
      setBusy(true)
      setError(null)
      setResult(null)
      try {
        const input = await fetchTokenRisk(proxyBase, mint)
        setResult({ mint, input, verdict: buildVerdict(input) })
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Something went wrong loading token data.')
        if (!proxyBase) setShowProxyField(true)
      } finally {
        setBusy(false)
      }
    },
    [proxyBase],
  )

  const openScanner = useCallback(async () => {
    if (!permission?.granted) {
      const granted = await requestPermission()
      if (!granted.granted) {
        setError('Camera permission denied. You can still paste a token address.')
        return
      }
    }
    scanLock.current = false
    setScanning(true)
  }, [permission, requestPermission])

  if (scanning) {
    return (
      <View style={styles.scannerWrap}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (scanLock.current) return
            scanLock.current = true
            setScanning(false)
            setMintInput(data)
            void runScan(data)
          }}
        />
        <View style={styles.scannerOverlay}>
          <Text style={styles.scannerText}>Point at a token QR code</Text>
          <Pressable style={styles.secondaryButton} onPress={() => setScanning(false)}>
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    )
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Text style={styles.title}>Scan before you buy</Text>
      <Text style={styles.subtitle}>
        Paste a Solana token address or scan its QR code. You get a plain-language risk verdict from live CoinGecko
        onchain data: liquidity, pool age, mint and freeze authority, holder concentration, sell pressure.
      </Text>

      <TextInput
        style={styles.input}
        value={mintInput}
        onChangeText={setMintInput}
        placeholder="Token mint address"
        placeholderTextColor="#9ca3af"
        autoCapitalize="none"
        autoCorrect={false}
        multiline
      />
      <View style={styles.row}>
        <Pressable style={[styles.primaryButton, busy && styles.disabled]} disabled={busy} onPress={() => void runScan(mintInput)}>
          <Text style={styles.primaryButtonText}>{busy ? 'Checking…' : 'Check token'}</Text>
        </Pressable>
        <Pressable style={styles.secondaryButton} disabled={busy} onPress={() => void openScanner()}>
          <Text style={styles.secondaryButtonText}>Scan QR</Text>
        </Pressable>
      </View>
      <Pressable
        onPress={() => {
          setMintInput(EXAMPLE_MINT)
          void runScan(EXAMPLE_MINT)
        }}
      >
        <Text style={styles.exampleLink}>Try it with BONK</Text>
      </Pressable>

      {busy ? <ActivityIndicator style={styles.spinner} /> : null}
      {error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {result ? (
        <View style={styles.card}>
          <Text style={styles.tokenName}>
            {result.input.name ?? 'Unknown token'}
            {result.input.symbol ? ` (${result.input.symbol})` : ''}
          </Text>
          <Text style={styles.mintText}>{result.mint}</Text>
          <Text style={styles.priceText}>
            Price {formatUsd(result.input.priceUsd)} · Liquidity {formatUsd(result.input.totalReserveUsd)}
            {result.input.deepestPool?.dex ? ` · Deepest pool on ${result.input.deepestPool.dex}` : ''}
          </Text>
          <View style={[styles.verdictBanner, { backgroundColor: LEVEL_COLOR[result.verdict.level] }]}>
            <Text style={styles.verdictHeadline}>{result.verdict.headline}</Text>
            <Text style={styles.verdictScore}>Safety score {result.verdict.score}/100 from the signals below</Text>
          </View>
          {result.verdict.signals.map((signal) => (
            <View key={signal.id} style={styles.signalRow}>
              <View style={[styles.signalBadge, { backgroundColor: LEVEL_COLOR[signal.level] }]}>
                <Text style={styles.signalBadgeText}>{LEVEL_ICON[signal.level]}</Text>
              </View>
              <View style={styles.signalBody}>
                <Text style={styles.signalLabel}>{signal.label}</Text>
                <Text style={styles.signalDetail}>{signal.detail}</Text>
              </View>
            </View>
          ))}
          <Text style={styles.attribution}>{COINGECKO_ATTRIBUTION} · Not financial advice</Text>
        </View>
      ) : null}

      <Pressable onPress={() => setShowProxyField((v) => !v)}>
        <Text style={styles.exampleLink}>{showProxyField ? 'Hide data proxy setting' : 'Data proxy setting'}</Text>
      </Pressable>
      {showProxyField ? (
        <View>
          <Text style={styles.proxyHelp}>
            Market data comes through a small proxy that holds the CoinGecko API key server-side. The key is never in
            this app. If no proxy is baked into this build, paste its URL here.
          </Text>
          <TextInput
            style={styles.input}
            value={proxyBase}
            onChangeText={setProxyBase}
            placeholder="https://your-proxy.example"
            placeholderTextColor="#9ca3af"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      ) : null}

      <Text style={styles.footer}>
        Wallet connect and signing live in the Wallet and Tools tabs (Mobile Wallet Adapter). {COINGECKO_ATTRIBUTION}.
      </Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  content: { padding: 16, paddingTop: 24, gap: 14, paddingBottom: 40 },
  title: { fontSize: 28, fontWeight: '800' },
  subtitle: { fontSize: 15, lineHeight: 21, opacity: 0.75 },
  input: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    minHeight: 48,
  },
  row: { flexDirection: 'row', gap: 10 },
  primaryButton: { flex: 1, backgroundColor: '#111827', borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  primaryButtonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondaryButton: {
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  secondaryButtonText: { fontWeight: '700', fontSize: 16, color: '#111827' },
  disabled: { opacity: 0.5 },
  exampleLink: { color: '#2563eb', fontWeight: '600', fontSize: 15 },
  spinner: { marginTop: 8 },
  errorCard: { backgroundColor: '#fef2f2', borderColor: '#fecaca', borderWidth: 1, borderRadius: 12, padding: 14 },
  errorText: { color: '#991b1b', fontSize: 15, lineHeight: 21 },
  card: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 16, padding: 16, gap: 10 },
  tokenName: { fontSize: 22, fontWeight: '800' },
  mintText: { fontSize: 12, opacity: 0.6 },
  priceText: { fontSize: 15, opacity: 0.85 },
  verdictBanner: { borderRadius: 12, padding: 14, gap: 2 },
  verdictHeadline: { color: '#fff', fontSize: 18, fontWeight: '800' },
  verdictScore: { color: '#fff', opacity: 0.9, fontSize: 13 },
  signalRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  signalBadge: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  signalBadgeText: { color: '#fff', fontWeight: '800' },
  signalBody: { flex: 1 },
  signalLabel: { fontWeight: '700', fontSize: 15 },
  signalDetail: { fontSize: 14, lineHeight: 20, opacity: 0.8 },
  attribution: { fontSize: 12, opacity: 0.55, marginTop: 4 },
  proxyHelp: { fontSize: 13, lineHeight: 19, opacity: 0.7, marginBottom: 8 },
  footer: { fontSize: 13, lineHeight: 19, opacity: 0.6 },
  scannerWrap: { flex: 1, backgroundColor: '#000' },
  scannerOverlay: { position: 'absolute', bottom: 40, left: 0, right: 0, alignItems: 'center', gap: 14 },
  scannerText: { color: '#fff', fontSize: 17, fontWeight: '700' },
})
