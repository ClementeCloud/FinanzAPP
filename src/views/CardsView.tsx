import {
  CalendarClock,
  CalendarPlus,
  CreditCard as CardIcon,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { CardFormModal } from '../components/CardFormModal';
import { CategoryIcon } from '../components/CategoryIcon';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Money } from '../components/Money';
import { WalletCardFace } from '../components/WalletCardFace';
import { resolveCardTemplate } from '../data/bankTemplates';
import type {
  CreditCard,
  CustomCategoryItem,
  Subscription,
  Transaction,
} from '../types/finance';
import { computeCardRadar, getActiveMsiForMonth } from '../utils/creditRadar';
import { formatShortDate, getMonthKey } from '../utils/format';

interface CardsViewProps {
  cards: CreditCard[];
  transactions: Transaction[];
  subscriptions: Subscription[];
  customCategories?: CustomCategoryItem[];
  usdToMxnRate: number;
  privacyMode: boolean;
  focusedCardId?: string | null;
  onClearFocusedCard?: () => void;
  onAddCard: (card: Omit<CreditCard, 'id'>, localImageDataUrl?: string | null) => void;
  onUpdateCard: (card: CreditCard, localImageDataUrl?: string | null) => void;
  onDeleteCard: (id: string) => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenImport: () => void;
  onExportCard: (card: CreditCard) => void;
}

export function CardsView({
  cards,
  transactions,
  subscriptions,
  customCategories = [],
  usdToMxnRate,
  privacyMode,
  focusedCardId,
  onClearFocusedCard,
  onAddCard,
  onUpdateCard,
  onDeleteCard,
  onEditTransaction,
  onOpenImport,
  onExportCard,
}: CardsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CreditCard | null>(null);
  const [deletingCard, setDeletingCard] = useState<CreditCard | null>(null);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(() => cards[0]?.id ?? null);

  useEffect(() => {
    if (cards.length === 0) {
      setSelectedCardId(null);
    } else if (!selectedCardId || !cards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(cards[0].id);
    }
  }, [cards, selectedCardId]);

  useEffect(() => {
    if (focusedCardId && cards.some((c) => c.id === focusedCardId)) {
      setSelectedCardId(focusedCardId);
      onClearFocusedCard?.();
    }
  }, [focusedCardId, cards, onClearFocusedCard]);

  const currentMonthKey = getMonthKey(new Date());
  const radar = computeCardRadar(cards, transactions, subscriptions, usdToMxnRate);
  const bestCard = radar.find((r) => r.isBestCardToday) ?? null;
  const activeMsi = getActiveMsiForMonth(transactions, cards, currentMonthKey);

  const totalMonthlyMsi = activeMsi.reduce((sum, item) => sum + item.monthlyAmount, 0);
  const totalRemainingMsi = activeMsi.reduce((sum, item) => sum + item.remainingBalance, 0);

  const selectedMetrics = radar.find((r) => r.card.id === selectedCardId) ?? radar[0] ?? null;

  const selectedCardRecentTx = selectedMetrics
    ? transactions
        .filter((tx) => tx.paymentMethodId === selectedMetrics.card.id)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 4)
    : [];

  const openNewCard = () => {
    setEditingCard(null);
    setFormOpen(true);
  };

  const openEditCard = (card: CreditCard) => {
    setEditingCard(card);
    setFormOpen(true);
  };

  return (
    <div className="space-y-4 tab-enter">
      {/* Best Card to Use Today Highlight */}
      {bestCard && (
        <section
          className="rounded-[22px] p-4"
          style={{
            backgroundColor: 'var(--positive-soft)',
            border: '1px solid rgba(48, 209, 88, 0.28)',
          }}
        >
          <div className="flex items-start gap-3">
            <span
              className="h-10 w-10 rounded-[13px] flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--positive)', color: '#05220D' }}
            >
              <Sparkles size={19} strokeWidth={2.3} />
            </span>
            <div className="min-w-0 flex-1">
              <span
                className="text-[11px] font-bold uppercase tracking-[0.06em]"
                style={{ color: 'var(--positive)' }}
              >
                Mejor tarjeta para usar hoy
              </span>
              <p className="text-[16px] font-bold mt-0.5 truncate">
                {bestCard.card.name}{' '}
                <span className="text-[13px] font-normal" style={{ color: 'var(--text-secondary)' }}>
                  · {bestCard.card.bank}
                </span>
              </p>
              <p className="text-[12.5px] leading-snug mt-1" style={{ color: 'var(--text-secondary)' }}>
                {bestCard.daysSinceCutoff === 0
                  ? 'Corta hoy'
                  : bestCard.daysSinceCutoff === 1
                    ? 'Cortó ayer'
                    : `Cortó hace ${bestCard.daysSinceCutoff} días`}
                {' · '}
                <strong style={{ color: 'var(--text-primary)' }}>
                  {bestCard.financingDaysIfBoughtToday} días
                </strong>{' '}
                sin intereses antes de pagar.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Wallet Header + Import & Add */}
      <div className="space-y-2.5 px-0.5">
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">Apple Wallet</h2>
          <p className="text-[12px] truncate" style={{ color: 'var(--text-secondary)' }}>
            Toca una tarjeta para ver su radar y detalle
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onOpenImport} className="btn-secondary text-[13px]">
            <FileSpreadsheet size={15} style={{ color: 'var(--accent)' }} />
            Importar hoja
          </button>
          <button type="button" onClick={openNewCard} className="btn-primary text-[13px]">
            <Plus size={16} strokeWidth={2.5} />
            Agregar tarjeta
          </button>
        </div>
      </div>

      {/* Apple Pay Wallet Stacked Cards + Expanded Detail */}
      {radar.length === 0 ? (
        <div className="surface-card rounded-[24px] p-8 text-center">
          <CardIcon size={32} className="mx-auto mb-2.5" style={{ color: 'var(--text-tertiary)' }} />
          <p className="text-[15px] font-semibold">Tu Wallet está vacía</p>
          <p className="text-[13px] mt-1" style={{ color: 'var(--text-secondary)' }}>
            Agrega tus tarjetas bancarias para ver tu radar de corte, pago, MSI y suscripciones.
          </p>
          <button type="button" onClick={openNewCard} className="btn-primary mt-4 w-full">
            <Plus size={16} strokeWidth={2.5} />
            Agregar primera tarjeta
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Interactive Stacked Wallet Deck */}
          <div className="relative" role="tablist" aria-label="Tarjetas en Wallet">
            {radar.map((item, idx) => {
              const isSelected = selectedMetrics?.card.id === item.card.id;
              return (
                <div
                  key={item.card.id}
                  style={{
                    marginTop: idx === 0 ? 0 : isSelected ? -18 : -44,
                    zIndex: isSelected ? 20 : idx + 1,
                    position: 'relative',
                  }}
                  className="transition-all duration-300"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setSelectedCardId(item.card.id)}
                    className={`w-full text-left rounded-[22px] transition-transform duration-300 cursor-pointer ${
                      isSelected ? 'scale-[1.005] my-2' : 'hover:-translate-y-1 active:scale-[0.99]'
                    }`}
                  >
                    <WalletCardFace
                      card={item.card}
                      isBestToday={item.isBestCardToday}
                      privacyMode={privacyMode}
                      compact={!isSelected}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Expanded Detail Panel for Active Wallet Card */}
          {selectedMetrics && (
            <article className="surface-card rounded-[24px] p-4 space-y-4 tab-enter">
              {/* Card Title + Clear Icon+Label Action Grid */}
              <div className="space-y-2.5">
                <div className="min-w-0">
                  <h3 className="text-[16px] font-bold truncate">{selectedMetrics.card.name}</h3>
                  <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                    {selectedMetrics.card.bank}
                    {selectedMetrics.card.nickname ? ` · ${selectedMetrics.card.nickname}` : ''}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onExportCard(selectedMetrics.card)}
                    className="btn-secondary text-[12.5px] px-2.5"
                  >
                    <CalendarPlus size={15} style={{ color: 'var(--accent)' }} />
                    Exportar calendario
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateCard({
                        ...selectedMetrics.card,
                        hideLast4: !selectedMetrics.card.hideLast4,
                      })
                    }
                    className="btn-secondary text-[12.5px] px-2.5"
                  >
                    {selectedMetrics.card.hideLast4 ? <Eye size={15} /> : <EyeOff size={15} />}
                    {selectedMetrics.card.hideLast4 ? 'Mostrar dígitos' : 'Ocultar dígitos'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditCard(selectedMetrics.card)}
                    className="btn-secondary text-[12.5px] px-2.5"
                  >
                    <Pencil size={14} style={{ color: 'var(--accent)' }} />
                    Editar tarjeta
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeletingCard(selectedMetrics.card)}
                    className="btn-destructive text-[12.5px] px-2.5"
                  >
                    <Trash2 size={14} />
                    Eliminar
                  </button>
                </div>
              </div>

              {/* Cutoff & Due Countdown Pills */}
              <div className="grid grid-cols-2 gap-2.5">
                <div
                  className="rounded-[14px] px-3 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-card-subtle)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <span
                    className="text-[10.5px] font-semibold uppercase tracking-[0.04em] block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Próximo corte (día {selectedMetrics.card.cutoffDay})
                  </span>
                  <span className="text-[14px] font-bold tabular-nums mt-0.5 block">
                    {selectedMetrics.daysUntilCutoff === 0
                      ? 'Corta hoy'
                      : selectedMetrics.daysUntilCutoff === 1
                        ? 'En 1 día'
                        : `En ${selectedMetrics.daysUntilCutoff} días`}
                  </span>
                </div>
                <div
                  className="rounded-[14px] px-3 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-card-subtle)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <span
                    className="text-[10.5px] font-semibold uppercase tracking-[0.04em] block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Límite pago (día {selectedMetrics.card.paymentDueDay})
                  </span>
                  <span className="text-[14px] font-bold tabular-nums mt-0.5 block">
                    {selectedMetrics.daysUntilPayment === 0
                      ? 'Vence hoy'
                      : selectedMetrics.daysUntilPayment === 1
                        ? 'Vence mañana'
                        : `En ${selectedMetrics.daysUntilPayment} días`}
                  </span>
                </div>
              </div>

              {/* Credit Line Utilization Bar */}
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <span
                      className="text-[11px] font-medium"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Uso de línea de crédito
                    </span>
                    <p className="text-[17px] font-bold tracking-[-0.02em]">
                      <Money amount={selectedMetrics.totalUsedCredit} privacyMode={privacyMode} />{' '}
                      <span
                        className="text-[12px] font-normal"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        de <Money amount={selectedMetrics.card.limit} privacyMode={privacyMode} />
                      </span>
                    </p>
                  </div>
                  <span
                    className="text-[12px] font-bold tabular-nums px-2 py-0.5 rounded-full"
                    style={{
                      backgroundColor:
                        selectedMetrics.utilizationPercent >= 80
                          ? 'var(--danger-soft)'
                          : selectedMetrics.utilizationPercent >= 50
                            ? 'var(--warning-soft)'
                            : 'var(--accent-soft)',
                      color:
                        selectedMetrics.utilizationPercent >= 80
                          ? 'var(--danger)'
                          : selectedMetrics.utilizationPercent >= 50
                            ? 'var(--warning)'
                            : 'var(--accent)',
                    }}
                  >
                    {Math.round(selectedMetrics.utilizationPercent)}%
                  </span>
                </div>

                <div
                  className="h-2.5 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-grouped)' }}
                  role="progressbar"
                  aria-valuenow={Math.round(selectedMetrics.utilizationPercent)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Uso de crédito de ${selectedMetrics.card.name}`}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(100, selectedMetrics.utilizationPercent)}%`,
                      backgroundColor:
                        selectedMetrics.utilizationPercent >= 80
                          ? 'var(--danger)'
                          : selectedMetrics.utilizationPercent >= 50
                            ? 'var(--warning)'
                            : 'var(--accent)',
                    }}
                  />
                </div>

                <div
                  className="grid grid-cols-4 gap-1.5 pt-2 text-[10.5px]"
                  style={{ borderTop: '1px solid var(--border-hairline)' }}
                >
                  <div>
                    <span style={{ color: 'var(--text-tertiary)' }} className="block">
                      Mes
                    </span>
                    <Money
                      amount={selectedMetrics.currentCycleSpend}
                      privacyMode={privacyMode}
                      className="font-semibold text-[11.5px] mt-0.5"
                    />
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-tertiary)' }} className="block">
                      MSI
                    </span>
                    <Money
                      amount={selectedMetrics.remainingMsiBalance}
                      privacyMode={privacyMode}
                      className="font-semibold text-[11.5px] mt-0.5"
                    />
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-tertiary)' }} className="block">
                      Fijos
                    </span>
                    <Money
                      amount={selectedMetrics.monthlySubscriptionsDue}
                      privacyMode={privacyMode}
                      className="font-semibold text-[11.5px] mt-0.5"
                    />
                  </div>
                  <div className="text-right">
                    <span style={{ color: 'var(--text-tertiary)' }} className="block">
                      Disponible
                    </span>
                    <Money
                      amount={selectedMetrics.availableCredit}
                      privacyMode={privacyMode}
                      className="font-semibold text-[11.5px] mt-0.5 text-[var(--positive)]"
                    />
                  </div>
                </div>
              </div>

              {/* Recent Movements on Selected Card */}
              {selectedCardRecentTx.length > 0 && (
                <div
                  className="pt-3 space-y-1.5"
                  style={{ borderTop: '1px solid var(--border-hairline)' }}
                >
                  <span
                    className="text-[11px] font-semibold uppercase tracking-[0.04em] block"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Movimientos recientes en esta tarjeta
                  </span>
                  <ul className="hairline-list">
                    {selectedCardRecentTx.map((tx) => (
                      <li key={tx.id}>
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          className="w-full flex items-center gap-2.5 py-2 text-left active:opacity-75 cursor-pointer"
                        >
                          <CategoryIcon
                            category={tx.category}
                            size="sm"
                            customCategories={customCategories}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-[12.5px] font-semibold truncate">{tx.description}</p>
                            <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                              {formatShortDate(tx.date)}
                              {tx.isMsi && tx.msiMonths ? ` · ${tx.msiMonths} MSI` : ''}
                            </p>
                          </div>
                          <Money
                            amount={-tx.amount}
                            privacyMode={privacyMode}
                            showSign
                            className="text-[12.5px] font-semibold tabular-nums shrink-0"
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </article>
          )}
        </div>
      )}

      {/* Active MSI Purchases Section */}
      <section className="surface-card rounded-[24px] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5">
              <Layers size={16} style={{ color: 'var(--accent)' }} />
              <h2 className="text-[16px] font-semibold tracking-[-0.01em]">
                Compras a MSI activas
              </h2>
            </div>
            <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {activeMsi.length} {activeMsi.length === 1 ? 'plan activo' : 'planes activos'} este mes
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[11px] block" style={{ color: 'var(--text-secondary)' }}>
              Compromiso mensual
            </span>
            <p
              className="text-[17px] font-bold tracking-[-0.02em] tabular-nums"
              style={{ color: 'var(--accent)' }}
            >
              <Money amount={totalMonthlyMsi} privacyMode={privacyMode} />
              <span className="text-[11px] font-medium">/mes</span>
            </p>
          </div>
        </div>

        {activeMsi.length === 0 ? (
          <div className="py-4 text-center">
            <CalendarClock
              size={22}
              className="mx-auto mb-1.5"
              style={{ color: 'var(--text-tertiary)' }}
            />
            <p className="text-[13px]" style={{ color: 'var(--text-secondary)' }}>
              No tienes compras activas a Meses Sin Intereses.
            </p>
          </div>
        ) : (
          <>
            <div
              className="hairline-list"
              style={{ borderTop: '1px solid var(--border-hairline)' }}
            >
              {activeMsi.map((msi) => {
                const progressPct = Math.min(
                  100,
                  Math.round((msi.currentInstallment / msi.totalInstallments) * 100)
                );
                const tpl = msi.card
                  ? resolveCardTemplate(msi.card.bankTemplateId, msi.card.bank)
                  : null;

                return (
                  <button
                    key={msi.transaction.id}
                    type="button"
                    onClick={() => onEditTransaction(msi.transaction)}
                    className="w-full text-left py-3.5 transition-opacity active:opacity-75 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold truncate">
                          {msi.transaction.description}
                        </p>
                        <div
                          className="flex items-center gap-1.5 text-[12px] mt-0.5"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: tpl?.swatch ?? '#0A84FF' }}
                          />
                          <span className="truncate">{msi.card?.name ?? 'Tarjeta'}</span>
                          <span>·</span>
                          <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                            Mes {msi.currentInstallment} de {msi.totalInstallments}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[14px] font-bold tabular-nums">
                          <Money amount={msi.monthlyAmount} privacyMode={privacyMode} />
                          <span
                            className="text-[11px] font-normal"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            /mes
                          </span>
                        </p>
                        <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-tertiary)' }}>
                          Restan <Money amount={msi.remainingBalance} privacyMode={privacyMode} />
                        </p>
                      </div>
                    </div>

                    <div
                      className="mt-2.5 h-1.5 w-full rounded-full overflow-hidden"
                      style={{ backgroundColor: 'var(--bg-grouped)' }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${progressPct}%`,
                          backgroundColor: 'var(--accent)',
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              className="flex items-center justify-between pt-3 text-[12.5px]"
              style={{ borderTop: '1px solid var(--border-hairline)' }}
            >
              <span style={{ color: 'var(--text-secondary)' }}>Saldo total pendiente en MSI</span>
              <Money
                amount={totalRemainingMsi}
                privacyMode={privacyMode}
                className="font-bold tabular-nums text-[var(--text-primary)]"
              />
            </div>
          </>
        )}
      </section>

      <CardFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingCard={editingCard}
        onSave={(data, existingId, localImageDataUrl) => {
          if (existingId) onUpdateCard({ ...data, id: existingId }, localImageDataUrl);
          else onAddCard(data, localImageDataUrl);
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingCard)}
        title="Eliminar tarjeta"
        message={
          deletingCard
            ? `¿Eliminar "${deletingCard.name}"? Sus movimientos y suscripciones se conservarán como Débito.`
            : ''
        }
        confirmLabel="Eliminar"
        destructive
        onCancel={() => setDeletingCard(null)}
        onConfirm={() => {
          if (deletingCard) onDeleteCard(deletingCard.id);
          setDeletingCard(null);
        }}
      />
    </div>
  );
}
