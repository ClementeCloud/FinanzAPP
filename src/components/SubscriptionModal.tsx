import { CalendarPlus, Clock, History, Image as ImageIcon, Plus, Trash2, Users, Wallet } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { resolveCardTemplate } from '../data/bankTemplates';
import { mapCatalogCategoryToSubCategory } from '../lib/catalogSync';
import type {
  CatalogCategory,
  CatalogPlan,
  CatalogPlatform,
  CreditCard,
  CurrencyCode,
  SplitMember,
  StreamingCatalog,
  Subscription,
  SubscriptionCategory,
  SubscriptionCycle,
} from '../types/finance';
import { formatMXN, sanitizeDecimalInput, sanitizeIntegerInput, toISODate } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { BrandLogo } from './BrandLogo';

interface SubscriptionModalProps {
  open: boolean;
  onClose: () => void;
  cards: CreditCard[];
  catalog: StreamingCatalog | null;
  usdToMxnRate: number;
  editingSubscription: Subscription | null;
  onSave: (data: Omit<Subscription, 'id'>, existingId?: string) => void;
  onDelete?: (id: string) => void;
  onExportSubscription?: (sub: Subscription) => void;
  onExportTrialReminder?: (sub: Subscription) => void;
}

const CUSTOM_COLORS = [
  '#E50914',
  '#1DB954',
  '#0A84FF',
  '#820AD1',
  '#FF5A00',
  '#10A37F',
  '#FFD60A',
  '#FF375F',
];

const CUSTOM_BADGE_PRESETS = ['★', 'TV', '♫', 'AI', 'GYM', 'NET', 'APP', 'VIP'];

const CATALOG_TABS: ('Todos' | CatalogCategory)[] = [
  'Todos',
  'Video',
  'Música',
  'Nube/IA',
  'Gaming',
  'Otros',
];

export function SubscriptionModal({
  open,
  onClose,
  cards,
  catalog,
  usdToMxnRate,
  editingSubscription,
  onSave,
  onDelete,
  onExportSubscription,
  onExportTrialReminder,
}: SubscriptionModalProps) {
  const [step, setStep] = useState<'catalog' | 'config'>('catalog');
  const [catFilter, setCatFilter] = useState<'Todos' | CatalogCategory>('Todos');

  const [selectedPlatform, setSelectedPlatform] = useState<CatalogPlatform | null>(null);
  const [platformId, setPlatformId] = useState<string>('');
  const [planId, setPlanId] = useState<string>('');
  const [planName, setPlanName] = useState<string>('');
  const [serviceId, setServiceId] = useState('custom');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<SubscriptionCategory>('video');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('MXN');
  const [cycle, setCycle] = useState<SubscriptionCycle>('monthly');
  const [billingDay, setBillingDay] = useState('15');
  const [paymentMethodId, setPaymentMethodId] = useState<string>('debit');
  const [color, setColor] = useState('#0A84FF');
  const [logoSlug, setLogoSlug] = useState('');
  const [customLogoUrl, setCustomLogoUrl] = useState('');
  const [badgeText, setBadgeText] = useState('★');

  // Shared split state
  const [isShared, setIsShared] = useState(false);
  const [splitCount, setSplitCount] = useState(2);
  const [splitNamesText, setSplitNamesText] = useState('');

  // Free trial state
  const [isTrial, setIsTrial] = useState(false);
  const [trialEndDate, setTrialEndDate] = useState('');

  const [markedForCancel, setMarkedForCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingSubscription) {
      setStep('config');
      const pid = editingSubscription.platformId || editingSubscription.serviceId;
      const matchedPlatform = catalog?.platforms.find((p) => p.id === pid) ?? null;
      setSelectedPlatform(matchedPlatform);
      setPlatformId(editingSubscription.platformId ?? '');
      setPlanId(editingSubscription.planId ?? '');
      setPlanName(editingSubscription.planName ?? '');
      setServiceId(editingSubscription.serviceId);
      setName(editingSubscription.name);
      setCategory(editingSubscription.category);
      setAmountStr(String(editingSubscription.amount));
      setCurrency(editingSubscription.currency ?? 'MXN');
      setCycle(editingSubscription.cycle);
      setBillingDay(String(editingSubscription.billingDay));
      setPaymentMethodId(editingSubscription.paymentMethodId);
      setColor(editingSubscription.color);
      setLogoSlug(editingSubscription.logoSlug ?? matchedPlatform?.logoSlug ?? '');
      setCustomLogoUrl(editingSubscription.customLogoUrl ?? '');
      setBadgeText(editingSubscription.badgeText);
      setIsShared(Boolean(editingSubscription.isShared));
      setSplitCount(editingSubscription.splitCount ?? 2);
      setSplitNamesText(
        (editingSubscription.splitMembers ?? []).map((m) => m.name).join(', ')
      );
      setIsTrial(Boolean(editingSubscription.isTrial));
      setTrialEndDate(
        editingSubscription.trialEndDate ??
          toISODate(new Date(Date.now() + 7 * 86400000))
      );
      setMarkedForCancel(Boolean(editingSubscription.markedForCancel));
    } else {
      setStep('catalog');
      setCatFilter('Todos');
      setSelectedPlatform(null);
      setPlatformId('');
      setPlanId('');
      setPlanName('');
      setServiceId('custom');
      setName('');
      setCategory('video');
      setAmountStr('');
      setCurrency('MXN');
      setCycle('monthly');
      setBillingDay(String(Math.min(28, new Date().getDate())));
      setPaymentMethodId(cards[0]?.id ?? 'debit');
      setColor('#0A84FF');
      setLogoSlug('');
      setCustomLogoUrl('');
      setBadgeText('★');
      setIsShared(false);
      setSplitCount(2);
      setSplitNamesText('');
      setIsTrial(false);
      setTrialEndDate(toISODate(new Date(Date.now() + 7 * 86400000)));
      setMarkedForCancel(false);
    }
  }, [open, editingSubscription, cards, catalog]);

  const applyPlan = (plan: CatalogPlan, nextCycle?: SubscriptionCycle) => {
    const resolvedCycle = nextCycle ?? cycle;
    setPlanId(plan.id);
    setPlanName(plan.name);
    setCurrency(plan.currency);
    if (resolvedCycle === 'annual' && plan.annualPriceMXN !== null) {
      setAmountStr(String(plan.annualPriceMXN));
    } else {
      setCycle('monthly');
      setAmountStr(String(plan.monthlyPriceMXN));
    }
  };

  const handlePickPlatform = (platform: CatalogPlatform) => {
    setSelectedPlatform(platform);
    setPlatformId(platform.id);
    setServiceId(platform.id);
    setName(platform.name);
    setCategory(mapCatalogCategoryToSubCategory(platform.category));
    setColor(platform.brandColor);
    setLogoSlug(platform.logoSlug);
    setCustomLogoUrl('');
    setBadgeText(platform.badgeText);
    const defaultPlan = platform.plans[1] ?? platform.plans[0];
    setCycle('monthly');
    if (defaultPlan) {
      applyPlan(defaultPlan, 'monthly');
    }
    setStep('config');
  };

  const handlePickCustom = () => {
    setSelectedPlatform(null);
    setPlatformId('');
    setPlanId('');
    setPlanName('');
    setServiceId('custom');
    setName('');
    setCategory('other');
    setAmountStr('');
    setCurrency('MXN');
    setCycle('monthly');
    setColor('#0A84FF');
    setLogoSlug('');
    setCustomLogoUrl('');
    setBadgeText('★');
    setStep('config');
  };

  const platforms = catalog?.platforms ?? [];
  const filteredPlatforms =
    catFilter === 'Todos' ? platforms : platforms.filter((p) => p.category === catFilter);

  const parsedAmount = Number.parseFloat(amountStr);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const amountInMxn = currency === 'USD' ? validAmount * usdToMxnRate : validAmount;
  const grossMonthlyMxn = cycle === 'annual' ? amountInMxn / 12 : amountInMxn;
  const netMonthlyMxn = isShared && splitCount > 1 ? grossMonthlyMxn / splitCount : grossMonthlyMxn;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const day = Number.parseInt(billingDay, 10);
    if (!name.trim()) {
      setError('Ingresa el nombre del servicio');
      return;
    }
    if (validAmount <= 0) {
      setError('Ingresa un precio válido mayor a $0');
      return;
    }
    if (!Number.isFinite(day) || day < 1 || day > 31) {
      setError('El día de cobro debe estar entre 1 y 31');
      return;
    }
    if (isTrial && !trialEndDate) {
      setError('Selecciona la fecha de fin de prueba gratis');
      return;
    }

    // Build splitMembers preserving existing paidMonthKey for matching member names
    let splitMembers: SplitMember[] | undefined;
    if (isShared && splitCount > 1) {
      const existingByName = new Map(
        (editingSubscription?.splitMembers ?? []).map((m) => [m.name.toLowerCase(), m])
      );
      const parsedNames = splitNamesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, splitCount - 1);

      const members: SplitMember[] = [];
      for (let i = 0; i < splitCount - 1; i++) {
        const label = parsedNames[i] || `Persona ${i + 1}`;
        const prev = existingByName.get(label.toLowerCase());
        members.push({
          id: prev?.id ?? `m-${i + 1}`,
          name: label.slice(0, 32),
          ...(prev?.paidMonthKey ? { paidMonthKey: prev.paidMonthKey } : {}),
        });
      }
      splitMembers = members;
    }

    onSave(
      {
        serviceId: serviceId || 'custom',
        name: name.trim(),
        category,
        amount: Math.round(validAmount * 100) / 100,
        currency,
        cycle,
        billingDay: day,
        paymentMethodId,
        color,
        badgeText: (badgeText.trim() || name.trim().slice(0, 2).toUpperCase()).slice(0, 6),
        active: true,
        ...(platformId ? { platformId } : {}),
        ...(planId ? { planId } : {}),
        ...(planName ? { planName } : {}),
        ...(logoSlug ? { logoSlug } : {}),
        ...(customLogoUrl.trim() && /^https?:\/\//i.test(customLogoUrl.trim())
          ? { customLogoUrl: customLogoUrl.trim() }
          : {}),
        ...(isShared && splitCount > 1 ? { isShared: true, splitCount, splitMembers } : {}),
        ...(isTrial && trialEndDate ? { isTrial: true, trialEndDate } : {}),
        ...(editingSubscription?.priceHistory
          ? { priceHistory: editingSubscription.priceHistory }
          : {}),
        ...(editingSubscription?.ignoredCatalogPrice !== undefined
          ? { ignoredCatalogPrice: editingSubscription.ignoredCatalogPrice }
          : {}),
        ...(markedForCancel ? { markedForCancel: true } : {}),
      },
      editingSubscription?.id
    );
    onClose();
  };

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title={
        editingSubscription
          ? 'Editar suscripción'
          : step === 'catalog'
            ? 'Catálogo de México'
            : `Configurar ${name || 'suscripción'}`
      }
      subtitle={
        step === 'catalog'
          ? `Planes vigentes en MXN y USD${catalog ? ` · v${catalog.version}` : ''}`
          : 'Plan, moneda, división compartida y prueba gratis'
      }
    >
      {step === 'catalog' ? (
        <div className="space-y-4">
          {/* Category Filter Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar -mx-1 px-1">
            {CATALOG_TABS.map((tab) => {
              const active = catFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setCatFilter(tab)}
                  className="px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'var(--bg-card-subtle)',
                    color: active ? '#FFFFFF' : 'var(--text-secondary)',
                    border: active
                      ? '1px solid var(--accent)'
                      : '1px solid var(--border-hairline)',
                  }}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {/* Custom Service CTA */}
          <button
            type="button"
            onClick={handlePickCustom}
            className="w-full rounded-[16px] p-3.5 flex items-center gap-3 text-left transition-transform active:scale-[0.99] cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-soft)',
              border: '1px solid rgba(10,132,255,0.28)',
            }}
          >
            <span
              className="h-10 w-10 rounded-[12px] flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus size={19} strokeWidth={2.5} />
            </span>
            <div>
              <p className="text-[14px] font-semibold" style={{ color: 'var(--accent)' }}>
                Suscripción personalizada
              </p>
              <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                Elige un icono o pega la URL de un logo
              </p>
            </div>
          </button>

          {/* Visual 3-Column Platform Grid with Real Logos */}
          <div className="grid grid-cols-3 gap-2">
            {filteredPlatforms.map((platform) => {
              const lowest = platform.plans[0];
              const priceLabel = lowest
                ? lowest.currency === 'USD'
                  ? `$${lowest.monthlyPriceMXN} USD`
                  : `Desde $${lowest.monthlyPriceMXN}`
                : '';
              return (
                <button
                  key={platform.id}
                  type="button"
                  onClick={() => handlePickPlatform(platform)}
                  className="flex flex-col items-center text-center rounded-[16px] p-3 gap-2 transition-transform active:scale-95 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-card-subtle)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <BrandLogo
                    name={platform.name}
                    brandColor={platform.brandColor}
                    logoSlug={platform.logoSlug}
                    badgeText={platform.badgeText}
                    size="md"
                  />
                  <div className="min-w-0 w-full">
                    <p className="text-[11.5px] font-semibold leading-tight truncate">
                      {platform.name}
                    </p>
                    <p
                      className="text-[10.5px] font-medium tabular-nums mt-0.5 truncate"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {priceLabel}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <form noValidate onSubmit={handleSubmit} className="space-y-4">
          {/* Selected Service Header with Live BrandLogo */}
          <div
            className="rounded-[16px] p-3.5 flex items-center justify-between gap-3"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <BrandLogo
                name={name || 'Servicio'}
                brandColor={color}
                logoSlug={logoSlug}
                customLogoUrl={customLogoUrl}
                badgeText={badgeText}
                size="lg"
              />
              <div className="min-w-0">
                <p className="text-[15px] font-bold truncate">{name || 'Nuevo servicio'}</p>
                <p className="text-[11.5px] truncate" style={{ color: 'var(--text-secondary)' }}>
                  {planName ? `Plan ${planName}` : 'Servicio personalizado'}
                </p>
              </div>
            </div>
            {!editingSubscription && (
              <button
                type="button"
                onClick={() => setStep('catalog')}
                className="text-[12px] font-semibold px-2.5 py-1.5 rounded-full shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--bg-grouped)', color: 'var(--accent)' }}
              >
                Cambiar
              </button>
            )}
          </div>

          {/* Mexico Plans Selector when a Catalog Platform is chosen */}
          {selectedPlatform && selectedPlatform.plans.length > 0 && (
            <div className="space-y-1.5">
              <span
                className="block text-[12px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Selecciona un plan ({selectedPlatform.name} México)
              </span>
              <div className="space-y-2">
                {selectedPlatform.plans.map((plan) => {
                  const selected = planId === plan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => applyPlan(plan)}
                      className="w-full rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-all cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                        border: selected
                          ? '1.5px solid var(--accent)'
                          : '1px solid var(--border-hairline)',
                      }}
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold truncate">{plan.name}</p>
                        {plan.features && (
                          <p
                            className="text-[11px] truncate mt-0.5"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {plan.features}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className="text-[13.5px] font-bold tabular-nums"
                          style={{ color: selected ? 'var(--accent)' : 'var(--text-primary)' }}
                        >
                          ${plan.monthlyPriceMXN}
                          {plan.currency === 'USD' ? ' USD' : ''}
                          <span className="text-[10.5px] font-normal">/m</span>
                        </p>
                        {plan.annualPriceMXN !== null && (
                          <p
                            className="text-[10px] tabular-nums"
                            style={{ color: 'var(--text-tertiary)' }}
                          >
                            Anual ${plan.annualPriceMXN}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom Service Name, Icon Presets & Logo URL */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="sub-name"
                className="block text-[12px] font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Nombre del servicio
              </label>
              <input
                id="sub-name"
                type="text"
                maxLength={50}
                placeholder="Ej. Netflix, Gimnasio, Telcel..."
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!selectedPlatform && !CUSTOM_BADGE_PRESETS.includes(badgeText)) {
                    setBadgeText(e.target.value.trim().slice(0, 3).toUpperCase() || '★');
                  }
                }}
                className="w-full rounded-[13px] px-3.5 py-2.5 text-[14px] outline-none"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              />
            </div>

            {!selectedPlatform && (
              <div
                className="rounded-[15px] p-3 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Color e icono
                  </span>
                  <div className="flex items-center gap-1.5">
                    {CUSTOM_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setColor(hex)}
                        aria-label={`Color ${hex}`}
                        className="h-5 w-5 rounded-full cursor-pointer"
                        style={{
                          backgroundColor: hex,
                          outline: color === hex ? '2px solid var(--accent)' : 'none',
                          outlineOffset: '1.5px',
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {CUSTOM_BADGE_PRESETS.map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => {
                        setBadgeText(token);
                        setCustomLogoUrl('');
                      }}
                      className="h-8 px-2.5 rounded-[9px] text-[11.5px] font-bold shrink-0 cursor-pointer"
                      style={{
                        backgroundColor:
                          badgeText === token && !customLogoUrl
                            ? 'var(--accent-soft)'
                            : 'var(--bg-surface)',
                        color:
                          badgeText === token && !customLogoUrl
                            ? 'var(--accent)'
                            : 'var(--text-primary)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      {token}
                    </button>
                  ))}
                </div>

                <div>
                  <label
                    htmlFor="sub-logo-url"
                    className="flex items-center gap-1.5 text-[11.5px] font-medium mb-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <ImageIcon size={12} />
                    O pega URL de logo (opcional)
                  </label>
                  <input
                    id="sub-logo-url"
                    type="url"
                    placeholder="https://cdn.simpleicons.org/notion/ffffff"
                    value={customLogoUrl}
                    onChange={(e) => setCustomLogoUrl(e.target.value)}
                    className="w-full rounded-[10px] px-3 py-2 text-[12.5px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Price + Currency + Cycle */}
          <div className="grid grid-cols-12 gap-2.5">
            <div className="col-span-5">
              <label
                htmlFor="sub-price"
                className="block text-[12px] font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Precio ({currency})
              </label>
              <input
                id="sub-price"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={amountStr}
                onChange={(e) => {
                  setAmountStr(sanitizeDecimalInput(e.target.value));
                  setError(null);
                }}
                className="w-full rounded-[13px] px-3 py-2.5 text-[15px] font-bold tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              />
            </div>

            <div className="col-span-3">
              <span
                className="block text-[12px] font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Moneda
              </span>
              <div
                className="grid grid-cols-2 p-1 rounded-[13px]"
                style={{ backgroundColor: 'var(--bg-grouped)' }}
              >
                {(['MXN', 'USD'] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => setCurrency(curr)}
                    className="py-2 rounded-[9px] text-[11px] font-bold cursor-pointer"
                    style={{
                      backgroundColor: currency === curr ? 'var(--bg-surface)' : 'transparent',
                      color: currency === curr ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            </div>

            <div className="col-span-4">
              <span
                className="block text-[12px] font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Ciclo
              </span>
              <div
                className="grid grid-cols-2 p-1 rounded-[13px]"
                style={{ backgroundColor: 'var(--bg-grouped)' }}
              >
                {(
                  [
                    { id: 'monthly', label: 'Mes' },
                    { id: 'annual', label: 'Año' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCycle(c.id);
                      const activePlan = selectedPlatform?.plans.find((pl) => pl.id === planId);
                      if (activePlan) {
                        if (c.id === 'annual' && activePlan.annualPriceMXN !== null) {
                          setAmountStr(String(activePlan.annualPriceMXN));
                        } else if (c.id === 'monthly') {
                          setAmountStr(String(activePlan.monthlyPriceMXN));
                        }
                      }
                    }}
                    className="py-2 rounded-[9px] text-[11.5px] font-semibold cursor-pointer"
                    style={{
                      backgroundColor: cycle === c.id ? 'var(--bg-surface)' : 'transparent',
                      color: cycle === c.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Live USD -> MXN conversion preview */}
          {currency === 'USD' && validAmount > 0 && (
            <div
              className="rounded-[12px] px-3.5 py-2 text-[12px] flex items-center justify-between"
              style={{ backgroundColor: 'var(--accent-soft)' }}
            >
              <span style={{ color: 'var(--text-secondary)' }}>
                Tipo de cambio (~${usdToMxnRate.toFixed(2)} MXN/USD)
              </span>
              <span className="font-bold tabular-nums" style={{ color: 'var(--accent)' }}>
                ≈ {formatMXN(amountInMxn)} MXN
              </span>
            </div>
          )}

          {/* Billing Day & Assigned Wallet Card */}
          <div className="grid grid-cols-1 gap-3">
            <div>
              <label
                htmlFor="sub-day"
                className="block text-[12px] font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Día de cobro del mes (1–31)
              </label>
              <input
                id="sub-day"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="15"
                value={billingDay}
                onChange={(e) => {
                  setBillingDay(sanitizeIntegerInput(e.target.value, 2));
                  setError(null);
                }}
                className="w-full rounded-[13px] px-3.5 py-2.5 text-[15px] font-semibold tabular-nums outline-none"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              />
            </div>

            <div>
              <span
                className="block text-[12px] font-medium mb-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                Tarjeta / Cuenta asignada
              </span>
              {paymentMethodId !== 'debit' && !cards.some((c) => c.id === paymentMethodId) && (
                <p
                  role="alert"
                  className="text-[11.5px] font-medium px-3 py-2 rounded-[11px] mb-2"
                  style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
                >
                  La tarjeta vinculada anteriormente ya no existe. Selecciona tu tarjeta actual para
                  enlazar este servicio a su corte.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPaymentMethodId('debit')}
                  className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12.5px] font-semibold cursor-pointer"
                  style={{
                    backgroundColor:
                      paymentMethodId === 'debit' ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                    border:
                      paymentMethodId === 'debit'
                        ? '1.5px solid var(--accent)'
                        : '1px solid var(--border-hairline)',
                    color: paymentMethodId === 'debit' ? 'var(--accent)' : 'var(--text-primary)',
                  }}
                >
                  <Wallet size={13} />
                  Débito / Efectivo
                </button>

                {cards.map((card) => {
                  const selected = paymentMethodId === card.id;
                  const tpl = resolveCardTemplate(card.bankTemplateId, card.bank);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setPaymentMethodId(card.id)}
                      className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[12.5px] font-semibold cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                        border: selected
                          ? '1.5px solid var(--accent)'
                          : '1px solid var(--border-hairline)',
                        color: selected ? 'var(--accent)' : 'var(--text-primary)',
                      }}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: tpl.swatch }}
                      />
                      <span className="truncate max-w-[130px]">{card.name}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-tertiary)' }}>
                Se sumará automáticamente al ciclo de corte de la tarjeta elegida.
              </p>
            </div>
          </div>

          {/* Shared Account Split Card */}
          <div
            className="rounded-[16px] p-3.5 space-y-3"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <label
              htmlFor="sub-shared-switch"
              className="flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                  <Users size={15} style={{ color: 'var(--accent)' }} />
                  <span>¿La compartes? (Split)</span>
                </div>
                <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Divide el costo y lleva checklist mensual de pagos
                </p>
              </div>
              <input
                id="sub-shared-switch"
                type="checkbox"
                checked={isShared}
                onChange={(e) => setIsShared(e.target.checked)}
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>

            {isShared && (
              <div
                className="pt-3 space-y-3"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    ¿Cuántas personas pagan? (contándote)
                  </span>
                  <div className="flex items-center gap-1.5">
                    {[2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setSplitCount(n)}
                        className="h-8 w-8 rounded-[9px] text-[12.5px] font-bold tabular-nums cursor-pointer"
                        style={{
                          backgroundColor: splitCount === n ? 'var(--accent)' : 'var(--bg-grouped)',
                          color: splitCount === n ? '#FFFFFF' : 'var(--text-primary)',
                        }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="sub-split-names"
                    className="block text-[11.5px] font-medium mb-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Nombres opcionales separados por coma (las otras {splitCount - 1}{' '}
                    {splitCount - 1 === 1 ? 'persona' : 'personas'})
                  </label>
                  <input
                    id="sub-split-names"
                    type="text"
                    placeholder="Ej. Ana, Luis, Sofía"
                    value={splitNamesText}
                    onChange={(e) => setSplitNamesText(e.target.value)}
                    className="w-full rounded-[11px] px-3 py-2 text-[13px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  />
                </div>

                {validAmount > 0 && (
                  <div
                    className="rounded-[11px] px-3 py-2 flex items-center justify-between text-[12px]"
                    style={{ backgroundColor: 'var(--positive-soft)' }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>Tu costo neto real</span>
                    <span className="font-bold tabular-nums" style={{ color: 'var(--positive)' }}>
                      {formatMXN(netMonthlyMxn)} / mes
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Free Trial Switch & End Date */}
          <div
            className="rounded-[16px] p-3.5 space-y-3"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <label
              htmlFor="sub-trial-switch"
              className="flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                  <Clock size={15} style={{ color: 'var(--danger)' }} />
                  <span>¿Es prueba gratis (Free Trial)?</span>
                </div>
                <p className="text-[11.5px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Activa cuenta regresiva y recordatorio 48h antes
                </p>
              </div>
              <input
                id="sub-trial-switch"
                type="checkbox"
                checked={isTrial}
                onChange={(e) => setIsTrial(e.target.checked)}
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>

            {isTrial && (
              <div
                className="pt-3"
                style={{ borderTop: '1px solid var(--border-hairline)' }}
              >
                <label
                  htmlFor="sub-trial-end"
                  className="block text-[11.5px] font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Fecha de fin de prueba
                </label>
                <input
                  id="sub-trial-end"
                  type="date"
                  value={trialEndDate}
                  onChange={(e) => setTrialEndDate(e.target.value)}
                  className="w-full rounded-[11px] px-3 py-2 text-[13.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>
            )}
          </div>

          {/* Price History (when editing an updated subscription) */}
          {editingSubscription?.priceHistory && editingSubscription.priceHistory.length > 0 && (
            <div
              className="rounded-[14px] p-3 space-y-1.5"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div
                className="flex items-center gap-1.5 text-[11.5px] font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                <History size={13} />
                Historial de precios anteriores
              </div>
              <ul className="space-y-1 text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                {editingSubscription.priceHistory.map((h, i) => (
                  <li key={`${h.changedAt}-${i}`} className="flex items-center justify-between">
                    <span>{h.changedAt}</span>
                    <span className="font-semibold tabular-nums">
                      {formatMXN(h.price)} {h.currency}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {editingSubscription?.markedForCancel && (
            <label className="flex items-center justify-between gap-2 rounded-[13px] px-3.5 py-2.5 text-[12.5px] cursor-pointer" style={{ backgroundColor: 'var(--danger-soft)' }}>
              <span className="font-semibold" style={{ color: 'var(--danger)' }}>
                Marcada para cancelar
              </span>
              <input
                type="checkbox"
                checked={markedForCancel}
                onChange={(e) => setMarkedForCancel(e.target.checked)}
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="text-[13px] font-medium px-3 py-2 rounded-[11px]"
              style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
            >
              {error}
            </p>
          )}

          {editingSubscription && (onExportSubscription || onExportTrialReminder) && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {onExportSubscription && (
                <button
                  type="button"
                  onClick={() => onExportSubscription(editingSubscription)}
                  className="btn-secondary flex-1 text-[12.5px]"
                >
                  <CalendarPlus size={15} style={{ color: 'var(--accent)' }} />
                  Agregar al calendario (.ics)
                </button>
              )}
              {editingSubscription.isTrial &&
                editingSubscription.trialEndDate &&
                onExportTrialReminder && (
                  <button
                    type="button"
                    onClick={() => onExportTrialReminder(editingSubscription)}
                    className="btn-secondary flex-1 text-[12.5px]"
                  >
                    <Clock size={14} style={{ color: 'var(--danger)' }} />
                    Aviso prueba 48h (.ics)
                  </button>
                )}
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            {editingSubscription && onDelete && (
              <button
                type="button"
                onClick={() => {
                  onDelete(editingSubscription.id);
                  onClose();
                }}
                aria-label={`Eliminar ${editingSubscription.name}`}
                className="btn-destructive px-3.5 shrink-0"
              >
                <Trash2 size={16} />
                Eliminar
              </button>
            )}
            <button
              type="submit"
              className="btn-primary flex-1"
            >
              {editingSubscription ? 'Guardar cambios' : 'Guardar suscripción'}
            </button>
          </div>
        </form>
      )}
    </BottomSheetDialog>
  );
}
