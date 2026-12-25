import {
  Check,
  EyeOff,
  ImagePlus,
  Link2,
  Loader2,
  Palette,
  Trash2,
  Type,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  BANK_CARD_TEMPLATES,
  BANK_GROUPS,
  CUSTOM_GRADIENT_PRESETS,
  resolveCardTemplate,
  type BankGroup,
} from '../data/bankTemplates';
import {
  compressCardImageFile,
  loadCardImage,
  removeCardImage,
  saveCardImage,
} from '../lib/cardImages';
import type { CardColorKey, CardFinish, CardNetwork, CreditCard } from '../types/finance';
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

export function CardFormModal({ open, onClose, editingCard, onSave }: CardFormModalProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [selectedBankGroup, setSelectedBankGroup] = useState<'Todos' | BankGroup>('Todos');
  const [bankTemplateId, setBankTemplateId] = useState<string>('bbva-azul');
  const [name, setName] = useState('');
  const [bank, setBank] = useState('');
  const [nickname, setNickname] = useState('');
  const [color, setColor] = useState<CardColorKey>('ocean');
  const [customGradient, setCustomGradient] = useState<string>('');
  const [network, setNetwork] = useState<CardNetwork>('visa');
  const [finish, setFinish] = useState<CardFinish>('matte');
  const [last4, setLast4] = useState('');
  const [hideLast4, setHideLast4] = useState(false);
  const [limitStr, setLimitStr] = useState('');
  const [cutoffDay, setCutoffDay] = useState('15');
  const [paymentDueDay, setPaymentDueDay] = useState('5');

  // Official Card Image State
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [localImageDataUrl, setLocalImageDataUrl] = useState<string | null>(null);
  const [showTextOverlay, setShowTextOverlay] = useState(true);
  const [compressingImage, setCompressingImage] = useState(false);
  const [showImageUrlInput, setShowImageUrlInput] = useState(false);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{
    limit?: string;
    cutoffDay?: string;
    paymentDueDay?: string;
  }>({});

  useEffect(() => {
    if (!open) return;
    setError(null);
    setFieldErrors({});
    setCompressingImage(false);
    if (editingCard) {
      const tpl = resolveCardTemplate(editingCard.bankTemplateId, editingCard.bank);
      setSelectedBankGroup('Todos');
      setBankTemplateId(tpl.id);
      setName(editingCard.name);
      setBank(editingCard.bank);
      setNickname(editingCard.nickname ?? '');
      setColor(editingCard.color);
      setCustomGradient(editingCard.customGradient ?? '');
      setNetwork(editingCard.network ?? tpl.defaultNetwork);
      setFinish(editingCard.finish ?? tpl.defaultFinish);
      setLast4(editingCard.last4 ?? '');
      setHideLast4(Boolean(editingCard.hideLast4));
      setLimitStr(String(editingCard.limit));
      setCutoffDay(String(editingCard.cutoffDay));
      setPaymentDueDay(String(editingCard.paymentDueDay));

      const existingLocalImg = loadCardImage(editingCard.id);
      setLocalImageDataUrl(existingLocalImg);
      setCustomImageUrl(editingCard.customImageUrl ?? '');
      setShowImageUrlInput(Boolean(editingCard.customImageUrl));
      setShowTextOverlay(editingCard.showTextOverlay !== false);
      setShowAdvanced(Boolean(editingCard.customGradient || editingCard.nickname));
    } else {
      const def = BANK_CARD_TEMPLATES[0];
      setSelectedBankGroup('Todos');
      setBankTemplateId(def.id);
      setName(def.cardName);
      setBank(def.bank);
      setNickname('');
      setColor(def.fallbackColor);
      setCustomGradient('');
      setNetwork(def.defaultNetwork);
      setFinish(def.defaultFinish);
      setLast4('');
      setHideLast4(false);
      setLimitStr('30000');
      setCutoffDay('15');
      setPaymentDueDay('5');
      setLocalImageDataUrl(null);
      setCustomImageUrl('');
      setShowImageUrlInput(false);
      setShowTextOverlay(false);
      setShowAdvanced(false);
    }
  }, [open, editingCard]);

  const filteredTemplates = useMemo(
    () =>
      selectedBankGroup === 'Todos'
        ? BANK_CARD_TEMPLATES
        : BANK_CARD_TEMPLATES.filter((t) => t.bankGroup === selectedBankGroup),
    [selectedBankGroup]
  );

  const handleSelectTemplate = (templateId: string) => {
    const tpl = resolveCardTemplate(templateId);
    setBankTemplateId(tpl.id);
    setColor(tpl.fallbackColor);
    setCustomGradient('');
    setNetwork(tpl.defaultNetwork);
    setFinish(tpl.defaultFinish);
    if (tpl.id !== 'custom') {
      setBank(tpl.bank);
      if (!editingCard || BANK_CARD_TEMPLATES.some((t) => t.cardName === name)) {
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const nextFieldErrors: { limit?: string; cutoffDay?: string; paymentDueDay?: string } = {};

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

    if (!name.trim()) {
      setFieldErrors({});
      setError('Ingresa el nombre de la tarjeta');
      return;
    }
    if (!bank.trim()) {
      setFieldErrors({});
      setError('Ingresa el nombre del banco');
      return;
    }
    if (!Number.isFinite(limit) || limit <= 0) {
      nextFieldErrors.limit = 'Ingresa un límite de crédito válido mayor a $0 MXN';
    }
    if (!Number.isInteger(cut) || cut < 1 || cut > 31) {
      nextFieldErrors.cutoffDay = 'Debe ser un día entre 1 y 31';
    }
    if (!Number.isInteger(due) || due < 1 || due > 31) {
      nextFieldErrors.paymentDueDay = 'Debe ser un día entre 1 y 31';
    }
    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError(
        nextFieldErrors.limit ??
          nextFieldErrors.cutoffDay ??
          nextFieldErrors.paymentDueDay ??
          null
      );
      return;
    }
    setFieldErrors({});
    if (last4.trim().length > 0 && cleanDigits.length !== 4) {
      setError('Los últimos dígitos deben ser exactamente 4 números (o déjalo vacío)');
      return;
    }
    if (normalizedImageUrl && !/^https?:\/\/\S+$/.test(normalizedImageUrl)) {
      setError('La URL de imagen oficial debe iniciar con https:// o http://');
      return;
    }

    if (editingCard && localImageDataUrl) {
      saveCardImage(editingCard.id, localImageDataUrl);
    } else if (editingCard && !localImageDataUrl) {
      removeCardImage(editingCard.id);
    }

    onSave(
      {
        name: name.trim(),
        bank: bank.trim(),
        color,
        limit: Math.round(limit * 100) / 100,
        cutoffDay: cut,
        paymentDueDay: due,
        bankTemplateId,
        last4: cleanDigits.length === 4 ? cleanDigits : undefined,
        hideLast4,
        network,
        finish,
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
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title={editingCard ? 'Editar tarjeta' : 'Agregar tarjeta a Wallet'}
      subtitle="Modelos oficiales de México, imagen personalizada y fechas de corte"
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-4">
        {/* Live Apple Wallet Card Preview (exact 1.586:1 ratio) */}
        <WalletCardFace
          card={{
            id: editingCard?.id,
            name: name.trim() || 'Nombre de tarjeta',
            bank: bank.trim() || 'Banco emisor',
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

        {/* Official Card Image Uploader / URL */}
        <div
          className="rounded-[16px] p-3.5 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold">
              <ImagePlus size={15} style={{ color: 'var(--accent)' }} />
              Usar imagen oficial de mi tarjeta
            </span>
            {hasOfficialImage && (
              <button
                type="button"
                onClick={handleClearOfficialImage}
                className="inline-flex items-center gap-1 text-[11.5px] font-semibold px-2 py-1 rounded-[8px] cursor-pointer"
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
              className="btn-secondary text-[12.5px] px-3"
            >
              {compressingImage ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <ImagePlus size={15} style={{ color: 'var(--accent)' }} />
              )}
              {compressingImage ? 'Comprimiendo...' : 'Subir imagen'}
            </button>
            <button
              type="button"
              onClick={() => setShowImageUrlInput((v) => !v)}
              className="btn-secondary text-[12.5px] px-3"
            >
              <Link2 size={15} style={{ color: 'var(--accent)' }} />
              Pegar URL
            </button>
          </div>

          {showImageUrlInput && (
            <input
              type="url"
              placeholder="https://banco.com/imagen-tarjeta.png"
              value={customImageUrl}
              onChange={(e) => {
                setCustomImageUrl(e.target.value);
                if (e.target.value.trim()) {
                  setLocalImageDataUrl(null);
                  setShowTextOverlay(false);
                }
              }}
              className="w-full rounded-[11px] px-3 py-2 text-[12.5px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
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
              <span className="inline-flex items-center gap-2 text-[12.5px] font-medium">
                <Type size={14} style={{ color: 'var(--text-secondary)' }} />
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

        {/* Bank Template Selector with Bank Group Filter */}
        <div className="space-y-2">
          <span
            className="block text-[12px] font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            Plantilla de tarjeta ({filteredTemplates.length} modelos)
          </span>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {BANK_GROUPS.map((group) => {
              const active = selectedBankGroup === group;
              return (
                <button
                  key={group}
                  type="button"
                  onClick={() => setSelectedBankGroup(group)}
                  className="px-3 min-h-[34px] rounded-full text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--btn-primary-bg)' : 'var(--bg-card-subtle)',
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
                  className="flex flex-col items-start gap-1 rounded-[14px] p-2.5 min-w-[112px] shrink-0 text-left transition-all active:scale-95 cursor-pointer"
                  style={{
                    backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                    border: selected
                      ? '1.5px solid var(--accent)'
                      : '1px solid var(--border-hairline)',
                  }}
                >
                  <span
                    className="h-6 w-full rounded-[6px] block"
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

        {/* Name & Bank */}
        <div className="grid grid-cols-2 gap-3">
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
              type="text"
              maxLength={40}
              placeholder="Ej. BBVA Azul"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-[13px] px-3 py-2.5 text-[14px] outline-none"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>
          <div>
            <label
              htmlFor="card-bank"
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Banco
            </label>
            <input
              id="card-bank"
              type="text"
              maxLength={40}
              placeholder="Ej. BBVA"
              value={bank}
              onChange={(e) => setBank(e.target.value)}
              className="w-full rounded-[13px] px-3 py-2.5 text-[14px] outline-none"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>
        </div>

        {/* Last 4 Digits + Payment Network */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="card-last4"
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Últimos 4 dígitos
            </label>
            <input
              id="card-last4"
              type="text"
              inputMode="numeric"
              maxLength={4}
              placeholder="Ej. 4821"
              value={last4}
              onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              className="w-full rounded-[13px] px-3 py-2.5 text-[14px] font-semibold tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            />
          </div>

          <div>
            <span
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Red de pago
            </span>
            <div
              className="grid grid-cols-3 p-1 rounded-[13px]"
              style={{ backgroundColor: 'var(--bg-grouped)' }}
            >
              {(['visa', 'mastercard', 'amex'] as const).map((net) => {
                const active = network === net;
                return (
                  <button
                    key={net}
                    type="button"
                    onClick={() => setNetwork(net)}
                    className="min-h-[34px] rounded-[9px] text-[11px] font-bold uppercase transition-all cursor-pointer"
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

        {/* Limit */}
        <div>
          <label
            htmlFor="card-limit"
            className="block text-[12px] font-medium mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Límite de crédito (MXN)
          </label>
          <input
            id="card-limit"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="30000"
            value={limitStr}
            onChange={(e) => {
              setLimitStr(sanitizeDecimalInput(e.target.value));
              setFieldErrors((prev) => ({ ...prev, limit: undefined }));
              setError(null);
            }}
            aria-invalid={Boolean(fieldErrors.limit)}
            className="w-full rounded-[13px] px-3.5 py-2.5 text-[15px] font-semibold tabular-nums outline-none"
            style={{
              backgroundColor: 'var(--bg-card-subtle)',
              border: fieldErrors.limit
                ? '1px solid var(--danger)'
                : '1px solid var(--border-hairline)',
            }}
          />
          {fieldErrors.limit && (
            <p className="text-[11.5px] font-medium mt-1" style={{ color: 'var(--danger)' }}>
              {fieldErrors.limit}
            </p>
          )}
        </div>

        {/* Cutoff & Payment Days */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="card-cutoff"
              className="block text-[12px] font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Día de corte (1–31)
            </label>
            <input
              id="card-cutoff"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="15"
              value={cutoffDay}
              onChange={(e) => {
                setCutoffDay(sanitizeIntegerInput(e.target.value, 2));
                setFieldErrors((prev) => ({ ...prev, cutoffDay: undefined }));
                setError(null);
              }}
              aria-invalid={Boolean(fieldErrors.cutoffDay)}
              className="w-full rounded-[13px] px-3.5 py-2.5 text-[15px] font-semibold tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: fieldErrors.cutoffDay
                  ? '1px solid var(--danger)'
                  : '1px solid var(--border-hairline)',
              }}
            />
            {fieldErrors.cutoffDay && (
              <p className="text-[11.5px] font-medium mt-1" style={{ color: 'var(--danger)' }}>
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
              Día límite de pago (1–31)
            </label>
            <input
              id="card-due"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="5"
              value={paymentDueDay}
              onChange={(e) => {
                setPaymentDueDay(sanitizeIntegerInput(e.target.value, 2));
                setFieldErrors((prev) => ({ ...prev, paymentDueDay: undefined }));
                setError(null);
              }}
              aria-invalid={Boolean(fieldErrors.paymentDueDay)}
              className="w-full rounded-[13px] px-3.5 py-2.5 text-[15px] font-semibold tabular-nums outline-none"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: fieldErrors.paymentDueDay
                  ? '1px solid var(--danger)'
                  : '1px solid var(--border-hairline)',
              }}
            />
            {fieldErrors.paymentDueDay && (
              <p className="text-[11.5px] font-medium mt-1" style={{ color: 'var(--danger)' }}>
                {fieldErrors.paymentDueDay}
              </p>
            )}
          </div>
        </div>

        {/* Advanced Personalization Accordion */}
        <div
          className="rounded-[16px] overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-card-subtle)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="w-full px-3.5 min-h-[44px] flex items-center justify-between text-[13px] font-semibold cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Palette size={15} style={{ color: 'var(--accent)' }} />
              Personalización avanzada
            </span>
            <span className="text-[11.5px]" style={{ color: 'var(--accent)' }}>
              {showAdvanced ? 'Ocultar' : 'Editar'}
            </span>
          </button>

          {showAdvanced && (
            <div
              className="px-3.5 pb-3.5 pt-3 space-y-3.5"
              style={{ borderTop: '1px solid var(--border-hairline)' }}
            >
              <div>
                <label
                  htmlFor="card-nickname"
                  className="block text-[11.5px] font-medium mb-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Apodo de la tarjeta (opcional)
                </label>
                <input
                  id="card-nickname"
                  type="text"
                  maxLength={35}
                  placeholder="Ej. Uso diario, Viajes, Súper..."
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full rounded-[11px] px-3 py-2 text-[13.5px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                />
              </div>

              <div>
                <span
                  className="block text-[11.5px] font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Acabado
                </span>
                <div
                  className="grid grid-cols-2 p-1 rounded-[12px]"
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
                        onClick={() => setFinish(item.id)}
                        className="min-h-[36px] rounded-[8px] text-[12.5px] font-semibold transition-all cursor-pointer"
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

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span
                    className="text-[11.5px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Degradado manual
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
                        onClick={() => setCustomGradient(preset.gradient)}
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

              <label
                htmlFor="card-hide-last4"
                className="flex items-center justify-between gap-2 pt-1 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-[13px] font-medium">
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
    </BottomSheetDialog>
  );
}
