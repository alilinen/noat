import { isRecord, parseCatalog, type Asset } from '../domain/catalog.ts';
import { equalDecimals } from '../domain/calculator.ts';
import { parseAmount } from '../domain/conversion.ts';
import { assetIdentities } from '../domain/asset-identities.ts';
import { indexSetupKey, initialIndexCodes, parseIndexCodes } from '../domain/index-selection.ts';
import { defaultAmount, initialBases, maxBases, parsePreferences, restoreDevice, startingCodes, type Amounts, type Preferences, type Theme, type AppModule, type PreviewRange, type CountdownStyle } from '../domain/preferences.ts';

const storageKey = 'noat-device';
function read(key: string): unknown {
  const text = localStorage.getItem(key);
  if (text === null) return null;
  if (text.length > 512 * 1024) throw new Error('Oversized setup');
  return JSON.parse(text);
}

export class Device {
  home = $state(initialBases[0]);
  codes = $state([...startingCodes]);
  indexCodes = $state([...initialIndexCodes]);
  bases = $state([...initialBases]);
  theme = $state<Theme>('pocket');
  defaultModule = $state<AppModule>('converter');
  homeNotice = $state('');
  countdownStyle = $state<CountdownStyle>('rail');
  chartUseAmount = $state(false);
  decimals = $state(2);
  previewRange = $state<PreviewRange>('24H');
  amounts = $state<Amounts>({});
  baseEdits = $state<Amounts>({});
  calculatorAmount = $state<string | null>(null);
  edited = $state(initialBases[0]);
  raw = $state(defaultAmount);
  storageIssue = $state('');
  private currentCatalog!: () => Asset[];
  private extraAssets = $state<Asset[]>([]);
  private lastValid = { code: initialBases[0], raw: defaultAmount };
  private newerVersion = false;
  private firstSetup = false;
  private byCode = $derived(new Map([...assetIdentities, ...[...this.extraAssets, ...this.currentCatalog()].map(asset => [asset.code, asset] as const)]));

  constructor(catalog: () => Asset[]) { this.currentCatalog = catalog; }
  asset(code: string): Asset { return this.byCode.get(code)!; }
  get preferences(): Preferences { return { v: 2, home: this.home, codes: [...this.codes] }; }
  baseAmount(code: string) { return this.baseEdits[code] ?? this.calculatorAmount ?? this.amounts[code] ?? defaultAmount; }
  adjacent(step: number) { return this.bases[(this.bases.indexOf(this.home) + step + this.bases.length) % this.bases.length]; }

  load() {
    try {
      const indices = read(indexSetupKey);
      if (isRecord(indices) && indices.v === 1) this.indexCodes = parseIndexCodes(indices.codes) ?? [...initialIndexCodes];
    } catch { /* Indices remain usable without device storage. */ }
    try {
      const saved = read(storageKey);
      const legacy = saved === null;
      if (isRecord(saved) && typeof saved.v === 'number' && saved.v > 2) {
        this.newerVersion = true;
        this.storageIssue = 'This setup requires a newer version of Noat. Changes last for this visit.';
        return;
      }
      if (!legacy && (!isRecord(saved) || (saved.v !== 1 && saved.v !== 2))) throw new Error('Unsupported setup');
      const record = isRecord(saved) ? saved : {};
      this.extraAssets = parseCatalog(record.assets) ?? [];
      const catalog = [...this.byCode.values()];
      const preferences = legacy ? read('noat-demo-preferences') : record.preferences ?? { v: record.v, home: record.home, codes: record.codes };
      if (preferences !== null && !parsePreferences(preferences, catalog)) throw new Error('Invalid preferences');
      const settings = legacy ? read('noat-demo-device') : record.device ?? record;
      const conversion = legacy ? read('noat-demo-amount') : record.conversion ?? record;
      const setup = restoreDevice(preferences, settings, conversion, catalog);
      this.firstSetup = legacy && preferences === null && settings === null && conversion === null && read(indexSetupKey) === null;
      Object.assign(this, setup);
      this.lastValid = { code: this.edited, raw: this.raw };
      if (preferences !== null && (legacy || record.v === 1)) this.save();
    } catch (error) {
      this.storageIssue = error instanceof DOMException && error.name === 'SecurityError'
        ? 'Device storage unavailable. Changes last for this visit.' : 'Saved setup could not be read. Using the starting setup.';
    }
  }

  save() {
    this.firstSetup = false;
    if (this.newerVersion) return;
    if (parseAmount(this.raw) !== null) this.lastValid = { code: this.edited, raw: this.raw };
    const selected = new Set([...this.codes, ...this.bases, ...Object.keys(this.amounts), ...Object.keys(this.baseEdits)]);
    const assets = [...selected].filter(code => !assetIdentities.has(code)).map(code => this.asset(code));
    if (assets.length !== this.extraAssets.length || assets.some((asset, i) => asset.code !== this.extraAssets[i]?.code)) this.extraAssets = assets;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ v: 2, preferences: this.preferences, assets,
        device: { defaultsVersion: 1, countdownStyle: this.countdownStyle, decimals: this.decimals, previewRange: this.previewRange, chartUseAmount: this.chartUseAmount, theme: this.theme, defaultModule: this.defaultModule, bases: this.bases, amounts: this.amounts },
        conversion: { ...this.lastValid, baseEdits: this.baseEdits, calculatorAmount: this.calculatorAmount } }));
      this.storageIssue = '';
    } catch { this.storageIssue = 'Device storage unavailable. Changes last for this visit.'; }
  }

  keepInitialSetup() {
    // A late location hint must never change a currency underneath an edit,
    // open preferences, or a swipe. Persist the setup the user started using.
    if (this.firstSetup) this.save();
  }

  applyInitialCurrency(code: string | null) {
    if (!this.firstSetup) return;
    const local = code && this.currentCatalog().find(asset => asset.code === code && asset.type === 'fiat');
    this.bases = [...new Set([...(local ? [local.code] : []), ...initialBases])];
    this.home = this.edited = this.bases[0];
    this.raw = defaultAmount;
    this.save();
  }

  resetDevice() {
    Object.assign(this, restoreDevice(null, null, null, [...this.byCode.values()]));
    this.newerVersion = false;
    this.lastValid = { code: this.edited, raw: this.raw };
    try {
      for (const key of ['noat-demo-preferences', 'noat-demo-device', 'noat-demo-amount']) localStorage.removeItem(key);
    } catch { /* save reports storage denial below. */ }
    this.save();
    this.setIndexCodes(initialIndexCodes);
  }

  setIndexCodes(input: unknown) {
    const codes = parseIndexCodes(input);
    if (!codes) return false;
    try {
      const saved = read(indexSetupKey);
      if (isRecord(saved) && typeof saved.v === 'number' && saved.v > 1) {
        this.storageIssue = 'Saved indices need a newer version of Noat. Changes last for this visit.';
      } else localStorage.setItem(indexSetupKey, JSON.stringify({ ...(isRecord(saved) && saved.v === 1 ? saved : {}), v: 1, codes }));
    } catch { this.storageIssue = 'Device storage unavailable. Changes last for this visit.'; }
    this.indexCodes = codes;
    return true;
  }

  edit(code: string, raw: string) {
    if ((code !== this.home && !this.codes.includes(code)) || raw.length > 1024) return;
    this.edited = code;
    this.raw = raw;
    if (code === this.home && parseAmount(raw) !== null) this.baseEdits[code] = raw;
    this.save();
  }

  applyCalculation(code: string, total: string) {
    const amount = parseAmount(total);
    if (amount === null || Math.abs(amount) > 1_000_000_000_000
        || (code !== this.home && !this.codes.includes(code))) return false;
    if (code === this.home) {
      this.baseEdits = {};
      this.calculatorAmount = total;
    }
    this.edited = code;
    this.raw = total;
    this.save();
    return true;
  }

  needsReset(current: string | number | null) {
    return this.calculatorAmount !== null
      || Object.entries(this.baseEdits).some(([code, raw]) => !equalDecimals(raw, this.amounts[code] ?? defaultAmount))
      || (typeof current === 'number' ? current !== parseAmount(this.amounts[this.home] ?? defaultAmount)
        : !equalDecimals(current ?? '', this.amounts[this.home] ?? defaultAmount));
  }

  reset() {
    this.baseEdits = {};
    this.calculatorAmount = null;
    this.edited = this.home;
    this.raw = this.amounts[this.home] ?? defaultAmount;
    this.save();
  }

  selectBase(code: string, replace?: string) {
    if (code === this.home) return true;
    return this.applyPreferences({ ...this.preferences, home: code }, replace);
  }

  applyPreferences(input: unknown, replace?: string, convertedHome?: number | null) {
    const next = parsePreferences(input, [...this.byCode.values()]);
    if (!next) return false;
    if (!this.bases.includes(next.home)) {
      if (this.bases.length < maxBases) this.bases.push(next.home);
      else if (replace && this.bases.includes(replace)) this.bases[this.bases.indexOf(replace)] = next.home;
      else return false;
    }
    if (next.home !== this.home) {
      this.home = this.edited = next.home;
      this.raw = this.baseAmount(next.home);
    } else if (this.edited !== this.home && !next.codes.includes(this.edited)) {
      const converted = convertedHome == null ? '' : String(convertedHome);
      this.edited = this.home;
      this.raw = parseAmount(converted) === null ? this.baseAmount(this.home) : converted;
    }
    this.codes = next.codes;
    this.save();
    return true;
  }

  addComparison(code: string, index = this.codes.length) {
    if (!this.byCode.has(code) || this.codes.includes(code)) return false;
    this.codes.splice(Math.max(0, Math.min(index, this.codes.length)), 0, code);
    this.save();
    return true;
  }

  removeComparison(code: string, convertedHome?: number | null) {
    const index = this.codes.indexOf(code);
    if (index < 0) return null;
    const oldHome = this.home;
    const previous = this.edited === code && code !== this.home ? this.raw : null;
    this.applyPreferences({ ...this.preferences, codes: this.codes.filter(item => item !== code) }, undefined, convertedHome);
    const after = this.raw;
    return () => {
      if (!this.addComparison(code, index)) return;
      if (previous !== null && this.home === oldHome && this.edited === oldHome && this.raw === after) this.edit(code, previous);
    };
  }

  configure(settings: { countdownStyle?: CountdownStyle; theme: Theme; bases: string[]; amounts: Amounts; codes: string[]; decimals?: number; previewRange?: PreviewRange }) {
    const { bases, codes, theme, amounts } = settings;
    if (settings.countdownStyle !== undefined && !['rail', 'dots'].includes(settings.countdownStyle)) return false;
    const catalog = [...this.byCode.values()];
    if (settings.decimals !== undefined && ![2, 3, 4].includes(settings.decimals) || settings.previewRange !== undefined && !['24H', '7D', '1M', '5Y'].includes(settings.previewRange)) return false;
    if (!bases.length || bases.length > maxBases || new Set(bases).size !== bases.length || !bases.every(code => this.byCode.has(code))
        || !parsePreferences({ v: 2, home: this.home, codes }, catalog) || !['pocket', 'signal'].includes(theme)
        || !Object.entries(amounts).every(([code, raw]) => this.byCode.has(code) && typeof raw === 'string' && raw.length <= 32 && parseAmount(raw) !== null)) return false;
    const previousDefault = this.amounts[this.home] ?? defaultAmount;
    this.decimals = settings.decimals ?? this.decimals;
    this.previewRange = settings.previewRange ?? this.previewRange;
    this.countdownStyle = settings.countdownStyle ?? this.countdownStyle;
    this.theme = theme;
    this.bases = [...bases];
    this.codes = [...codes];
    this.amounts = { ...amounts };
    if (!this.bases.includes(this.home)) this.selectBase(this.bases[0]);
    else {
      if (this.edited === this.home && previousDefault !== (amounts[this.home] ?? defaultAmount)) this.raw = this.baseAmount(this.home);
      this.save();
    }
    return true;
  }
}
