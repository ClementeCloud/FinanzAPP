import {
  ArrowLeftRight,
  Bell,
  CreditCard as CreditCardIcon,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  LayoutGrid,
  LogIn,
  Plus,
  Settings,
  Target,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CardDeferMsiModal } from './components/CardDeferMsiModal';
import { NotificationCenterModal } from './components/NotificationCenterModal';
import { QuickEntryModal, type QuickEntryPreset } from './components/QuickEntryModal';
import { RemindersModal } from './components/RemindersModal';
import { SettingsModal } from './components/SettingsModal';
import {
  SpreadsheetImportModal,
  type ImportTargetMode,
} from './components/SpreadsheetImportModal';
import {
  detectPriceIncreases,
  fetchStreamingCatalog,
  loadCachedCatalog,
  loadRemoteCatalogUrl,
  saveRemoteCatalogUrl,
  simulateCatalogPriceIncrease,
  type PriceIncreaseAlert,
} from './lib/catalogSync';
import { getUsdToMxnRate, loadCachedUsdToMxnRate } from './lib/exchangeRate';
import { getStandaloneBrowserUrl } from './lib/firebase';
import { useFinanceStore, type DeferClosedCycleToMsiParams } from './store/useFinanceStore';
import type {
  CreditCard,
  StreamingCatalog,
  Subscription,
  TabId,
  Transaction,
} from './types/finance';
import {
  computeAllCardBanking,
  computeMonthlyAvailableIncome,
  formatCycleDateShort,
  getCycleKeyForDate,
  getRecentSubscriptionCharges,
  type CardBankingSummary,
  type CardBillingCycleSummary,
} from './utils/cardBilling';
import {
  getExpiringTrials,
  getNextDayOccurrence,
  getSubscriptionGrossMonthlyMxn,
  getSubscriptionSchedule,
} from './utils/creditRadar';
import { formatMXN, parseISODate, toISODate } from './utils/format';
import {
  downloadIcsFile,
  generateAllRemindersIcs,
  generateCardIcs,
  generateSubscriptionIcs,
  generateTrialCancelIcs,
  loadReminderPreferences,
  markCalendarUidsExported,
  saveReminderPreferences,
  shareIcsFile,
  slugifyFilename,
  type ReminderPreferences,
} from './utils/icsGenerator';
import type { ParsedWorkbook } from './utils/spreadsheetImport';
import { BudgetsView, type BudgetsSubView } from './views/BudgetsView';
import { CardsView } from './views/CardsView';
import { MovementsView } from './views/MovementsView';
import { OverviewView } from './views/OverviewView';

const TAB_ITEMS: { id: TabId; label: string; headerTitle: string; Icon: typeof LayoutGrid }[] = [
  { id: 'resumen', label: 'Resumen', headerTitle: 'Money', Icon: LayoutGrid },
  { id: 'movimientos', label: 'Movimientos', headerTitle: 'Movimientos', Icon: ArrowLeftRight },
  { id: 'tarjetas', label: 'Tarjetas', headerTitle: 'Tarjetas', Icon: CreditCardIcon },
  { id: 'presupuestos', label: 'Presupuestos', headerTitle: 'Presupuestos', Icon: Target },
];

export default function App() {
  const {
    state,
    user,
    authLoading,
    cloudReady,
    authNotice,
    showOpenInBrowser,
    privacyMode,
    colorScheme,
    appIcon,
    signIn,
    signOut,
    setColorScheme,
    setAppIcon,
    togglePrivacyMode,
    addTransaction,
    addPreviewTransaction,
    addTransactionsBulk,
    updateTransaction,
    deleteTransaction,
    restoreTransaction,
    convertTransactionToMsi,
    advanceMsiInstallment,
    liquidateMsiPlan,
    addCard,
    updateCard,
    deleteCard,
    upsertCardsWithStatements,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    restoreSubscription,
    saveBudgetItem,
    deleteBudgetItem,
    restoreBudgetItem,
    saveCardStatement,
    recordCardStatementPayment,
    markCardStatementStatus,
    deleteCardStatement,
    deferClosedCycleToMsi,
    undoDeferClosedCycleToMsi,
    importState,
    loadSeedData,
    resetAllData,
  } = useFinanceStore();

  const [activeTab, setActiveTab] = useState<TabId>('resumen');
  const [budgetsSegment, setBudgetsSegment] = useState<BudgetsSubView>('presupuestos');
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [focusedSubscriptionId, setFocusedSubscriptionId] = useState<string | null>(null);
  const [focusedBudgetId, setFocusedBudgetId] = useState<string | null>(null);
  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [quickEntryPreset, setQuickEntryPreset] = useState<QuickEntryPreset | null>(null);
  const [deferTarget, setDeferTarget] = useState<{
    cardId: string;
    cycleKey: string;
    existingTransaction?: Transaction | null;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importTarget, setImportTarget] = useState<ImportTargetMode>('transactions');
  const [importInitialWorkbook, setImportInitialWorkbook] = useState<ParsedWorkbook | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<{ message: string; onUndo: () => void } | null>(
    null
  );

  const [reminderPrefs, setReminderPrefs] = useState<ReminderPreferences>(loadReminderPreferences);

  // Mexico Streaming Catalog + Remote URL + USD->MXN Exchange Rate
  const [catalog, setCatalog] = useState<StreamingCatalog | null>(loadCachedCatalog);
  const [remoteCatalogUrl, setRemoteCatalogUrl] = useState<string>(loadRemoteCatalogUrl);
  const [usdToMxnRate, setUsdToMxnRate] = useState<number>(() => loadCachedUsdToMxnRate().rate);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  // Load local/remote catalog on startup + live 24h-cached USD->MXN exchange rate
  useEffect(() => {
    let cancelled = false;
    void fetchStreamingCatalog(remoteCatalogUrl || undefined)
      .then((fresh) => {
        if (!cancelled) setCatalog(fresh);
      })
      .catch(() => {
        if (!cancelled && remoteCatalogUrl) {
          void fetchStreamingCatalog()
            .then((local) => {
              if (!cancelled) setCatalog(local);
            })
            .catch(() => {});
        }
      });

    void getUsdToMxnRate().then((info) => {
      if (!cancelled) setUsdToMxnRate(info.rate);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    if (!undoToast) return;
    const id = window.setTimeout(() => setUndoToast(null), 6000);
    return () => window.clearTimeout(id);
  }, [undoToast]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeTab]);

  // SINGLE SOURCE OF TRUTH for all credit cards across Overview, Cards, and Notifications
  const allCardBanking = useMemo(
    () =>
      computeAllCardBanking(
        state.cards,
        state.transactions,
        state.cardStatements,
        state.subscriptions,
        state.budgetItems,
        usdToMxnRate
      ),
    [
      state.cards,
      state.transactions,
      state.cardStatements,
      state.subscriptions,
      state.budgetItems,
      usdToMxnRate,
    ]
  );

  // Real free monthly income margin (strictly gates optional Bureau tip)
  const monthlyAvailableIncome = useMemo(
    () =>
      computeMonthlyAvailableIncome(
        state.transactions,
        state.subscriptions,
        state.budgetItems,
        allCardBanking,
        usdToMxnRate
      ),
    [state.transactions, state.subscriptions, state.budgetItems, allCardBanking, usdToMxnRate]
  );

  // Derived alerts for Subscriptions & Notification Center
  const priceAlerts = useMemo(
    () => detectPriceIncreases(state.subscriptions, catalog, usdToMxnRate),
    [state.subscriptions, catalog, usdToMxnRate]
  );

  const upcomingSubs = useMemo(
    () =>
      getSubscriptionSchedule(state.subscriptions, usdToMxnRate).filter(
        (item) => item.daysUntilCharge <= 7
      ),
    [state.subscriptions, usdToMxnRate]
  );

  const expiringTrials = useMemo(
    () => getExpiringTrials(state.subscriptions, 7),
    [state.subscriptions]
  );

  const recentSubscriptionCharges = useMemo(
    () => getRecentSubscriptionCharges(state.subscriptions, state.cards, usdToMxnRate),
    [state.subscriptions, state.cards, usdToMxnRate]
  );

  // Derived strictly from `allCardBanking` so pending amounts, days & status match 100% everywhere
  const upcomingCardDues = useMemo(
    () =>
      allCardBanking
        .filter(
          (b) =>
            b.lastClosedCycle.status === 'pending' &&
            b.lastClosedCycle.remainingToPay > 0 &&
            b.lastClosedCycle.daysUntilDue <= 7
        )
        .sort((a, b) => a.lastClosedCycle.daysUntilDue - b.lastClosedCycle.daysUntilDue),
    [allCardBanking]
  );

  const notificationCount =
    priceAlerts.length +
    recentSubscriptionCharges.length +
    upcomingSubs.length +
    expiringTrials.length +
    upcomingCardDues.length;

  const handleChangeRemoteCatalogUrl = useCallback((url: string) => {
    setRemoteCatalogUrl(url);
    saveRemoteCatalogUrl(url);
  }, []);

  const handleSyncCatalogNow = useCallback(async () => {
    try {
      const [fresh, rateInfo] = await Promise.all([
        fetchStreamingCatalog(remoteCatalogUrl || undefined),
        getUsdToMxnRate(true),
      ]);
      setCatalog(fresh);
      setUsdToMxnRate(rateInfo.rate);
      const detected = detectPriceIncreases(state.subscriptions, fresh, rateInfo.rate);
      if (detected.length > 0) {
        showToast(
          `Catálogo actualizado (v${fresh.version}) · ${detected.length} ${detected.length === 1 ? 'aumento detectado' : 'aumentos detectados'}`
        );
      } else {
        showToast(`Precios sincronizados (v${fresh.version}) · Todo al día`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al sincronizar el catálogo');
    }
  }, [remoteCatalogUrl, state.subscriptions, showToast]);

  const handleSimulatePriceIncrease = useCallback(() => {
    if (!catalog) {
      showToast('Espera a que cargue el catálogo primero');
      return;
    }
    const result = simulateCatalogPriceIncrease(catalog, state.subscriptions);
    if (!result) {
      showToast('Agrega al menos una suscripción del catálogo para simular un aumento');
      return;
    }
    setCatalog(result.updatedCatalog);
    showToast(`Aumento simulado en ${result.affectedLabel} · Revisa el aviso`);
  }, [catalog, state.subscriptions, showToast]);

  const handleAcceptNewPrice = useCallback(
    async (alert: PriceIncreaseAlert) => {
      const sub = alert.subscription;
      const nextHistory = [
        ...(sub.priceHistory ?? []),
        {
          price: sub.amount,
          currency: sub.currency ?? 'MXN',
          changedAt: toISODate(new Date()),
        },
      ].slice(-5);
      const ok = await updateSubscription({
        ...sub,
        amount: alert.newPrice,
        priceHistory: nextHistory,
        ignoredCatalogPrice: undefined,
      });
      if (ok) showToast(`Precio de ${sub.name} actualizado y guardado en historial`);
    },
    [updateSubscription, showToast]
  );

  const handleKeepCurrentPrice = useCallback(
    async (alert: PriceIncreaseAlert) => {
      const ok = await updateSubscription({
        ...alert.subscription,
        ignoredCatalogPrice: alert.newPrice,
      });
      if (ok) showToast(`Manteniendo tu tarifa actual en ${alert.subscription.name}`);
    },
    [updateSubscription, showToast]
  );

  const handleMarkForCancel = useCallback(
    async (alert: PriceIncreaseAlert) => {
      const ok = await updateSubscription({
        ...alert.subscription,
        markedForCancel: true,
        ignoredCatalogPrice: alert.newPrice,
      });
      if (ok) showToast(`${alert.subscription.name} marcada para cancelar`);
    },
    [updateSubscription, showToast]
  );

  const handleUpdateReminderPrefs = useCallback((next: ReminderPreferences) => {
    setReminderPrefs(next);
    saveReminderPreferences(next);
  }, []);

  const handleExportAllCalendar = useCallback(() => {
    const bundle = generateAllRemindersIcs(
      state.cards,
      state.transactions,
      state.subscriptions,
      reminderPrefs,
      usdToMxnRate
    );
    if (bundle.eventCount === 0) {
      showToast('Activa al menos una categoría o agrega tarjetas/suscripciones');
      return;
    }
    downloadIcsFile(bundle.content, 'money-recordatorios.ics');
    markCalendarUidsExported(bundle.uids);
    showToast(
      `Exportados ${bundle.eventCount} eventos · Toca "Agregar todos" al abrir Calendario en tu iPhone`
    );
  }, [state.cards, state.transactions, state.subscriptions, reminderPrefs, usdToMxnRate, showToast]);

  const handleShareAllCalendar = useCallback(async () => {
    const bundle = generateAllRemindersIcs(
      state.cards,
      state.transactions,
      state.subscriptions,
      reminderPrefs,
      usdToMxnRate
    );
    if (bundle.eventCount === 0) {
      showToast('No hay eventos activos para compartir');
      return;
    }
    const result = await shareIcsFile(
      bundle.content,
      'money-recordatorios.ics',
      'Recordatorios · Money'
    );
    if (result === 'shared') {
      markCalendarUidsExported(bundle.uids);
      showToast('Listo · Toca "Agregar todos" cuando se abra Calendario en tu iPhone');
    } else if (result === 'unsupported') {
      downloadIcsFile(bundle.content, 'money-recordatorios.ics');
      markCalendarUidsExported(bundle.uids);
      showToast('Archivo .ics descargado · Toca "Agregar todos" al abrir Calendario');
    }
  }, [state.cards, state.transactions, state.subscriptions, reminderPrefs, usdToMxnRate, showToast]);

  const handleExportCard = useCallback(
    (card: CreditCard, dueOnly = false) => {
      const bundle = generateCardIcs(
        card,
        state.transactions,
        state.subscriptions,
        reminderPrefs,
        { dueOnly, usdToMxnRate }
      );
      downloadIcsFile(bundle.content, `tarjeta-${slugifyFilename(card.name)}.ics`);
      markCalendarUidsExported(bundle.uids);
      showToast(
        `${card.name} exportada · Toca "Agregar todos" cuando se abra Calendario en tu iPhone`
      );
    },
    [state.transactions, state.subscriptions, reminderPrefs, usdToMxnRate, showToast]
  );

  const handleExportSubscription = useCallback(
    (sub: Subscription) => {
      const bundle = generateSubscriptionIcs(sub, state.cards, reminderPrefs);
      downloadIcsFile(bundle.content, `suscripcion-${slugifyFilename(sub.name)}.ics`);
      markCalendarUidsExported(bundle.uids);
      showToast(`${sub.name} exportada · Toca "Agregar todos" cuando se abra Calendario en tu iPhone`);
    },
    [state.cards, reminderPrefs, showToast]
  );

  const handleExportTrialReminder = useCallback(
    (sub: Subscription) => {
      const bundle = generateTrialCancelIcs(sub, reminderPrefs);
      downloadIcsFile(bundle.content, `cancelar-prueba-${slugifyFilename(sub.name)}.ics`);
      markCalendarUidsExported(bundle.uids);
      showToast(
        `Aviso 48h antes para ${sub.name} listo · Toca "Agregar todos" en Calendario iPhone`
      );
    },
    [reminderPrefs, showToast]
  );

  const currentTabMeta = TAB_ITEMS.find((t) => t.id === activeTab) ?? TAB_ITEMS[0];

  const openNewTransaction = () => {
    setEditingTx(null);
    setQuickEntryPreset(null);
    setQuickEntryOpen(true);
  };

  const openNewMsiForCard = (cardId: string) => {
    setEditingTx(null);
    setQuickEntryPreset({ paymentMethodId: cardId, isMsi: true });
    setQuickEntryOpen(true);
  };

  const openEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setQuickEntryPreset(null);
    setQuickEntryOpen(true);
  };

  const activeDeferBanking = useMemo(
    () => (deferTarget ? allCardBanking.find((b) => b.card.id === deferTarget.cardId) ?? null : null),
    [deferTarget, allCardBanking]
  );

  const activeDeferCycle = useMemo(
    () =>
      activeDeferBanking && deferTarget
        ? activeDeferBanking.history.find((h) => h.cycleKey === deferTarget.cycleKey) ?? null
        : null,
    [activeDeferBanking, deferTarget]
  );

  const openDeferClosedCycle = useCallback(
    (
      cardBanking: CardBankingSummary,
      cycle: CardBillingCycleSummary,
      existingTransaction?: Transaction
    ) => {
      setDeferTarget({
        cardId: cardBanking.card.id,
        cycleKey: cycle.cycleKey,
        existingTransaction: existingTransaction ?? null,
      });
    },
    []
  );

  const handleConfirmDeferClosedCycle = useCallback(
    async (params: DeferClosedCycleToMsiParams) => {
      const res = await deferClosedCycleToMsi(params);
      if (!res.ok || !res.preview) {
        showToast('No se pudo diferir el corte a MSI');
        return;
      }
      const nextRem = res.preview.nextRemainingToPay;
      const summaryMsg =
        nextRem <= 0.005
          ? `Diferido a ${res.preview.msiMonths} MSI · Corte queda en $0.00`
          : `Diferido a ${res.preview.msiMonths} MSI · Corte baja a ${formatMXN(nextRem)}`;
      if (res.undoPayload) {
        const undoPayload = res.undoPayload;
        setToast(null);
        setUndoToast({
          message: summaryMsg,
          onUndo: () => {
            void undoDeferClosedCycleToMsi(undoPayload).then((ok) => {
              if (ok) showToast('Diferimiento deshecho · Corte restaurado');
            });
          },
        });
      } else {
        showToast(summaryMsg);
      }
    },
    [deferClosedCycleToMsi, undoDeferClosedCycleToMsi, showToast]
  );

  const openDeferTransactionToMsi = (tx: Transaction) => {
    if (tx.type === 'expense' && tx.paymentMethodId !== 'debit' && !tx.isMsi) {
      const cardBanking = allCardBanking.find((b) => b.card.id === tx.paymentMethodId);
      if (cardBanking) {
        const txCycleKey = getCycleKeyForDate(parseISODate(tx.date), cardBanking.card.cutoffDay);
        if (txCycleKey < cardBanking.openCycle.cycleKey) {
          const closedCycle = cardBanking.history.find((c) => c.cycleKey === txCycleKey);
          if (closedCycle && (closedCycle.status === 'pending' || Boolean(closedCycle.statement))) {
            openDeferClosedCycle(cardBanking, closedCycle, tx);
            return;
          }
        }
      }
    }
    setEditingTx(tx);
    setQuickEntryPreset({ paymentMethodId: tx.paymentMethodId, isMsi: true, deferMode: true });
    setQuickEntryOpen(true);
  };

  const openSpreadsheetImport = (
    target: ImportTargetMode = 'transactions',
    initialWorkbook: ParsedWorkbook | null = null
  ) => {
    setImportTarget(target);
    setImportInitialWorkbook(initialWorkbook);
    setImportOpen(true);
  };

  const handleDeleteTransactionWithUndo = (id: string) => {
    const txs = state.transactions;
    const index = txs.findIndex((t) => t.id === id);
    const removed = index >= 0 ? txs[index] : null;
    void deleteTransaction(id);
    if (removed) {
      setToast(null);
      setUndoToast({
        message: `${removed.description} eliminado`,
        onUndo: () => {
          void restoreTransaction(removed, index);
        },
      });
    }
  };

  const handleDeleteSubscriptionWithUndo = (id: string) => {
    const subs = state.subscriptions;
    const index = subs.findIndex((s) => s.id === id);
    const removed = index >= 0 ? subs[index] : null;
    void deleteSubscription(id);
    if (removed) {
      setToast(null);
      setUndoToast({
        message: `${removed.name} eliminada`,
        onUndo: () => {
          void restoreSubscription(removed, index);
        },
      });
    }
  };

  const isNewEmptyAccount =
    Boolean(user) &&
    cloudReady &&
    state.transactions.length === 0 &&
    state.cards.length === 0 &&
    state.subscriptions.length === 0;

  return (
    <div className="ios-shell flex flex-col">
      {/* Sticky Minimalist Apple Header with compact '+' button */}
      <header
        className="sticky top-0 z-30 ios-frosted safe-top-header px-4 pb-3"
        style={{ borderBottom: '1px solid var(--border-hairline)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={`/icon-${appIcon}.svg`}
              alt="Money"
              className="h-9 w-9 rounded-[10px] shrink-0 shadow-sm"
            />
            <div className="min-w-0">
              <h1 className="text-[21px] font-bold tracking-[-0.03em] leading-tight truncate">
                {currentTabMeta.headerTitle}
              </h1>
              {activeTab === 'resumen' && (
                <p
                  className="text-[11px] font-medium truncate"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {user ? 'Cuenta sincronizada · MXN' : 'Finanzas personales · MXN'}
                </p>
              )}
            </div>
          </div>

          {/* Clean Header Actions: + Quick Entry, Bell, Privacy, Settings */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={openNewTransaction}
              aria-label="Registrar movimiento"
              className="h-8 w-8 rounded-full text-white inline-flex items-center justify-center mr-0.5 transition-transform active:scale-90 cursor-pointer shadow-sm"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus size={18} strokeWidth={2.6} />
            </button>

            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label={
                notificationCount > 0
                  ? `Abrir notificaciones (${notificationCount} avisos)`
                  : 'Abrir notificaciones'
              }
              className="header-icon-btn"
              style={{
                color: notificationCount > 0 ? 'var(--text-primary)' : 'var(--text-secondary)',
              }}
            >
              <Bell size={19} strokeWidth={1.85} />
              {notificationCount > 0 && (
                <span
                  className="absolute top-0.5 right-0.5 min-w-[15px] h-[15px] px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center tabular-nums"
                  style={{ backgroundColor: 'var(--danger)' }}
                >
                  {notificationCount > 9 ? '9+' : notificationCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={togglePrivacyMode}
              aria-pressed={privacyMode}
              aria-label={privacyMode ? 'Desactivar modo privacidad' : 'Activar modo privacidad'}
              className="header-icon-btn"
              style={{
                color: privacyMode ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              {privacyMode ? (
                <EyeOff size={19} strokeWidth={1.85} />
              ) : (
                <Eye size={19} strokeWidth={1.85} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Abrir ajustes"
              className="header-icon-btn"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Settings size={19} strokeWidth={1.85} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content (clean bottom spacing without floating FAB) */}
      <main className="flex-1 px-4 pt-4 pb-24 space-y-4">
        {/* Non-blocking Preview Sign-In Banner (shown only when signed out) */}
        {!authLoading && !user && (
          <section
            className="surface-card rounded-[18px] p-3.5 flex flex-col gap-2.5"
            aria-label="Sincronización de cuenta"
          >
            <div className="flex items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold">Vista previa interactiva</p>
                <p className="text-[11.5px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  Inicia sesión con Google para guardar y sincronizar tus finanzas.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await signIn();
                  if (ok) showToast('Sesión iniciada con Google');
                }}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-semibold text-white shrink-0 transition-transform active:scale-95 cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <LogIn size={13} />
                Entrar
              </button>
            </div>

            {authNotice && (
              <p
                role="alert"
                className="text-[12px] px-2.5 py-1.5 rounded-[10px]"
                style={{ backgroundColor: 'var(--warning-soft)', color: 'var(--warning)' }}
              >
                {authNotice}
              </p>
            )}

            {showOpenInBrowser && (
              <a
                href={getStandaloneBrowserUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-[11px] py-2 text-[12px] font-semibold"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <ExternalLink size={13} />
                Open in Browser to Sign In
              </a>
            )}
          </section>
        )}

        {/* Helpful first-time empty account prompt when signed in with 0 records */}
        {isNewEmptyAccount && (
          <section className="surface-card rounded-[18px] p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold">Tu cuenta está lista</p>
              <p className="text-[12px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Registra tu primer movimiento con + arriba o carga datos de ejemplo en MXN.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const ok = await loadSeedData();
                if (ok) showToast('Datos de ejemplo MXN cargados');
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[12px] font-semibold shrink-0 cursor-pointer active:scale-95"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Database size={13} />
              Cargar demo
            </button>
          </section>
        )}

        {activeTab === 'resumen' && (
          <OverviewView
            transactions={state.transactions}
            cards={state.cards}
            banking={allCardBanking}
            subscriptions={state.subscriptions}
            budgetItems={state.budgetItems}
            usdToMxnRate={usdToMxnRate}
            privacyMode={privacyMode}
            onNavigate={(tab) => {
              if (tab === 'presupuestos') setBudgetsSegment('presupuestos');
              setActiveTab(tab);
            }}
            onOpenCard={(cardId) => {
              setFocusedCardId(cardId);
              setActiveTab('tarjetas');
            }}
            onOpenSubscriptions={() => {
              setBudgetsSegment('suscripciones');
              setActiveTab('presupuestos');
            }}
          />
        )}

        {activeTab === 'movimientos' && (
          <MovementsView
            transactions={state.transactions}
            cards={state.cards}
            customCategories={state.customCategories}
            privacyMode={privacyMode}
            onEditTransaction={openEditTransaction}
            onDeferTransactionToMsi={openDeferTransactionToMsi}
            onDeleteTransaction={handleDeleteTransactionWithUndo}
            onOpenImport={() => openSpreadsheetImport('transactions')}
          />
        )}

        {activeTab === 'tarjetas' && (
          <CardsView
            cards={state.cards}
            banking={allCardBanking}
            monthlyAvailableIncome={monthlyAvailableIncome}
            customCategories={state.customCategories}
            privacyMode={privacyMode}
            focusedCardId={focusedCardId}
            onClearFocusedCard={() => setFocusedCardId(null)}
            onAddCard={async (card, localImageDataUrl) => {
              const ok = await addCard(card, localImageDataUrl);
              if (ok) showToast('Tarjeta agregada');
            }}
            onUpdateCard={async (card, localImageDataUrl) => {
              const ok = await updateCard(card, localImageDataUrl);
              if (ok) showToast('Tarjeta actualizada');
            }}
            onDeleteCard={async (id) => {
              const ok = await deleteCard(id);
              if (ok) showToast('Tarjeta eliminada');
            }}
            onSaveCardStatement={(payload) => {
              saveCardStatement(payload);
              showToast('Estado de cuenta guardado');
            }}
            onRecordCardPayment={async (params) => {
              const res = recordCardStatementPayment(params);
              if (res.amountPaidNow > 0) {
                const cardName =
                  state.cards.find((c) => c.id === params.cardId)?.name ?? 'Tarjeta';
                const cutoffLabel = formatCycleDateShort(parseISODate(params.cutoffDate));
                const paymentTx: Omit<Transaction, 'id'> = {
                  type: 'expense',
                  amount: res.amountPaidNow,
                  description: `Pago ${cardName} · Corte ${cutoffLabel}`.slice(0, 100),
                  category: 'Pago de tarjeta',
                  date: toISODate(new Date()),
                  paymentMethodId: 'debit',
                };
                if (user) {
                  await addTransaction(paymentTx);
                } else {
                  addPreviewTransaction(paymentTx);
                }
              }
              if (res.statement.status === 'paid') {
                const msiMsg =
                  res.advancedMsiCount > 0
                    ? ` · ${res.advancedMsiCount} MSI ${res.advancedMsiCount === 1 ? 'avanzado' : 'avanzados'}${res.settledMsiCount > 0 ? ` (${res.settledMsiCount} liquidado${res.settledMsiCount > 1 ? 's' : ''})` : ''}`
                    : '';
                showToast(`Corte pagado y registrado en Movimientos${msiMsg}`);
              } else {
                showToast('Pago parcial registrado en Movimientos');
              }
            }}
            onMarkCycleStatus={(params) => {
              const res = markCardStatementStatus(params);
              if (params.status === 'paid') {
                const msiMsg =
                  res.advancedMsiCount > 0
                    ? ` · ${res.advancedMsiCount} MSI ${res.advancedMsiCount === 1 ? 'avanzado' : 'avanzados'}`
                    : '';
                showToast(`Periodo marcado como pagado${msiMsg}`);
              } else {
                showToast('Periodo marcado como pendiente');
              }
            }}
            onDeleteCardStatement={(cardId, cycleKey) => {
              deleteCardStatement(cardId, cycleKey);
              showToast('Estado manual eliminado');
            }}
            onEditTransaction={openEditTransaction}
            onOpenNewMsi={openNewMsiForCard}
            onDeferToMsi={openDeferTransactionToMsi}
            onDeferClosedCycle={openDeferClosedCycle}
            onAdvanceMsi={async (plan) => {
              const res = await advanceMsiInstallment(
                plan.transaction.id,
                plan.paidCount,
                plan.startCycleKey
              );
              if (res.ok) {
                showToast(
                  res.settled
                    ? `${plan.transaction.description} liquidado · Línea liberada`
                    : `Cuota adelantada en ${plan.transaction.description}`
                );
              }
            }}
            onLiquidateMsi={async (tx) => {
              const ok = await liquidateMsiPlan(tx.id);
              if (ok) showToast(`${tx.description} marcado como liquidado`);
            }}
            onEditSubscription={(subscriptionId) => {
              setBudgetsSegment('suscripciones');
              setFocusedSubscriptionId(subscriptionId);
              setActiveTab('presupuestos');
            }}
            onEditFixedBudget={(budgetId) => {
              setBudgetsSegment('presupuestos');
              setFocusedBudgetId(budgetId);
              setActiveTab('presupuestos');
            }}
            onOpenImport={() => openSpreadsheetImport('cards')}
            onExportCard={(card) => handleExportCard(card, false)}
          />
        )}

        {activeTab === 'presupuestos' && (
          <BudgetsView
            transactions={state.transactions}
            cards={state.cards}
            subscriptions={state.subscriptions}
            catalog={catalog}
            usdToMxnRate={usdToMxnRate}
            priceAlerts={priceAlerts}
            budgetItems={state.budgetItems}
            customCategories={state.customCategories}
            privacyMode={privacyMode}
            activeSegment={budgetsSegment}
            onChangeSegment={setBudgetsSegment}
            focusedSubscriptionId={focusedSubscriptionId}
            onClearFocusedSubscription={() => setFocusedSubscriptionId(null)}
            focusedBudgetId={focusedBudgetId}
            onClearFocusedBudget={() => setFocusedBudgetId(null)}
            onSaveBudgetItem={async (payload, existingId) => {
              const ok = await saveBudgetItem(payload, existingId);
              if (ok) {
                const label = payload.type === 'fixed' ? 'Apartado' : 'Presupuesto';
                showToast(
                  existingId
                    ? `${label} de ${payload.category} actualizado`
                    : `${label} de ${payload.category} creado`
                );
              }
            }}
            onDeleteBudgetItem={(id) => {
              const items = state.budgetItems;
              const index = items.findIndex((b) => (b.id ? b.id === id : b.category === id));
              const removed = index >= 0 ? items[index] : null;
              void deleteBudgetItem(id);
              if (removed) {
                setToast(null);
                setUndoToast({
                  message: `Presupuesto de ${removed.category} eliminado`,
                  onUndo: () => {
                    void restoreBudgetItem(removed, index);
                  },
                });
              }
            }}
            onRegisterFixedPayment={async (budget, amount) => {
              const cleanAmount = Math.min(100000000, Math.max(0.01, Math.round(amount * 100) / 100));
              const ok = await addTransaction({
                type: 'expense',
                amount: cleanAmount,
                description: `Pago fijo: ${budget.category}`,
                category: budget.category,
                date: toISODate(new Date()),
                paymentMethodId: budget.paymentMethodId || 'debit',
              });
              if (ok) showToast(`Pago de ${budget.category} registrado`);
              return ok;
            }}
            onAddSubscription={async (sub) => {
              const ok = await addSubscription(sub);
              if (ok) {
                const linkedCard =
                  sub.paymentMethodId !== 'debit'
                    ? state.cards.find((c) => c.id === sub.paymentMethodId)
                    : undefined;
                if (linkedCard) {
                  const monthlyMxn = getSubscriptionGrossMonthlyMxn(
                    { ...sub, id: 'preview' },
                    usdToMxnRate
                  );
                  const nextDate = getNextDayOccurrence(sub.billingDay);
                  showToast(
                    `Se sumará ${formatMXN(monthlyMxn)} a ${linkedCard.name} (próximo cobro: ${formatCycleDateShort(nextDate)})`
                  );
                } else {
                  showToast('Suscripción agregada');
                }
              }
            }}
            onUpdateSubscription={async (sub) => {
              const ok = await updateSubscription(sub);
              if (ok) showToast('Suscripción actualizada');
            }}
            onDeleteSubscription={handleDeleteSubscriptionWithUndo}
            onExportSubscription={handleExportSubscription}
            onExportTrialReminder={handleExportTrialReminder}
            onAcceptNewPrice={handleAcceptNewPrice}
            onKeepCurrentPrice={handleKeepCurrentPrice}
            onMarkForCancel={handleMarkForCancel}
          />
        )}
      </main>

      {/* Subtle Floating Toast */}
      {toast && !undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 z-40 max-w-[360px] text-center px-4 py-2.5 rounded-[18px] text-[12.5px] font-semibold leading-snug shadow-xl pointer-events-none"
          style={{
            bottom: 'calc(84px + env(safe-area-inset-bottom))',
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-canvas)',
          }}
        >
          {toast}
        </div>
      )}

      {/* Undo toast */}
      {undoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed left-1/2 -translate-x-1/2 z-40 w-[calc(100%-32px)] max-w-[380px] flex items-center justify-between gap-3 pl-4 pr-1.5 py-1.5 rounded-[18px] shadow-xl"
          style={{
            bottom: 'calc(84px + env(safe-area-inset-bottom))',
            backgroundColor: 'var(--text-primary)',
            color: 'var(--bg-canvas)',
          }}
        >
          <span className="text-[12.5px] font-semibold leading-snug min-w-0 line-clamp-2">
            {undoToast.message}
          </span>
          <button
            type="button"
            onClick={() => {
              const action = undoToast.onUndo;
              setUndoToast(null);
              action();
            }}
            className="shrink-0 min-h-[44px] px-4 rounded-[14px] text-[13px] font-bold cursor-pointer"
            style={{ color: '#60A5FA' }}
          >
            Deshacer
          </button>
        </div>
      )}

      {/* Fixed iOS Frosted Tab Bar respecting safe-area-inset-bottom */}
      <nav
        aria-label="Navegación principal"
        className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[430px] z-30 ios-frosted safe-bottom-nav pt-2 px-2"
        style={{ borderTop: '1px solid var(--border-hairline)' }}
      >
        <ul className="grid grid-cols-4 items-center">
          {TAB_ITEMS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => setActiveTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className="w-full flex flex-col items-center justify-center gap-1 py-1 transition-all active:scale-95 cursor-pointer"
                  style={{
                    color: active ? 'var(--accent)' : 'var(--text-tertiary)',
                  }}
                >
                  <Icon size={21} strokeWidth={active ? 2.3 : 1.85} />
                  <span className="text-[10.5px] font-semibold tracking-[0.01em]">{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Modals */}
      <QuickEntryModal
        open={quickEntryOpen}
        onClose={() => {
          setQuickEntryOpen(false);
          setQuickEntryPreset(null);
        }}
        cards={state.cards}
        customCategories={state.customCategories}
        editingTransaction={editingTx}
        preset={quickEntryPreset}
        onSave={async (data, existingId) => {
          // If converting a previously non-MSI expense from a closed cycle with a statement (or pending) to MSI,
          // adjust the closed cycle statement atomically so Pago para no generar intereses updates instantly.
          if (
            existingId &&
            editingTx &&
            !editingTx.isMsi &&
            data.type === 'expense' &&
            data.paymentMethodId !== 'debit' &&
            data.isMsi &&
            data.msiMonths &&
            (data.msiPaidMonths ?? 0) === 0
          ) {
            const cardBanking = allCardBanking.find((b) => b.card.id === data.paymentMethodId);
            if (cardBanking) {
              const txCycleKey = getCycleKeyForDate(
                parseISODate(editingTx.date),
                cardBanking.card.cutoffDay
              );
              if (txCycleKey < cardBanking.openCycle.cycleKey) {
                const closedCycle = cardBanking.history.find((c) => c.cycleKey === txCycleKey);
                if (closedCycle && (closedCycle.status === 'pending' || Boolean(closedCycle.statement))) {
                  const firstInstallmentTiming =
                    data.msiStartCycleKey && data.msiStartCycleKey > txCycleKey
                      ? 'next_cycle'
                      : 'this_cycle';
                  await handleConfirmDeferClosedCycle({
                    cardId: cardBanking.card.id,
                    cycleKey: txCycleKey,
                    amountToDefer: data.amount,
                    description: data.description,
                    category: data.category,
                    msiMonths: data.msiMonths,
                    firstInstallmentTiming,
                    existingTransactionId: existingId,
                    currentCycleAmount: closedCycle.cycleAmount,
                  });
                  return;
                }
              }
            }
          }

          if (existingId && quickEntryPreset?.deferMode && data.isMsi && data.msiMonths) {
            const ok = user
              ? await updateTransaction({ ...data, id: existingId })
              : await convertTransactionToMsi(existingId, {
                  msiMonths: data.msiMonths,
                  msiPaidMonths: data.msiPaidMonths,
                  msiStartCycleKey: data.msiStartCycleKey,
                });
            if (ok) showToast(`Compra diferida a ${data.msiMonths} MSI`);
            return;
          }
          if (existingId && user) {
            const ok = await updateTransaction({ ...data, id: existingId });
            if (ok) showToast('Movimiento actualizado');
          } else {
            const ok = await addTransaction(data);
            if (ok) {
              showToast(
                data.type === 'income'
                  ? 'Ingreso registrado'
                  : data.isMsi
                    ? `Plan de ${data.msiMonths} MSI registrado`
                    : 'Gasto registrado'
              );
            }
          }
        }}
        onDelete={async (id) => {
          const ok = await deleteTransaction(id);
          if (ok) showToast('Movimiento eliminado');
        }}
      />

      <CardDeferMsiModal
        open={Boolean(activeDeferBanking && activeDeferCycle)}
        onClose={() => setDeferTarget(null)}
        cardBanking={activeDeferBanking}
        cycle={activeDeferCycle}
        existingTransaction={deferTarget?.existingTransaction ?? null}
        privacyMode={privacyMode}
        onConfirm={(params) => {
          void handleConfirmDeferClosedCycle(params);
        }}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        state={state}
        user={user}
        showOpenInBrowser={showOpenInBrowser}
        colorScheme={colorScheme}
        appIcon={appIcon}
        catalog={catalog}
        remoteCatalogUrl={remoteCatalogUrl}
        usdToMxnRate={usdToMxnRate}
        onSignIn={signIn}
        onSignOut={signOut}
        onSetColorScheme={setColorScheme}
        onSetAppIcon={setAppIcon}
        onChangeRemoteCatalogUrl={handleChangeRemoteCatalogUrl}
        onSyncCatalogNow={handleSyncCatalogNow}
        onSimulatePriceIncrease={handleSimulatePriceIncrease}
        onOpenSpreadsheetImport={() => openSpreadsheetImport('transactions')}
        onOpenDriveWorkbook={(wb) => openSpreadsheetImport('transactions', wb)}
        onOpenReminders={() => setRemindersOpen(true)}
        onExportAllCalendar={handleExportAllCalendar}
        onImportState={importState}
        onLoadSeed={loadSeedData}
        onResetAll={resetAllData}
        onToast={showToast}
      />

      <RemindersModal
        open={remindersOpen}
        onClose={() => setRemindersOpen(false)}
        prefs={reminderPrefs}
        onChangePrefs={handleUpdateReminderPrefs}
        cards={state.cards}
        transactions={state.transactions}
        subscriptions={state.subscriptions}
        onExportAll={handleExportAllCalendar}
        onShareAll={handleShareAllCalendar}
      />

      <NotificationCenterModal
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        priceAlerts={priceAlerts}
        recentCharges={recentSubscriptionCharges}
        upcomingSubs={upcomingSubs}
        expiringTrials={expiringTrials}
        upcomingCardDues={upcomingCardDues}
        privacyMode={privacyMode}
        onAcceptNewPrice={handleAcceptNewPrice}
        onKeepCurrentPrice={handleKeepCurrentPrice}
        onMarkForCancel={handleMarkForCancel}
        onSelectSubscription={(subscriptionId) => {
          setNotificationsOpen(false);
          setBudgetsSegment('suscripciones');
          setFocusedSubscriptionId(subscriptionId);
          setActiveTab('presupuestos');
        }}
        onSelectCard={(cardId) => {
          setNotificationsOpen(false);
          setFocusedCardId(cardId);
          setActiveTab('tarjetas');
        }}
        onOpenReminders={() => setRemindersOpen(true)}
      />

      <SpreadsheetImportModal
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          setImportInitialWorkbook(null);
        }}
        defaultTarget={importTarget}
        initialWorkbook={importInitialWorkbook}
        existingTransactions={state.transactions}
        existingCards={state.cards}
        bankingSummaries={allCardBanking}
        customCategories={state.customCategories}
        onImportTransactions={addTransactionsBulk}
        onUpsertCards={upsertCardsWithStatements}
        onToast={showToast}
      />
    </div>
  );
}
