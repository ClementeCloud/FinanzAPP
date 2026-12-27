import {
  Check,
  ChevronDown,
  EyeOff,
  ImagePlus,
  Link2,
  Loader2,
  Palette,
  Trash2,
  Type,
} from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BANK_CARD_TEMPLATES,
  BANK_GROUPS,
  CUSTOM_GRADIENT_PRESETS,
  inferCardAppearanceFromName,
  resolveCardTemplate,
  type BankGroup,
} from '../data/bankTemplates';
import {
  compressCardImageFile,
  loadCardImage,
  removeCardImage,
  saveCardImage,
} from '../lib/cardImages';
import { CARD_THEMES, type CardColorKey, type CardFinish, type CardNetwork, type CreditCard } from '../types/finance';
import { sanitizeDecimalInput, sanitizeIntegerInput } from '../utils/format';
import { BottomSheetDialog } from './BottomSheetDialog';
import { WalletCardFace } from './WalletCardFace';

interface CardFormModalProps {
  open: boolean;
  onClose: () => void;
  editingCard: CreditCard | null;
  onSave: (
    data: Omit<CreditCard, 'id'>,
    existingId?: string,
    localImageDataUrl?: string | null
  ) => void;
}

interface CardFormInnerProps {
  editingCard: CreditCard | null;
  onClose: () => void;
  onSave: (
    data: Omit<CreditCard, 'id'>,
    existingId?: string,
    localImageDataUrl?: string | null
  ) => void;
}

function CardFormInner({ editingCard, onClose, onSave }: CardFormInnerProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);

  const initialTpl = editingCard
    ? resolveCardTemplate(editingCard.bankTemplateId, editingCard.bank)
    : null;
  const initialLocalImg = editingCard ? loadCardImage(editingCard.id) : null;

  const [name, setName] = useState(editingCard ? editingCard.name : '');
  const [limitStr, setLimitStr] = useState(editingCard ? String(editingCard.limit) : '');
  const [cutoffDay, setCutoffDay] = useState(editingCard ? String(editingCard.cutoffDay) : '15');
  const [paymentDueDay, setPaymentDueDay] = useState(
    editingCard ? String(editingCard.paymentDueDay) : '5'
  );

  // Appearance state (inside collapsed Personalizar apariencia accordion)
  const [showAppearance, setShowAppearance] = useState(false);
  const [manualAppearance, setManualAppearance] = useState(Boolean(editingCard));
  const [selectedBankGroup, setSelectedBankGroup] = useState<'Todos' | BankGroup>('Todos');
  const [bankTemplateId, setBankTemplateId] = useState<string>(initialTpl?.id ?? 'custom');
  const [bank, setBank] = useState(editingCard ? editingCard.bank : '');
  const [nickname, setNickname] = useState(editingCard?.nickname ?? '');
  const [color, setColor] = useState<CardColorKey>(editingCard?.color ?? 'obsidian');
  const [customGradient, setCustomGradient] = useState<string>(editingCard?.customGradient ?? '');
  const [network, setNetwork] = useState<CardNetwork>(
    editingCard?.network ?? initialTpl?.defaultNetwork ?? 'visa'
  );
  const [finish, setFinish] = useState<CardFinish>(
    editingCard?.finish ?? initialTpl?.defaultFinish ?? 'matte'
  );
  const [last4, setLast4] = useState(editingCard?.last4 ?? '');
  const [hideLast4, setHideLast4] = useState(Boolean(editingCard?.hideLast4));

  const [customImageUrl, setCustomImageUrl] = useState(editingCard?.customImageUrl ?? '');
  const [localImageDataUrl, setLocalImageDataUrl] = useState<string | null>(initialLocalImg);
  const [showTextOverlay, setShowTextOverlay] = useState(
    editingCard ? editingCard.showTextOverlay !== false : false
  );
  const [compressingImage, setCompressingImage] = useState(false);
  const [showImageUrlInput, setShowImageUrlInput] = useState(Boolean(editingCard?.customImageUrl));

  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    limit?: string;
    cutoffDay?: string;
    paymentDueDay?: string;
  }>({});

  const filteredTemplates = useMemo(
    () =>
      selectedBankGroup === 'Todos'
        ? BANK_CARD_TEMPLATES
        : BANK_CARD_TEMPLATES.filter((t) => t.bankGroup === selectedBankGroup),
    [selectedBankGroup]
  );

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    setFieldErrors((prev) => ({ ...prev, name: undefined }));
    setError(null);

    if (!editingCard && !manualAppearance) {
      const inferred = inferCardAppearanceFromName(nextName);
      setBankTemplateId(inferred.bankTemplateId);
      setBank(inferred.bank);
      setColor(inferred.color);
      setNetwork(inferred.network);
      setFinish(inferred.finish);
    }
  };

  const handleSelectTemplate = (templateId: string) => {
    const tpl = resolveCardTemplate(templateId);
    setManualAppearance(true);
    setBankTemplateId(tpl.id);
    setColor(tpl.fallbackColor);
    setCustomGradient('');
    setNetwork(tpl.defaultNetwork);
    setFinish(tpl.defaultFinish);
    if (tpl.id !== 'custom') {
      setBank(tpl.bank);
      if (!name.trim() || BANK_CARD_TEMPLATES.some((t) => t.cardName === name)) {
        setName(tpl.cardName);
      }
    }
  };

  const handleUploadCardImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setCompressingImage(true);
    try {
      const compressed = await compressCardImageFile(file);
      setManualAppearance(true);
      setLocalImageDataUrl(compressed);
      setCustomImageUrl('');
      setShowTextOverlay(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen seleccionada.'
      );
    } finally {
      setCompressingImage(false);
    }
  };

  const handleClearOfficialImage = () => {
    setLocalImageDataUrl(null);
    setCustomImageUrl('');
    setShowImageUrlInput(false);
    if (editingCard) {
      removeCardImage(editingCard.id);
    }
  };

  const hasOfficialImage = Boolean(localImageDataUrl || customImageUrl.trim());
  const activeSwatch =
    BANK_CARD_TEMPLATES.find((t) => t.id === bankTemplateId && t.id !== 'custom')?.swatch ??
    (CARD_THEMES[color] ?? CARD_THEMES.obsidian).swatch;
  const resolvedBankForSummary =
    bank.trim() ||
    (name.trim() ? inferCardAppearanceFromName(name).bank : '') ||
    'Automático';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const nextFieldErrors: {
      name?: string;
      limit?: string;
      cutoffDay?: string;
      paymentDueDay?: string;
    } = {};

    const cleanName = name.trim();
    const trimmedLimit = limitStr.trim();
    const limit = trimmedLimit === '' ? Number.NaN : Number(trimmedLimit);
    const trimmedCut = cutoffDay.trim();
    const cut = trimmedCut === '' ? Number.NaN : Number(trimmedCut);
    const trimmedDue = paymentDueDay.trim();
    const due = trimmedDue === '' ? Number.NaN : Number(trimmedDue);
    const cleanDigits = last4.replace(/\D/g, '').slice(-4);
    const rawUrl = customImageUrl.trim();
    const normalizedImageUrl = rawUrl
      ? rawUrl.replace(/^https?:/i, (scheme) => scheme.toLowerCase())
      : undefined;

    if (!cleanName) {
      nextFieldErrors.name = 'Ingresa el nombre de la tarjeta';
    }
    if (!Number.isFinite(limit) || limit <= 0) {
      nextFieldErrors.limit = 'Ingresa un límite válido mayor a $0 MXN';
    }
    if (!Number.isInteger(cut) || cut < 1 || cut > 31) {
      nextFieldErrors.cutoffDay = 'Día entre 1 y 31';
    }
    if (!Number.isInteger(due) || due < 1 || due > 31) {
      nextFieldErrors.paymentDueDay = 'Día entre 1 y 31';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }
    setFieldErrors({});

    if (last4.trim().length > 0 && cleanDigits.length !== 4) {
      setShowAppearance(true);
      setError('Los últimos dígitos deben ser exactamente 4 números (o déjalo vacío)');
      return;
    }
    if (normalizedImageUrl && !/^https?:\/\/\S+$/.test(normalizedImageUrl)) {
      setShowAppearance(true);
      setError('La URL de imagen debe iniciar con https:// o http://');
      return;
    }

    const inferred = inferCardAppearanceFromName(cleanName);
    const finalBank = bank.trim() || inferred.bank || cleanName;
    const finalTemplateId = manualAppearance ? bankTemplateId : inferred.bankTemplateId;
    const finalColor = manualAppearance ? color : inferred.color;
    const finalNetwork = manualAppearance ? network : inferred.network;
    const finalFinish = manualAppearance ? finish : inferred.finish;

    if (editingCard && localImageDataUrl) {
      saveCardImage(editingCard.id, localImageDataUrl);
    } else if (editingCard && !localImageDataUrl) {
      removeCardImage(editingCard.id);
    }

    onSave(
      {
        name: cleanName,
        bank: finalBank,
        color: finalColor,
        limit: Math.round(limit * 100) / 100,
        cutoffDay: cut,
        paymentDueDay: due,
        bankTemplateId: finalTemplateId,
        last4: cleanDigits.length === 4 ? cleanDigits : undefined,
        hideLast4,
        network: finalNetwork,
        finish: finalFinish,
        customGradient: customGradient || undefined,
        nickname: nickname.trim() || undefined,
        customImageUrl: localImageDataUrl ? undefined : normalizedImageUrl,
        showTextOverlay: hasOfficialImage ? showTextOverlay : undefined,
      },
      editingCard?.id,
      localImageDataUrl
    );
    onClose();
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      {/* Control 1: Nombre */}
      <div>
        <label
          htmlFor="card-name"
          className="block text-[12px] font-medium mb-1.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          Nombre
        </label>
        <input
          id="card-name"
          name="cardName"
          type="text"
          maxLength={40}
          autoFocus={!editingCard}
          enterKeyHint="next"
          placeholder="Ej. OpenBank, BBVA Azul, Nu..."
          value={name}
          onChange={(e) => handleNameChange(e.target.value)}
          aria-invalid={fieldErrors.name ? 'true' : 'false'}
          className="w-full rounded-[13px] px-3.5 py-2.5 text-[16px] font-medium outline-none"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: fieldErrors.name
              ? '1px solid var(--danger)'
              : '1px solid var(--border-hairline)',
          }}
        />
        {fieldErrors.name && (
          <p role="alert" className="text-[11.5px] font-medium mt-1" style={{ color: 'var(--danger)' }}>
            {fieldErrors.name}
          </p>
        )}
      </div>

      {/* Control 2: Límite de crédito */}
      <div>
        <label
          htmlFor="card-limit"
          className="block text-[12px] font-medium mb-1.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          Límite de crédito (MXN)
        </label>
        <div
          className="flex items-center gap-2 rounded-[13px] px-3.5 min-h-[46px]"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: fieldErrors.limit
              ? '1px solid var(--danger)'
              : '1px solid var(--border-hairline)',
          }}
        >
          <span className="text-[16px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            $
          </span>
          <input
            id="card-limit"
            name="creditLimit"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="next"
            placeholder="30000"
            value={limitStr}
            onChange={(e) => {
              setLimitStr(sanitizeDecimalInput(e.target.value));
              setFieldErrors((prev) => ({ ...prev, limit: undefined }));
              setError(null);
            }}
            aria-invalid={fieldErrors.limit ? 'true' : 'false'}
            className="w-full bg-transparent text-[17px] font-semibold tabular-nums outline-none"
          />
        </div>
        {fieldErrors.limit && (
          <p role="alert" className="text-[11.5px] font-medium mt-1" style={{ color: 'var(--danger)' }}>
            {fieldErrors.limit}
          </p>
        )}
      </div>

      {/* Controls 3 & 4: Día de corte & Día de pago */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label
            htmlFor="card-cutoff"
            className="block text-[12px] font-medium mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Día de corte
          </label>
          <input
            id="card-cutoff"
            name="cutoffDay"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="next"
            placeholder="15"
            value={cutoffDay}
            onChange={(e) => {
              setCutoffDay(sanitizeIntegerInput(e.target.value, 2));
              setFieldErrors((prev) => ({ ...prev, cutoffDay: undefined }));
              setError(null);
            }}
            aria-invalid={fieldErrors.cutoffDay ? 'true' : 'false'}
            className="w-full rounded-[13px] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums outline-none"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: fieldErrors.cutoffDay
                ? '1px solid var(--danger)'
                : '1px solid var(--border-hairline)',
            }}
          />
          {fieldErrors.cutoffDay && (
            <p role="alert" className="text-[11.5px] font-medium mt-1" style={{ color: 'var(--danger)' }}>
              {fieldErrors.cutoffDay}
            </p>
          )}
        </div>
        <div>
          <label
            htmlFor="card-due"
            className="block text-[12px] font-medium mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Día de pago
          </label>
          <input
            id="card-due"
            name="paymentDueDay"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            placeholder="5"
            value={paymentDueDay}
            onChange={(e) => {
              setPaymentDueDay(sanitizeIntegerInput(e.target.value, 2));
              setFieldErrors((prev) => ({ ...prev, paymentDueDay: undefined }));
              setError(null);
            }}
            aria-invalid={fieldErrors.paymentDueDay ? 'true' : 'false'}
            className="w-full rounded-[13px] px-3.5 py-2.5 text-[16px] font-semibold tabular-nums outline-none"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: fieldErrors.paymentDueDay
                ? '1px solid var(--danger)'
                : '1px solid var(--border-hairline)',
            }}
          />
          {fieldErrors.paymentDueDay && (
            <p role="alert" className="text-[11.5px] font-medium mt-1" style={{ color: 'var(--danger)' }}>
              {fieldErrors.paymentDueDay}
            </p>
          )}
        </div>
      </div>

      {/* Collapsed by default: Personalizar apariencia */}
      <div
        className="rounded-[16px] overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-card-subtle)',
          border: '1px solid var(--border-hairline)',
        }}
      >
        <button
          type="button"
          onClick={() => setShowAppearance((v) => !v)}
          aria-expanded={showAppearance}
          className="w-full px-3.5 min-h-[46px] flex items-center justify-between gap-2 text-left cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-[13px] font-semibold min-w-0">
            <Palette size={15} style={{ color: 'var(--accent)' }} className="shrink-0" />
            <span className="truncate">Personalizar apariencia</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[11.5px] shrink-0" style={{ color: 'var(--text-secondary)' }}>
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeSwatch }}
            />
            <span className="truncate max-w-[120px]">
              {resolvedBankForSummary} · {network === 'mastercard' ? 'MC' : network.toUpperCase()}
            </span>
            <ChevronDown
              size={15}
              className={`transition-transform duration-200 ${showAppearance ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {showAppearance && (
          <div
            className="px-3.5 pb-4 pt-3.5 space-y-4"
            style={{ borderTop: '1px solid var(--border-hairline)' }}
          >
            {/* Live Apple Wallet Card Preview */}
            <WalletCardFace
              card={{
                id: editingCard?.id,
                name: name.trim() || 'Nombre de tarjeta',
                bank: resolvedBankForSummary === 'Automático' ? 'Banco emisor' : resolvedBankForSummary,
                color,
                bankTemplateId,
                last4: last4.replace(/\D/g, '').slice(-4) || '0000',
                hideLast4,
                network,
                finish,
                customGradient: customGradient || undefined,
                nickname: nickname.trim() || undefined,
                customImageUrl: localImageDataUrl ? undefined : customImageUrl.trim() || undefined,
                showTextOverlay: hasOfficialImage ? showTextOverlay : true,
              }}
              previewImageDataUrl={localImageDataUrl}
            />

            {/* Bank Template Selector */}
            <div className="space-y-2">
              <span
                className="block text-[11.5px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Plantilla oficial ({filteredTemplates.length} modelos)
              </span>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {BANK_GROUPS.map((group) => {
                  const active = selectedBankGroup === group;
                  return (
                    <button
                      key={group}
                      type="button"
                      onClick={() => setSelectedBankGroup(group)}
                      className="px-3 min-h-[32px] rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--btn-primary-bg)' : 'var(--bg-surface)',
                        color: active ? 'var(--btn-primary-fg)' : 'var(--text-secondary)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      {group}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1">
                {filteredTemplates.map((tpl) => {
                  const selected = bankTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleSelectTemplate(tpl.id)}
                      className="flex flex-col items-start gap-1 rounded-[12px] p-2 min-w-[106px] shrink-0 text-left transition-all active:scale-95 cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        border: selected
                          ? '1.5px solid var(--accent)'
                          : '1px solid var(--border-hairline)',
                      }}
                    >
                      <span
                        className="h-5 w-full rounded-[5px] block"
                        style={{ background: tpl.gradient }}
                      />
                      <span className="text-[11px] font-semibold truncate w-full mt-0.5">
                        {tpl.cardName}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Banco & Apodo */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="card-bank"
                  className="block text-[11.5px] font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Banco
                </label>
                <input
                  id="card-bank"
                  name="bank"
                  type="text"
                  maxLength={40}
                  placeholder="Ej. OpenBank"
                  value={bank}
                  onChange={(e) => {
                    setManualAppearance(true);
                    setBank(e.target.value);
                  }}
                  className="w-full rounded-[11px] px-3 py-2 text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>
              <div>
                <label
                  htmlFor="card-nickname"
                  className="block text-[11.5px] font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Apodo (opcional)
                </label>
                <input
                  id="card-nickname"
                  name="nickname"
                  type="text"
                  maxLength={35}
                  placeholder="Ej. Uso diario"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full rounded-[11px] px-3 py-2 text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>
            </div>

            {/* Últimos 4 dígitos & Red */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="card-last4"
                  className="block text-[11.5px] font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Últimos 4 dígitos
                </label>
                <input
                  id="card-last4"
                  name="last4"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="4821"
                  value={last4}
                  onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="w-full rounded-[11px] px-3 py-2 text-[14px] font-semibold tabular-nums outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>

              <div>
                <span
                  className="block text-[11.5px] font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Red de pago
                </span>
                <div
                  className="grid grid-cols-3 p-1 rounded-[11px]"
                  style={{ backgroundColor: 'var(--bg-grouped)' }}
                >
                  {(['visa', 'mastercard', 'amex'] as const).map((net) => {
                    const active = network === net;
                    return (
                      <button
                        key={net}
                        type="button"
                        onClick={() => {
                          setManualAppearance(true);
                          setNetwork(net);
                        }}
                        className="min-h-[32px] rounded-[8px] text-[11px] font-bold uppercase transition-all cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        {net === 'mastercard' ? 'MC' : net}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <label
              htmlFor="card-hide-last4"
              className="flex items-center justify-between gap-2 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-[12.5px] font-medium">
                <EyeOff size={14} style={{ color: 'var(--text-secondary)' }} />
                Ocultar los 4 dígitos
              </span>
              <input
                id="card-hide-last4"
                type="checkbox"
                checked={hideLast4}
                onChange={(e) => setHideLast4(e.target.checked)}
                {...({ switch: '' } as Record<string, string>)}
              />
            </label>

            {/* Color / degradado & Acabado */}
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span
                    className="text-[11.5px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Color / degradado
                  </span>
                  {customGradient && (
                    <button
                      type="button"
                      onClick={() => setCustomGradient('')}
                      className="text-[11px] font-semibold cursor-pointer"
                      style={{ color: 'var(--accent)' }}
                    >
                      Usar color del banco
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-8 gap-1.5">
                  {CUSTOM_GRADIENT_PRESETS.map((preset) => {
                    const selected = customGradient === preset.gradient;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setManualAppearance(true);
                          setCustomGradient(preset.gradient);
                        }}
                        aria-label={preset.label}
                        title={preset.label}
                        className="h-8 rounded-[9px] transition-transform active:scale-90 cursor-pointer"
                        style={{
                          background: preset.gradient,
                          outline: selected
                            ? '2px solid var(--accent)'
                            : '1px solid var(--border-hairline)',
                          outlineOffset: selected ? '2px' : '0px',
                        }}
                      />
                    );
                  })}
                </div>
              </div>

              <div>
                <span
                  className="block text-[11.5px] font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Acabado
                </span>
                <div
                  className="grid grid-cols-2 p-1 rounded-[11px]"
                  style={{ backgroundColor: 'var(--bg-grouped)' }}
                >
                  {(
                    [
                      { id: 'matte', label: 'Mate' },
                      { id: 'metallic', label: 'Metálico' },
                    ] as const
                  ).map((item) => {
                    const active = finish === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setManualAppearance(true);
                          setFinish(item.id);
                        }}
                        className="min-h-[34px] rounded-[8px] text-[12px] font-semibold transition-all cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Imagen personalizada & Overlay */}
            <div
              className="rounded-[12px] p-3 space-y-2.5"
              style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
                  <ImagePlus size={14} style={{ color: 'var(--accent)' }} />
                  Imagen personalizada
                </span>
                {hasOfficialImage && (
                  <button
                    type="button"
                    onClick={handleClearOfficialImage}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-[8px] cursor-pointer"
                    style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
                  >
                    <Trash2 size={12} />
                    Quitar
                  </button>
                )}
              </div>

              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadCardImage}
                className="hidden"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={compressingImage}
                  onClick={() => imageInputRef.current?.click()}
                  className="btn-secondary text-[12px] px-2.5 min-h-[38px]"
                >
                  {compressingImage ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ImagePlus size={14} style={{ color: 'var(--accent)' }} />
                  )}
                  {compressingImage ? 'Comprimiendo...' : 'Subir imagen'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowImageUrlInput((v) => !v)}
                  className="btn-secondary text-[12px] px-2.5 min-h-[38px]"
                >
                  <Link2 size={14} style={{ color: 'var(--accent)' }} />
                  Pegar URL
                </button>
              </div>

              {showImageUrlInput && (
                <input
                  type="url"
                  placeholder="https://banco.com/imagen-tarjeta.png"
                  value={customImageUrl}
                  onChange={(e) => {
                    setManualAppearance(true);
                    setCustomImageUrl(e.target.value);
                    if (e.target.value.trim()) {
                      setLocalImageDataUrl(null);
                      setShowTextOverlay(false);
                    }
                  }}
                  className="w-full rounded-[10px] px-3 py-2 text-[12.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-card-subtle)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              )}

              {hasOfficialImage && (
                <label
                  htmlFor="card-show-overlay"
                  className="flex items-center justify-between gap-2 pt-1.5 cursor-pointer"
                  style={{ borderTop: '1px solid var(--border-hairline)' }}
                >
                  <span className="inline-flex items-center gap-2 text-[12px] font-medium">
                    <Type size={13} style={{ color: 'var(--text-secondary)' }} />
                    Mostrar texto sobre la imagen
                  </span>
                  <input
                    id="card-show-overlay"
                    type="checkbox"
                    checked={showTextOverlay}
                    onChange={(e) => setShowTextOverlay(e.target.checked)}
                    {...({ switch: '' } as Record<string, string>)}
                  />
                </label>
              )}
            </div>
          </div>
        )}
      </div>

      {error && (
        <p
          role="alert"
          className="text-[13px] font-medium px-3 py-2 rounded-[11px]"
          style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
        >
          {error}
        </p>
      )}

      <button type="submit" disabled={compressingImage} className="btn-primary w-full">
        <Check size={17} />
        {editingCard ? 'Guardar cambios' : 'Agregar tarjeta'}
      </button>
    </form>
  );
}

export function CardFormModal({ open, onClose, editingCard, onSave }: CardFormModalProps) {
  const formKey = editingCard ? `edit-${editingCard.id}` : 'new-card';

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title={editingCard ? 'Editar tarjeta' : 'Agregar tarjeta'}
      subtitle="Límite, fechas de corte y pago"
    >
      {open && <CardFormInner key={formKey} editingCard={editingCard} onClose={onClose} onSave={onSave} />}
    </BottomSheetDialog>
  );
}
