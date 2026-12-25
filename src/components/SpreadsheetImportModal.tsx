import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FolderOpen,
  Link2,
  Loader2,
  Pencil,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import type { CardUpsertCreateItem, CardUpsertUpdateItem } from '../store/useFinanceStore';
import type { CreditCard, CustomCategoryItem, Transaction } from '../types/finance';
import type { CardBankingSummary } from '../utils/cardBilling';
import {
  autoDetectCardMapping,
  autoDetectTransactionMapping,
  buildCardsUpsertFromSheet,
  buildTransactionsFromSheet,
  downloadSimpleCardsTemplate,
  isHtmlPrivacyWall,
  parseCsvText,
  parseGoogleSheetsExportUrl,
  parseWorkbookBuffer,
  PRIVATE_SHEET_MESSAGE,
  rebuildSheetWithHeaderRow,
  type CardColumnMapping,
  type ParsedSheet,
  type ParsedWorkbook,
  type TransactionColumnMapping,
} from '../utils/spreadsheetImport';
import { BottomSheetDialog } from './BottomSheetDialog';

export type ImportTargetMode = 'transactions' | 'cards';

interface SpreadsheetImportModalProps {
  open: boolean;
  onClose: () => void;
  defaultTarget?: ImportTargetMode;
  initialWorkbook?: ParsedWorkbook | null;
  existingTransactions: Transaction[];
  existingCards: CreditCard[];
  bankingSummaries?: CardBankingSummary[];
  customCategories?: CustomCategoryItem[];
  onImportTransactions: (items: Omit<Transaction, 'id'>[]) => Promise<boolean>;
  onUpsertCards: (payload: {
    toCreate: CardUpsertCreateItem[];
    toUpdate: CardUpsertUpdateItem[];
  }) => Promise<{ ok: boolean; created: number; updated: number; statementsSaved: number }>;
  onToast: (message: string) => void;
}

type SourceTab = 'file' | 'sheets';

const FILE_ACCEPT =
  '.xlsx,.xls,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv';

const SOURCE_OPTIONS: {
  id: SourceTab;
  title: string;
  hint: string;
  Icon: typeof Upload;
}[] = [
  {
    id: 'file',
    title: '1. Subir Excel / CSV',
    hint: 'Compatible con Money_Tarjetas_Simple.xlsx, cualquier Excel o CSV desde iPhone.',
    Icon: Upload,
  },
  {
    id: 'sheets',
    title: '2. Link de Google Sheets',
    hint: 'Pega un enlace compartido (Lector) para leer tus datos directo sin descargar.',
    Icon: Link2,
  },
];

export function SpreadsheetImportModal({
  open,
  onClose,
  defaultTarget = 'transactions',
  initialWorkbook = null,
  existingTransactions,
  existingCards,
  bankingSummaries = [],
  customCategories = [],
  onImportTransactions,
  onUpsertCards,
  onToast,
}: SpreadsheetImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [sourceTab, setSourceTab] = useState<SourceTab>('file');
  const [target, setTarget] = useState<ImportTargetMode>(defaultTarget);
  const [sheetUrl, setSheetUrl] = useState('');
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [editableRows, setEditableRows] = useState<Record<string, string>[]>([]);
  const [excludedRowIndices, setExcludedRowIndices] = useState<Set<number>>(new Set());
  const [showAllPreviewRows, setShowAllPreviewRows] = useState(false);

  const [txMap, setTxMap] = useState<TransactionColumnMapping>({
    date: '',
    description: '',
    amount: '',
    category: '',
    type: '',
    paymentMethod: '',
  });
  const [cardMap, setCardMap] = useState<CardColumnMapping>({
    name: '',
    bank: '',
    limit: '',
    balance: '',
    cutoffDay: '',
    paymentDueDay: '',
    status: '',
    last4: '',
    network: '',
  });

  useEffect(() => {
    if (!open) return;
    setTarget(defaultTarget);
    setSourceTab('file');
    setError(null);
    setWorkbook(initialWorkbook ?? null);
    setSelectedSheetIdx(0);
    setEditableRows([]);
    setExcludedRowIndices(new Set());
    setShowAllPreviewRows(false);
    setSheetUrl('');
    setLoadingLabel(null);
    setIsDragging(false);
  }, [open, defaultTarget, initialWorkbook]);

  const activeSheet: ParsedSheet | null = workbook?.sheets[selectedSheetIdx] ?? null;

  useEffect(() => {
    if (!activeSheet) {
      setEditableRows([]);
      setExcludedRowIndices(new Set());
      return;
    }
    setEditableRows(activeSheet.rows.map((r) => ({ ...r })));
    setExcludedRowIndices(new Set());
    setShowAllPreviewRows(false);
    setTxMap(autoDetectTransactionMapping(activeSheet.headers));
    setCardMap(autoDetectCardMapping(activeSheet.headers));
  }, [activeSheet]);

  const activeRowsForImport = useMemo(
    () => editableRows.filter((_, idx) => !excludedRowIndices.has(idx)),
    [editableRows, excludedRowIndices]
  );

  const txResult = useMemo(() => {
    if (!activeSheet || target !== 'transactions') {
      return { toImport: [], duplicateCount: 0, skippedInvalid: 0 };
    }
    return buildTransactionsFromSheet(
      activeRowsForImport,
      txMap,
      existingTransactions,
      existingCards,
      customCategories
    );
  }, [activeSheet, target, activeRowsForImport, txMap, existingTransactions, existingCards, customCategories]);

  const cardResult = useMemo(() => {
    if (!activeSheet || target !== 'cards') {
      return { toCreate: [], toUpdate: [], warnings: [], skippedInvalid: 0 };
    }
    return buildCardsUpsertFromSheet(activeRowsForImport, cardMap, existingCards);
  }, [activeSheet, target, activeRowsForImport, cardMap, existingCards]);

  const loadWorkbook = (wb: ParsedWorkbook) => {
    if (wb.sheets.length === 0) {
      setError('No se encontraron tablas con encabezados y filas válidas en el archivo.');
      return;
    }
    setError(null);
    setWorkbook(wb);
    setSelectedSheetIdx(0);
    // Auto-select "Tarjetas" target when sheet is clearly a cards sheet
    const firstSheetName = wb.sheets[0].name.toLowerCase();
    const detectedCardMap = autoDetectCardMapping(wb.sheets[0].headers);
    if (
      firstSheetName.includes('tarjeta') ||
      (detectedCardMap.bank && detectedCardMap.limit && !autoDetectTransactionMapping(wb.sheets[0].headers).date)
    ) {
      setTarget('cards');
    }
    onToast(`Archivo cargado: ${wb.sheets[0].rows.length} filas detectadas`);
  };

  const processFileObject = async (file: File) => {
    setError(null);
    setLoadingLabel('Leyendo archivo...');
    try {
      const buffer = await file.arrayBuffer();
      const wb = parseWorkbookBuffer(buffer, file.name);
      loadWorkbook(wb);
    } catch {
      setError(
        'No se pudo leer el archivo. Verifica que sea un Excel (.xlsx, .xls) o CSV (.csv) válido y sin contraseña.'
      );
    } finally {
      setLoadingLabel(null);
    }
  };

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processFileObject(file);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (loadingLabel) return;
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processFileObject(file);
  };

  const handleFetchGoogleSheet = async () => {
    setError(null);
    const csvUrl = parseGoogleSheetsExportUrl(sheetUrl);
    if (!csvUrl) {
      setError(
        'Enlace inválido. Pega una URL de Google Sheets (ej. https://docs.google.com/spreadsheets/d/.../edit#gid=0).'
      );
      return;
    }

    setLoadingLabel('Leyendo hoja de Google...');
    try {
      const proxyRes = await fetch(`/api/sheets-proxy?url=${encodeURIComponent(csvUrl)}`);
      const bodyText = await proxyRes.text();

      if (!proxyRes.ok) {
        try {
          const parsedErr = JSON.parse(bodyText) as { code?: string; error?: string };
          if (parsedErr.code === 'PRIVATE_SHEET') {
            throw new Error(PRIVATE_SHEET_MESSAGE);
          }
          if (parsedErr.error) throw new Error(parsedErr.error);
        } catch (jsonErr) {
          if (jsonErr instanceof Error && jsonErr.message === PRIVATE_SHEET_MESSAGE) {
            throw jsonErr;
          }
        }
        if (proxyRes.status === 401 || proxyRes.status === 403) {
          throw new Error(PRIVATE_SHEET_MESSAGE);
        }
        throw new Error(
          `No se pudo leer la hoja (HTTP ${proxyRes.status}). Verifica el enlace y los permisos de lectura.`
        );
      }

      if (!bodyText.trim()) {
        throw new Error('La pestaña seleccionada está vacía.');
      }

      if (isHtmlPrivacyWall(bodyText)) {
        throw new Error(PRIVATE_SHEET_MESSAGE);
      }

      loadWorkbook(parseCsvText(bodyText, 'Google Sheets'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al conectar con Google Sheets.');
    } finally {
      setLoadingLabel(null);
    }
  };

  const handleDownloadTemplate = () => {
    downloadSimpleCardsTemplate(existingCards, bankingSummaries);
    onToast('Plantilla Money_Tarjetas_Simple.xlsx descargada');
  };

  const handleChangeHeaderRow = (newHeaderRowIdx: number) => {
    if (!workbook || !activeSheet) return;
    const rebuilt = rebuildSheetWithHeaderRow(
      activeSheet.name,
      activeSheet.rawMatrix,
      newHeaderRowIdx
    );
    const nextSheets = workbook.sheets.map((s, idx) =>
      idx === selectedSheetIdx ? rebuilt : s
    );
    setWorkbook({ ...workbook, sheets: nextSheets });
  };

  const handleEditCell = (rowIndex: number, header: string, value: string) => {
    setEditableRows((prev) =>
      prev.map((row, idx) => (idx === rowIndex ? { ...row, [header]: value } : row))
    );
  };

  const toggleRowIncluded = (rowIndex: number) => {
    setExcludedRowIndices((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) next.delete(rowIndex);
      else next.add(rowIndex);
      return next;
    });
  };

  const handleConfirmImport = async () => {
    setImporting(true);
    setError(null);
    try {
      if (target === 'transactions') {
        if (txResult.toImport.length === 0) {
          setError('No hay movimientos nuevos para importar (revisa la columna Monto o duplicados).');
          return;
        }
        const ok = await onImportTransactions(txResult.toImport);
        if (ok) {
          onToast(
            `${txResult.toImport.length} ${txResult.toImport.length === 1 ? 'movimiento importado' : 'movimientos importados'}`
          );
          onClose();
        }
      } else {
        const totalCards = cardResult.toUpdate.length + cardResult.toCreate.length;
        if (totalCards === 0) {
          setError('No se detectaron tarjetas válidas (revisa Banco, Tarjeta y Límite).');
          return;
        }
        const res = await onUpsertCards({
          toCreate: cardResult.toCreate,
          toUpdate: cardResult.toUpdate,
        });
        if (res.ok) {
          const parts: string[] = [];
          if (res.updated > 0) {
            parts.push(`${res.updated} ${res.updated === 1 ? 'tarjeta actualizada' : 'tarjetas actualizadas'}`);
          }
          if (res.created > 0) {
            parts.push(`${res.created} ${res.created === 1 ? 'nueva' : 'nuevas'}`);
          }
          onToast(parts.join(' · ') || 'Tarjetas sincronizadas');
          onClose();
        }
      }
    } finally {
      setImporting(false);
    }
  };

  const isBusy = Boolean(loadingLabel) || importing;
  const totalCardActions = cardResult.toUpdate.length + cardResult.toCreate.length;
  const readyCount = target === 'transactions' ? txResult.toImport.length : totalCardActions;
  const previewLimit = showAllPreviewRows
    ? Math.min(25, editableRows.length)
    : Math.min(6, editableRows.length);

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      title="Importar hojas de cálculo"
      subtitle="Excel (.xlsx), CSV o Google Sheets"
    >
      <div className="space-y-4">
        {!activeSheet ? (
          <>
            {/* Target Selector right on Step 1 */}
            <div
              className="grid grid-cols-2 p-1 rounded-[13px]"
              style={{ backgroundColor: 'var(--bg-grouped)' }}
            >
              {(
                [
                  { id: 'transactions', label: 'Movimientos' },
                  { id: 'cards', label: 'Tarjetas' },
                ] as const
              ).map((item) => {
                const active = target === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTarget(item.id)}
                    className="min-h-[38px] rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                      color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                      boxShadow: active ? '0 1px 3px rgba(0,0,0,0.16)' : 'none',
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {/* Official Simple Cards Template Download Button */}
            {target === 'cards' && (
              <div
                className="rounded-[16px] p-3.5 flex items-center justify-between gap-3"
                style={{
                  backgroundColor: 'var(--positive-soft)',
                  border: '1px solid rgba(48, 209, 88, 0.25)',
                }}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold leading-snug">
                    Plantilla oficial con tus tarjetas
                  </p>
                  <p className="text-[11.5px] mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
                    Edita tus saldos y vuelve a subirla sin duplicar ni borrar MSI.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="h-9 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--positive)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <Download size={14} />
                  Plantilla .xlsx
                </button>
              </div>
            )}

            {/* 2 Clean Source Methods ONLY: Excel/CSV & Google Sheets Link */}
            <div className="space-y-2" role="tablist" aria-label="Métodos de importación">
              {SOURCE_OPTIONS.map(({ id, title, hint, Icon }) => {
                const active = sourceTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSourceTab(id);
                      setError(null);
                    }}
                    className="w-full rounded-[16px] p-3 text-left flex items-start gap-3 transition-all cursor-pointer active:scale-[0.99]"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                      border: active
                        ? '1.5px solid var(--accent)'
                        : '1px solid var(--border-hairline)',
                    }}
                  >
                    <span
                      className="h-9 w-9 rounded-[11px] flex items-center justify-center shrink-0 mt-0.5"
                      style={{
                        backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                        color: active ? '#FFFFFF' : 'var(--accent)',
                      }}
                    >
                      <Icon size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-bold leading-snug">{title}</p>
                      <p
                        className="text-[11.5px] leading-snug mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {hint}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Option 1: Upload File */}
            {sourceTab === 'file' && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className="rounded-[18px] p-5 text-center space-y-3 transition-colors"
                style={{
                  backgroundColor: isDragging ? 'var(--accent-soft)' : 'var(--bg-card-subtle)',
                  border: isDragging
                    ? '2px dashed var(--accent)'
                    : '1.5px dashed var(--border-strong)',
                }}
              >
                <span
                  className="h-12 w-12 rounded-[14px] mx-auto flex items-center justify-center"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                >
                  <FileSpreadsheet size={24} />
                </span>
                <div>
                  <p className="text-[14.5px] font-semibold">
                    {isDragging ? 'Suelta tu archivo aquí' : 'Elige o arrastra tu hoja de cálculo'}
                  </p>
                  <p
                    className="text-[12px] mt-1 leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Soporta <strong>.xlsx, .xls, .csv y .tsv</strong>. Detectamos encabezados y
                    actualizamos tarjetas existentes automáticamente.
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={FILE_ACCEPT}
                  onChange={handleFilePick}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-primary w-full"
                >
                  {loadingLabel ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <FolderOpen size={17} />
                  )}
                  {loadingLabel || 'Subir archivo'}
                </button>
              </div>
            )}

            {/* Option 2: Google Sheets Link */}
            {sourceTab === 'sheets' && (
              <div
                className="rounded-[18px] p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <div>
                  <label
                    htmlFor="sheets-url-input"
                    className="block text-[13px] font-semibold mb-1"
                  >
                    Enlace de Google Sheets
                  </label>
                  <p
                    className="text-[12px] leading-snug mb-2.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Detectamos el ID y pestaña automáticamente y respetamos montos como{' '}
                    <strong>&quot;$1,500.00&quot;</strong>.
                  </p>
                  <input
                    id="sheets-url-input"
                    type="url"
                    placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0"
                    value={sheetUrl}
                    onChange={(e) => {
                      setSheetUrl(e.target.value);
                      setError(null);
                    }}
                    className="w-full rounded-[12px] px-3.5 py-2.5 text-[15px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  />
                </div>
                <button
                  type="button"
                  disabled={isBusy || !sheetUrl.trim()}
                  onClick={handleFetchGoogleSheet}
                  className="btn-primary w-full"
                >
                  {loadingLabel ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Link2 size={17} />
                  )}
                  {loadingLabel || 'Leer hoja desde link'}
                </button>
              </div>
            )}
          </>
        ) : (
          /* Step 2: Preview + Smart Mapping + Upsert Confirmation */
          <div className="space-y-4">
            {/* Loaded File Header */}
            <div
              className="rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2"
              style={{
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <div className="min-w-0">
                <p className="text-[13px] font-semibold truncate">{workbook?.fileName}</p>
                <p className="text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                  {activeRowsForImport.length} de {editableRows.length} filas activas ·{' '}
                  {activeSheet.headers.length} columnas
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorkbook(null)}
                className="inline-flex items-center gap-1 text-[12px] font-semibold px-3 min-h-[36px] rounded-full shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--bg-grouped)', color: 'var(--accent)' }}
              >
                <RefreshCw size={12.5} />
                Cambiar
              </button>
            </div>

            {/* Multi-sheet tab selector */}
            {workbook && workbook.sheets.length > 1 && (
              <div className="space-y-1.5">
                <span
                  className="block text-[11.5px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Pestaña ({workbook.sheets.length} hojas detectadas)
                </span>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {workbook.sheets.map((s, idx) => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => setSelectedSheetIdx(idx)}
                      className="px-3 min-h-[36px] rounded-full text-[12px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                      style={{
                        backgroundColor:
                          selectedSheetIdx === idx ? 'var(--btn-primary-bg)' : 'var(--bg-card-subtle)',
                        color:
                          selectedSheetIdx === idx ? 'var(--btn-primary-fg)' : 'var(--text-secondary)',
                        border: '1px solid var(--border-hairline)',
                      }}
                    >
                      {s.name} ({s.rows.length})
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Header Row Selector */}
            {activeSheet.rawMatrix.length > 2 && (
              <div
                className="rounded-[13px] px-3 py-2.5 flex items-center justify-between gap-2"
                style={{
                  backgroundColor: 'var(--bg-card-subtle)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                <label
                  htmlFor="header-row-select"
                  className="text-[12px] font-semibold shrink-0"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Fila de encabezados
                </label>
                <select
                  id="header-row-select"
                  value={activeSheet.headerRowIndex}
                  onChange={(e) => handleChangeHeaderRow(Number(e.target.value))}
                  className="rounded-[10px] px-2.5 py-1.5 text-[12px] font-semibold outline-none max-w-[200px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  {activeSheet.rawMatrix
                    .slice(0, Math.min(12, activeSheet.rawMatrix.length - 1))
                    .map((row, idx) => {
                      const preview = row
                        .filter(Boolean)
                        .slice(0, 3)
                        .join(' · ')
                        .slice(0, 32);
                      return (
                        <option key={idx} value={idx}>
                          Fila {idx + 1}: {preview || '(vacía)'}
                        </option>
                      );
                    })}
                </select>
              </div>
            )}

            {/* Target Mode Toggle */}
            <div
              className="grid grid-cols-2 p-1 rounded-[13px]"
              style={{ backgroundColor: 'var(--bg-grouped)' }}
            >
              {(
                [
                  { id: 'transactions', label: 'Movimientos' },
                  { id: 'cards', label: 'Tarjetas' },
                ] as const
              ).map((item) => {
                const active = target === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTarget(item.id)}
                    className="min-h-[38px] rounded-[9px] text-[13px] font-semibold transition-all cursor-pointer"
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

            {/* Editable Preview Table */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Pencil size={12} />
                  Vista previa editable ({previewLimit} de {editableRows.length} filas)
                </span>
                {editableRows.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllPreviewRows((v) => !v)}
                    className="text-[11.5px] font-semibold cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    {showAllPreviewRows ? 'Ver menos' : 'Ver más filas'}
                  </button>
                )}
              </div>
              <div
                className="overflow-x-auto rounded-[14px]"
                style={{
                  border: '1px solid var(--border-hairline)',
                  backgroundColor: 'var(--bg-card-subtle)',
                }}
              >
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                      <th className="px-2 py-2 text-center w-8" style={{ color: 'var(--text-secondary)' }}>
                        ✓
                      </th>
                      {activeSheet.headers.map((h) => (
                        <th
                          key={h}
                          className="px-2 py-2 font-semibold whitespace-nowrap"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {editableRows.slice(0, previewLimit).map((row, rowIdx) => {
                      const excluded = excludedRowIndices.has(rowIdx);
                      return (
                        <tr
                          key={rowIdx}
                          style={{
                            borderTop: rowIdx > 0 ? '1px solid var(--border-hairline)' : 'none',
                            opacity: excluded ? 0.4 : 1,
                          }}
                        >
                          <td className="px-2 py-1.5 text-center">
                            <input
                              type="checkbox"
                              checked={!excluded}
                              onChange={() => toggleRowIncluded(rowIdx)}
                              aria-label={`Incluir fila ${rowIdx + 1}`}
                              className="h-4 w-4 accent-[var(--accent)] cursor-pointer"
                            />
                          </td>
                          {activeSheet.headers.map((h) => (
                            <td key={h} className="px-1.5 py-1 whitespace-nowrap">
                              <input
                                type="text"
                                value={row[h] ?? ''}
                                disabled={excluded}
                                onChange={(e) => handleEditCell(rowIdx, h, e.target.value)}
                                aria-label={`Fila ${rowIdx + 1}, ${h}`}
                                className="w-[104px] rounded-[7px] px-1.5 py-1 text-[11px] tabular-nums outline-none focus:ring-1 focus:ring-[var(--accent)]"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  border: '1px solid var(--border-hairline)',
                                }}
                              />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Smart Column Mapper */}
            <div className="space-y-2.5">
              <span
                className="block text-[12px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Mapeo de columnas
              </span>

              {target === 'transactions' ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { key: 'date', label: 'Fecha' },
                      { key: 'description', label: 'Concepto' },
                      { key: 'amount', label: 'Monto *' },
                      { key: 'category', label: 'Categoría' },
                      { key: 'type', label: 'Tipo (Ing/Gas)' },
                      { key: 'paymentMethod', label: 'Tarjeta / Método' },
                    ] as const
                  ).map(({ key, label }) => (
                    <div key={key}>
                      <label
                        className="block text-[11px] font-medium mb-1"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {label}
                      </label>
                      <select
                        value={txMap[key]}
                        onChange={(e) => setTxMap((m) => ({ ...m, [key]: e.target.value }))}
                        className="w-full rounded-[11px] px-2.5 py-2 text-[12.5px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-card-subtle)',
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        <option value="">(Omitir)</option>
                        {activeSheet.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { key: 'bank', label: 'Banco' },
                      { key: 'name', label: 'Tarjeta *' },
                      { key: 'limit', label: 'Límite MXN *' },
                      { key: 'balance', label: 'Saldo actual' },
                      { key: 'cutoffDay', label: 'Día de corte' },
                      { key: 'paymentDueDay', label: 'Día de pago' },
                      { key: 'status', label: 'Estado (Pagado/Pend.)' },
                      { key: 'last4', label: 'Últimos 4 dígitos' },
                    ] as const
                  ).map(({ key, label }) => (
                    <div key={key}>
                      <label
                        className="block text-[11px] font-medium mb-1"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {label}
                      </label>
                      <select
                        value={cardMap[key]}
                        onChange={(e) => setCardMap((m) => ({ ...m, [key]: e.target.value }))}
                        className="w-full rounded-[11px] px-2.5 py-2 text-[12.5px] outline-none"
                        style={{
                          backgroundColor: 'var(--bg-card-subtle)',
                          border: '1px solid var(--border-hairline)',
                        }}
                      >
                        <option value="">(Omitir)</option>
                        {activeSheet.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Smart Upsert / Deduplication Summary */}
            {target === 'cards' ? (
              <div className="space-y-2">
                <div
                  className="rounded-[14px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                  style={{
                    backgroundColor: totalCardActions > 0 ? 'var(--positive-soft)' : 'var(--warning-soft)',
                  }}
                >
                  <span
                    className="inline-flex items-center gap-1.5 font-semibold"
                    style={{ color: totalCardActions > 0 ? 'var(--positive)' : 'var(--warning)' }}
                  >
                    <CheckCircle2 size={15} />
                    {cardResult.toUpdate.length}{' '}
                    {cardResult.toUpdate.length === 1 ? 'tarjeta a actualizar' : 'tarjetas a actualizar'}
                    {' · '}
                    {cardResult.toCreate.length} {cardResult.toCreate.length === 1 ? 'nueva' : 'nuevas'}
                  </span>
                  {cardResult.skippedInvalid > 0 && (
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {cardResult.skippedInvalid} omitidas
                    </span>
                  )}
                </div>

                {/* Friendly list of matched vs new cards */}
                {totalCardActions > 0 && (
                  <div
                    className="rounded-[13px] p-2.5 space-y-1.5 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--bg-card-subtle)',
                      border: '1px solid var(--border-hairline)',
                    }}
                  >
                    {cardResult.toUpdate.map((u) => (
                      <div key={u.existingCard.id} className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{u.existingCard.name}</span>
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
                        >
                          Actualizar
                        </span>
                      </div>
                    ))}
                    {cardResult.toCreate.map((c, idx) => (
                      <div key={`${c.card.name}-${idx}`} className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{c.card.name}</span>
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0"
                          style={{ backgroundColor: 'var(--positive-soft)', color: 'var(--positive)' }}
                        >
                          Nueva
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Friendly missing Dia_Pago warnings */}
                {cardResult.warnings.length > 0 && (
                  <div
                    className="rounded-[13px] px-3 py-2.5 space-y-1 text-[11.5px]"
                    style={{
                      backgroundColor: 'var(--warning-soft)',
                      color: 'var(--warning)',
                    }}
                  >
                    {cardResult.warnings.map((w, idx) => (
                      <p key={idx} className="flex items-start gap-1.5 leading-snug">
                        <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div
                className="rounded-[14px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]"
                style={{
                  backgroundColor: readyCount > 0 ? 'var(--positive-soft)' : 'var(--warning-soft)',
                }}
              >
                <span
                  className="inline-flex items-center gap-1.5 font-semibold"
                  style={{ color: readyCount > 0 ? 'var(--positive)' : 'var(--warning)' }}
                >
                  <CheckCircle2 size={15} />
                  {readyCount} {readyCount === 1 ? 'movimiento listo' : 'movimientos listos'}
                </span>
                <span style={{ color: 'var(--text-secondary)' }}>
                  {txResult.duplicateCount > 0 ? `${txResult.duplicateCount} dup.` : ''}
                  {txResult.duplicateCount > 0 && txResult.skippedInvalid > 0 ? ' · ' : ''}
                  {txResult.skippedInvalid > 0 ? `${txResult.skippedInvalid} sin monto` : ''}
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={importing || readyCount === 0}
              onClick={handleConfirmImport}
              className="btn-primary w-full"
            >
              {importing ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}
              {importing
                ? 'Sincronizando...'
                : target === 'cards'
                  ? `Confirmar (${cardResult.toUpdate.length} act. · ${cardResult.toCreate.length} nuevas)`
                  : `Importar ${readyCount} ${readyCount === 1 ? 'movimiento' : 'movimientos'}`}
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="text-[12.5px] font-medium px-3.5 py-3 rounded-[13px] flex items-start gap-2.5 leading-relaxed"
            style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }}
          >
            <AlertTriangle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </BottomSheetDialog>
  );
}
