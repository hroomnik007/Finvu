import { useEffect, useRef, useState } from 'react'
import { NameField } from './NameField'
import { TagPicker } from './TagPicker'
import { useTags } from '../hooks/useTags'
import { subscribeAddForm } from '../utils/addFormEvents'
import { Plus, X, ArrowUp, ArrowDown, Tag, Repeat, PiggyBank } from 'lucide-react'
import { CATEGORY_ICON_MAP } from '../utils/categoryIcons'
import { SAVINGS_ICON_MAP } from '../utils/savingsIcons'
import { CompactModal } from './CompactModal'
import { DateInput } from './DateInput'
import { useIncomes } from '../hooks/useIncomes'
import { useVariableExpenses } from '../hooks/useVariableExpenses'
import { useFixedExpenses } from '../hooks/useFixedExpenses'
import { useCategories } from '../hooks/useCategories'
import { useSharedBudgets, withTyped } from '../hooks/useSharedBudgets'
import { useTransfers } from '../hooks/useTransfers'
import { TransferToggle } from './Transfer'
import { useFormatters } from '../hooks/useFormatters'
import { useBudgetStatus } from '../hooks/useBudgetStatus'
import { useSavings } from '../hooks/useSavings'
import { useTranslation } from '../i18n'
import { chipColors } from '../utils/chip'
import { useAuth } from '../context/AuthContext'
import { useInstantSave } from '../hooks/useInstantSave'
import { useSaveFeedback } from '../hooks/useSaveFeedback'
import { dateForRecurringToggle, defaultEntryDate } from '../utils/entryDefaults'
import { ValidFromHint } from './ValidFromHint'
import { todayISO } from '../utils/format'
import { useCategoriesByUsage } from '../hooks/useCategoryUsage'
import { useCategorySuggestion } from '../hooks/useCategorySuggestion'
import { SuggestedCategoryHint } from './SuggestedCategoryHint'
import AmountInput from './AmountInput'
import { AmountEntry } from './AmountEntry'
import { CategoryCircle, CategoryPicker } from './CategoryPicker'
import { parseAmountInput } from '../utils/amountInput'
import { BudgetPreview } from './BudgetPreview'

type ModalType = 'income' | 'variable' | 'fixed' | 'category' | 'savings' | null

const PAGE_MODAL_MAP: Record<string, ModalType> = {
  'income': 'income',
  'variable-expenses': 'variable',
  'fixed-expenses': 'fixed',
  'categories': 'category',
}

const SAVINGS_PRESET_ICONS = Object.keys(SAVINGS_ICON_MAP).filter(icon => icon !== '🎯')

const PRESET_COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#22c55e',
  '#10b981', '#06b6d4', '#3b82f6', '#6366f1',
  '#8b5cf6', '#a855f7', '#ec4899', '#64748b',
]

const PRESET_ICONS = [
  '🍔', '🛒', '🚗', '🏠', '💊', '🎉', '👕', '📚',
  '✈️', '🎮', '🐾', '💇', '🏋️', '📱', '💡', '🍕',
  '☕', '🎬', '🛻', '🏥', '🎓', '🌿', '🧴', '💰',
]

const finputStyle: React.CSSProperties = {
  width: '100%', background: 'var(--aurora-glass)', border: '1px solid var(--aurora-gline)',
  borderRadius: 14, padding: '11px 14px', color: 'var(--aurora-hi)', fontSize: 13,
  fontFamily: "'Manrope', sans-serif", outline: 'none', boxSizing: 'border-box',
}

function AmountField({ value, onChange, accent }: { value: string; onChange: (v: string) => void; accent: string }) {
  return <AmountEntry value={value} onValueChange={onChange} accent={accent} />
}

function pillChipStyle(active: boolean): React.CSSProperties {
  return {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    background: active ? 'var(--aurora-fill)' : 'var(--aurora-glass)',
    border: active ? '1px solid transparent' : '1px solid var(--aurora-gline)',
    borderRadius: 12, padding: '8px 11px',
    fontSize: 13, color: active ? 'var(--aurora-on-fill)' : 'var(--aurora-hi)', fontWeight: 600,
    fontFamily: "'Manrope', sans-serif", cursor: 'pointer', flexShrink: 0,
  }
}

/** Opens an add modal from outside (home-screen shortcut, share sheet). `id` changes per request. */
export interface FabLaunch {
  id: number
  type: 'income' | 'variable'
  amount?: string
  note?: string
}

interface GlobalFABProps {
  month: number
  year: number
  showToast: (msg: string) => void
  currentPage: string
  openTrigger?: number
  launch?: FabLaunch | null
}

export function GlobalFAB({ month, year, showToast, currentPage, openTrigger, launch }: GlobalFABProps) {
  const [activeModal, setActiveModal] = useState<ModalType>(null)
  // openTrigger is an incrementing counter prop (desktop "Pridať", the phone
  // bottom nav's "+"): open that page's form, or straight away the most common
  // one, a one-off expense. The type switch at the top of the form covers the
  // rest (this used to be a 4-tile launcher first).
  const [prevTrigger, setPrevTrigger] = useState(openTrigger)
  const [pendingOpen, setPendingOpen] = useState<ModalType>(null)
  if (openTrigger !== prevTrigger) {
    setPrevTrigger(openTrigger)
    if (openTrigger) setPendingOpen(PAGE_MODAL_MAP[currentPage] ?? 'variable')
  }

  // Checklist / empty-state buttons ask for a specific form.
  useEffect(() => subscribeAddForm(type => { setActiveModal(type) }), [])

  // ── Data hooks ────────────────────────────────────────────────────────────
  const { addIncome, addIncomeNow, deleteIncome } = useIncomes(month, year)
  const { addVariableExpense, addVariableExpenseNow, deleteVariableExpense, variableExpenses } = useVariableExpenses(month, year)
  const { addFixedExpense, addFixedExpenseNow } = useFixedExpenses()
  const { fixedExpenses } = useFixedExpenses(month, year)
  const { categories, addCategory } = useCategories()
  const quickCategories = useCategoriesByUsage(categories)
  const budgetStatuses = useBudgetStatus({ categories, variableExpenses, fixedExpenses, month, year })
  const { sharedBudgetOf } = useSharedBudgets(categories, month, year)
  const { canTransfer } = useTransfers()
  const { formatAmount } = useFormatters()
  const { addGoal } = useSavings()
  const { t } = useTranslation()
  const { user } = useAuth()
  const feedback = useSaveFeedback()
  const saveInstantly = useInstantSave()
  // Reopens a form whose save failed, unless another one is open by then
  const activeModalRef = useRef(activeModal)
  useEffect(() => { activeModalRef.current = activeModal }, [activeModal])
  const reopenForm = (type: ModalType, restore: () => void) => () => {
    if (activeModalRef.current) return false
    restore(); setActiveModal(type)
    return true
  }
  const savingsEnabled = user?.savings_enabled ?? false

  // ── Income form state ─────────────────────────────────────────────────────
  const [incAmt, setIncAmt] = useState('')
  const [incLabel, setIncLabel] = useState('')
  const [incDate, setIncDate] = useState(() => defaultEntryDate(month, year))
  const [incRecurring, setIncRecurring] = useState(false)
  const [incTransfer, setIncTransfer] = useState(false)

  // ── Variable expense form state ───────────────────────────────────────────
  const [varAmt, setVarAmt] = useState('')
  const [varCatId, setVarCatId] = useState('')
  const [varNote, setVarNote] = useState('')
  const [varDate, setVarDate] = useState(() => defaultEntryDate(month, year))
  const [varTagId, setVarTagId] = useState('')
  const [varTransfer, setVarTransfer] = useState(false)
  const { tags } = useTags()
  const [varNewCatMode, setVarNewCatMode] = useState(false)
  const [varNewCatName, setVarNewCatName] = useState('')

  // ── Fixed expense form state ──────────────────────────────────────────────
  const [fixLabel, setFixLabel] = useState('')
  const [fixAmt, setFixAmt] = useState('')
  const [fixDay, setFixDay] = useState('1')
  const [fixCatId, setFixCatId] = useState('')
  // Monthly by default; quarterly / yearly also need a payment month
  const [fixPeriod, setFixPeriod] = useState<1 | 3 | 12>(1)
  const [fixAnchor, setFixAnchor] = useState(new Date().getMonth() + 1)

  // ── Category suggestions from the typed note / label ──────────────────────
  const quickIds = quickCategories.map(c => c.id ?? '')
  const varSuggestion = useCategorySuggestion({
    text: varNote, active: activeModal === 'variable' && !varNewCatMode,
    currentId: varCatId, validIds: quickIds, select: setVarCatId,
  })
  const fixSuggestion = useCategorySuggestion({
    text: fixLabel, active: activeModal === 'fixed',
    currentId: fixCatId, validIds: quickIds, select: setFixCatId,
  })
  const categoryName = (id: string | null) => (id ? quickCategories.find(c => c.id === id)?.name : undefined)

  // ── Category form state ───────────────────────────────────────────────────
  const [catName, setCatName] = useState('')
  const [catColor, setCatColor] = useState(PRESET_COLORS[6])
  const [catIcon, setCatIcon] = useState('🛒')
  const [catBudgetLimit, setCatBudgetLimit] = useState('')

  // ── Savings goal form state ───────────────────────────────────────────────
  const [savName, setSavName] = useState('')
  const [savTarget, setSavTarget] = useState('')
  const [savIcon, setSavIcon] = useState('🎯')
  const [savDeadline, setSavDeadline] = useState('')

  // ── Open / close helpers ──────────────────────────────────────────────────
  function resetForm(type: ModalType, prefill?: { amount?: string; note?: string }) {
      if (type === 'income') {
        setIncAmt(prefill?.amount ?? ''); setIncLabel(prefill?.note ?? ''); setIncDate(defaultEntryDate(month, year)); setIncRecurring(false); setIncTransfer(false)
      } else if (type === 'variable') {
        setVarAmt(prefill?.amount ?? ''); setVarCatId(''); setVarNote(prefill?.note ?? ''); setVarDate(defaultEntryDate(month, year))
        setVarNewCatMode(false); setVarNewCatName(''); setVarTagId(''); setVarTransfer(false)
      } else if (type === 'fixed') {
        setFixLabel(''); setFixAmt(prefill?.amount ?? ''); setFixDay('1'); setFixCatId(''); setFixPeriod(1); setFixAnchor(new Date().getMonth() + 1)
      } else if (type === 'category') {
        setCatName(''); setCatColor(PRESET_COLORS[6]); setCatIcon('🛒'); setCatBudgetLimit('')
      } else if (type === 'savings') {
        setSavName(''); setSavTarget(prefill?.amount ?? ''); setSavIcon('🎯'); setSavDeadline('')
      }
  }

  function openModal(type: ModalType, prefill?: { amount?: string; note?: string }) {
    setTimeout(() => { resetForm(type, prefill); setActiveModal(type) }, 50)
  }

  // A trigger from the top bar / bottom nav opens a fresh form
  useEffect(() => {
    if (!pendingOpen) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot request from the trigger counter
    setPendingOpen(null)
    openModal(pendingOpen)
  // openModal is recreated every render; only a new request should open the form.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingOpen])

  // Switching the type keeps the amount already typed
  function switchType(to: ModalType) {
    if (to === activeModal) return
    const amount = activeModal === 'income' ? incAmt : activeModal === 'variable' ? varAmt : activeModal === 'fixed' ? fixAmt : activeModal === 'savings' ? savTarget : ''
    resetForm(to, { amount })
    setActiveModal(to)
  }

  function closeModal() { setActiveModal(null) }

  // A new launch object means a new request; the form is prefilled, never saved.
  useEffect(() => {
    if (!launch) return
    openModal(launch.type, { amount: launch.amount, note: launch.note })
  // openModal is recreated every render; only a new launch should reopen the form.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch])

  // ── Save handlers ─────────────────────────────────────────────────────────
  // CompactModal awaits these: while one is pending its button shows a spinner
  // and further taps are ignored. On error the modal stays open with the values.
  async function saveIncome() {
    const amt = (parseAmountInput(incAmt) ?? NaN)
    if (!incLabel.trim() || isNaN(amt) || amt <= 0) return
    try {
      const income = { amount: amt, label: incLabel.trim(), date: incDate, recurring: incRecurring, transfer: incTransfer }
      // Null when the server has to be asked first (a recurring one whose name may be taken)
      const added = addIncomeNow(income)
      if (added) {
        closeModal()
        saveInstantly(added, {
          // Deleting a recurring income removes its whole series (matched by name),
          // so undo is offered only for one-off incomes.
          remove: incRecurring ? undefined : deleteIncome,
          reopen: reopenForm('income', () => { setIncAmt(incAmt); setIncLabel(incLabel); setIncDate(incDate); setIncRecurring(incRecurring); setIncTransfer(incTransfer) }),
        })
        return
      }
      const id = await addIncome(income)
      closeModal()
      feedback.saved(incRecurring ? undefined : () => deleteIncome(id))
    } catch (err) {
      feedback.failed(err)
    }
  }

  async function saveVariable() {
    const amt = (parseAmountInput(varAmt) ?? NaN)
    if (isNaN(amt) || amt <= 0) return
    if (!varTransfer && (varNewCatMode ? !varNewCatName.trim() : !varCatId)) return
    try {
      let catId: string
      if (varTransfer) {
        catId = ''
      } else if (varNewCatMode) {
        catId = await addCategory({ name: varNewCatName.trim(), color: '#64748b', icon: '📦', type: 'expense' })
        // If the expense itself fails, a retry must not create the category again.
        setVarCatId(catId); setVarNewCatMode(false); setVarNewCatName('')
      } else {
        catId = varCatId
        const own = budgetStatuses.find(b => b.categoryId === catId)
        // A shared limit counts everyone's spending
        const bs = own && { ...own, ...sharedBudgetOf(catId) }
        if (bs) {
          const newSpent = bs.spent + amt
          const newPct = (newSpent / bs.limit) * 100
          if (newPct > 100 && bs.percentage <= 100) showToast(t.expenses.categories.limitExceededToast.replace('{name}', bs.categoryName).replace('{amount}', formatAmount(newSpent - bs.limit)))
          else if (newPct >= 90 && bs.percentage < 90) showToast(t.expenses.categories.nearLimitToast.replace('{name}', bs.categoryName))
        }
      }
      const expense = { amount: amt, categoryId: catId, note: varNote, date: varDate, tagId: varTransfer ? null : varTagId || null, transfer: varTransfer }
      const added = addVariableExpenseNow(expense)
      if (added) {
        closeModal()
        saveInstantly(added, {
          remove: deleteVariableExpense,
          reopen: reopenForm('variable', () => {
            setVarAmt(varAmt); setVarCatId(catId); setVarNote(varNote); setVarDate(varDate); setVarTagId(varTagId); setVarTransfer(varTransfer)
            setVarNewCatMode(false); setVarNewCatName('')
          }),
        })
        return
      }
      const id = await addVariableExpense(expense)
      closeModal()
      feedback.saved(() => deleteVariableExpense(id))
    } catch (err) {
      feedback.failed(err)
    }
  }

  async function saveFixed() {
    const amt = (parseAmountInput(fixAmt) ?? NaN)
    const day = parseInt(fixDay)
    if (!fixLabel.trim() || isNaN(amt) || amt <= 0 || isNaN(day) || day < 1 || day > 31) return
    try {
      const expense = { label: fixLabel.trim(), amount: amt, dayOfMonth: day, categoryId: fixCatId || null, note: '', period: fixPeriod, anchorMonth: fixPeriod === 1 ? undefined : fixAnchor }
      const added = addFixedExpenseNow(expense)
      if (added) {
        closeModal()
        saveInstantly(added, {
          reopen: reopenForm('fixed', () => { setFixLabel(fixLabel); setFixAmt(fixAmt); setFixDay(fixDay); setFixCatId(fixCatId); setFixPeriod(fixPeriod); setFixAnchor(fixAnchor) }),
        })
        return
      }
      await addFixedExpense(expense)
      closeModal()
      feedback.saved()
    } catch (err) {
      feedback.failed(err)
    }
  }

  async function saveCategory() {
    if (!catName.trim()) return
    const limit = parseAmountInput(catBudgetLimit) ?? undefined
    try {
      await addCategory({
        name: catName.trim(),
        color: catColor,
        icon: catIcon,
        type: 'expense',
        budgetLimit: limit && limit > 0 ? limit : undefined,
      })
      closeModal()
      feedback.saved()
    } catch (err) {
      feedback.failed(err)
    }
  }

  async function saveSavingsGoal() {
    const amt = (parseAmountInput(savTarget) ?? NaN)
    if (!savName.trim() || isNaN(amt) || amt <= 0) return
    try {
      await addGoal({
        name: savName.trim(),
        targetAmount: amt,
        savedAmount: 0,
        deadline: savDeadline || null,
        icon: savIcon,
        color: '#7C3AED',
      })
      closeModal()
      feedback.saved()
    } catch (err) {
      feedback.failed(err)
    }
  }

  // ── Live budget preview (variable expense) ────────────────────────────────
  const liveBudget = varCatId && !varTransfer ? budgetStatuses.find(b => b.categoryId === varCatId) : null
  const liveVarAmt = parseAmountInput(varAmt) ?? 0
  const liveSpent = liveBudget ? liveBudget.spent + liveVarAmt : 0
  const liveLimit = liveBudget?.limit
  const sharedNow = liveBudget ? sharedBudgetOf(varCatId) : undefined

  const typeOptions: { type: ModalType; label: string }[] = [
    { type: 'variable', label: t.fab.expenseLabel },
    { type: 'income', label: t.fab.incomeLabel },
    { type: 'fixed', label: t.fab.fixedShort },
    ...(savingsEnabled ? [{ type: 'savings' as ModalType, label: t.fab.savingsLabel }] : []),
  ]
  const typeSwitch = (
    <div role="radiogroup" aria-label={t.fab.typeSwitch} style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 12, background: 'var(--aurora-glass)', border: '1px solid transparent' }}>
      {typeOptions.map(o => {
        const on = activeModal === o.type
        return (
          <button
            key={o.type}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => switchType(o.type)}
            style={{
              flex: 1, minWidth: 0, padding: '7px 6px', borderRadius: 9, border: 'none', cursor: 'pointer',
              fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              background: on ? 'var(--aurora-fill)' : 'transparent',
              color: on ? 'var(--aurora-on-fill)' : 'var(--aurora-lo)',
            }}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )

  return (
    <>
      {/* ── ADD INCOME modal ─────────────────────────────────────────────── */}
      <CompactModal
        open={activeModal === 'income'} onClose={closeModal}
        icon={ArrowUp} iconColor="#34D399" iconBg="rgba(52,211,153,.16)"
        title={t.income.addTitle}
        submitLabel={t.fab.saveIncome}
        onSubmit={saveIncome}
        submitDisabled={!incLabel.trim() || !incAmt}
        submitHint={!incAmt ? t.common.needAmount : t.common.needName}
        autoFocusAmount
      >
        {typeSwitch}
        <AmountField value={incAmt} onChange={setIncAmt} accent="#34D399" />
        <NameField label={t.income.nameLabel} placeholder={t.income.descriptionPlaceholder} value={incLabel} onChange={setIncLabel} />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <DateInput compact value={incDate} onChange={setIncDate} />
          <button
            type="button"
            aria-pressed={incRecurring}
            onClick={() => {
              const next = !incRecurring
              setIncRecurring(next)
              if (next) setIncTransfer(false)
              setIncDate(d => dateForRecurringToggle(d, next, month, year))
            }}
            style={pillChipStyle(incRecurring)}
          >
            <Repeat size={12} /> {t.income.recurringToggle}
          </button>
        </div>
        {incRecurring && <ValidFromHint date={incDate} />}
        {canTransfer && !incRecurring && <TransferToggle value={incTransfer} onChange={setIncTransfer} />}
      </CompactModal>

      {/* ── ADD VARIABLE EXPENSE modal ────────────────────────────────────── */}
      <CompactModal
        open={activeModal === 'variable'} onClose={closeModal}
        icon={ArrowDown} iconColor="#FB7185" iconBg="rgba(251,113,133,.16)"
        title={t.expenses.variable.addTitle}
        submitLabel={t.fab.saveExpense}
        onSubmit={saveVariable}
        submitDisabled={varTransfer ? !varAmt : varNewCatMode ? !varNewCatName.trim() || !varAmt : !varCatId || !varAmt}
        submitHint={!varAmt ? t.common.needAmount : varNewCatMode ? t.common.needName : t.common.needCategory}
        autoFocusAmount
      >
        {typeSwitch}
        <AmountField value={varAmt} onChange={setVarAmt} accent="#FB7185" />
        <NameField label={t.expenses.variable.nameLabel} placeholder={t.expenses.variable.namePlaceholderShort} value={varNote} onChange={setVarNote} />
        <SuggestedCategoryHint name={categoryName(varSuggestion.suggestedId)} />

        {varTransfer ? null : !varNewCatMode ? (
          <CategoryPicker
            categories={quickCategories} selectedId={varCatId}
            onPick={id => { varSuggestion.pickedManually(); setVarCatId(id) }}
            extra={<CategoryCircle icon={Plus} label={t.expenses.variable.newCategory} selected={false} onClick={() => setVarNewCatMode(true)} />}
          />
        ) : (
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text" placeholder={t.expenses.variable.newCategoryName}
              value={varNewCatName}
              onChange={e => setVarNewCatName(e.target.value)}
              style={{ ...finputStyle, flex: 1 }}
            />
            <button className="hit-44" aria-label={t.common.cancel} title={t.common.cancel}
              type="button"
              onClick={() => { setVarNewCatMode(false); setVarNewCatName('') }}
              style={{ width: 38, borderRadius: 12, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-lo)', cursor: 'pointer', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {liveLimit != null && liveLimit > 0 && (
          <BudgetPreview name={liveBudget?.categoryName ?? ''} spent={liveSpent} limit={liveLimit} showAfter={liveVarAmt > 0} shared={sharedNow && withTyped(sharedNow, liveVarAmt)} />
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <DateInput compact quick value={varDate} onChange={setVarDate} />
          {canTransfer && <TransferToggle value={varTransfer} onChange={setVarTransfer} />}
        </div>
        {!varTransfer && <TagPicker tags={tags} value={varTagId} onChange={setVarTagId} />}
      </CompactModal>

      {/* ── ADD FIXED EXPENSE modal ───────────────────────────────────────── */}
      <CompactModal
        open={activeModal === 'fixed'} onClose={closeModal}
        icon={Repeat} iconColor="#FBBF24" iconBg="rgba(251,191,36,.16)"
        title={t.expenses.fixed.newTitle}
        submitLabel={t.fab.saveFixed}
        onSubmit={saveFixed}
        submitDisabled={!fixLabel.trim() || !fixAmt}
        submitHint={!fixAmt ? t.common.needAmount : t.common.needName}
        autoFocusAmount
      >
        {typeSwitch}
        <AmountField value={fixAmt} onChange={setFixAmt} accent="#FBBF24" />
        <input
          type="text" placeholder={t.expenses.fixed.namePlaceholder}
          value={fixLabel}
          onChange={e => setFixLabel(e.target.value)}
          style={finputStyle}
        />
        {categories.length > 0 && (
          <CategoryPicker
            categories={quickCategories} selectedId={fixCatId}
            onPick={id => { fixSuggestion.pickedManually(); setFixCatId(prev => prev === id ? '' : id) }}
          />
        )}
        <SuggestedCategoryHint name={categoryName(fixSuggestion.suggestedId)} />
        {/* How often, all three visible (as in the Fixné page form); the
            chip that cycled on tap hid quarterly / yearly */}
        <div role="group" aria-label={t.expenses.fixed.periodLabel} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {([[1, t.expenses.fixed.periodMonthly], [3, t.expenses.fixed.periodQuarterly], [12, t.expenses.fixed.periodYearly]] as const).map(([value, text]) => (
            <button
              key={value}
              type="button"
              aria-pressed={fixPeriod === value}
              onClick={() => setFixPeriod(value)}
              style={{ padding: '7px 12px', borderRadius: 99, fontFamily: "'Manrope', sans-serif", fontSize: 13, fontWeight: 600, cursor: 'pointer', ...chipColors(fixPeriod === value) }}
            >{text}</button>
          ))}
          {fixPeriod !== 1 && (
            <select
              aria-label={t.expenses.fixed.anchorLabel}
              value={fixAnchor}
              onChange={e => setFixAnchor(Number(e.target.value))}
              style={{ padding: '7px 10px', borderRadius: 12, border: '1px solid transparent', background: 'var(--aurora-glass)', color: 'var(--aurora-hi)', fontFamily: "'Manrope', sans-serif", fontSize: 13, colorScheme: 'var(--aurora-color-scheme)' }}
            >
              {t.months.map((name, i) => <option key={name} value={i + 1}>{t.expenses.fixed.anchorLabel}: {name}</option>)}
            </select>
          )}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div role="group" aria-label={t.expenses.fixed.dayLabel} style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--aurora-glass)', border: '1px solid transparent', borderRadius: 12, padding: '6px 10px' }}>
            <button
              type="button"
              className="hit-44"
              aria-label={t.common.dayDecrease}
              onClick={() => setFixDay(d => String(Math.max(1, parseInt(d || '1') - 1)))}
              style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--aurora-gline)', border: 'none', color: 'var(--aurora-hi)', fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >−</button>
            <span style={{ fontFamily: "'Manrope', sans-serif", fontSize: 13, color: 'var(--aurora-lo)', fontWeight: 600 }}>{t.expenses.fixed.dayShort}</span>
            <input
              type="text"
              inputMode="numeric"
              className="day-stepper-input"
              aria-label={t.expenses.fixed.dayLabel}
              value={fixDay}
              onFocus={e => e.currentTarget.select()}
              onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 2); setFixDay(v && parseInt(v) > 31 ? '31' : v) }}
              onBlur={() => { if (!fixDay || parseInt(fixDay) < 1) setFixDay('1') }}
            />
            <button
              type="button"
              className="hit-44"
              aria-label={t.common.dayIncrease}
              onClick={() => setFixDay(d => String(Math.min(31, parseInt(d || '1') + 1)))}
              style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--aurora-gline)', border: 'none', color: 'var(--aurora-hi)', fontFamily: "'Outfit', sans-serif", fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >+</button>
          </div>
        </div>
        {/* A new fixed expense is dated today and counts from this month on;
            a quarterly / yearly one counts in its payment months. */}
        {fixPeriod === 1 && <ValidFromHint date={todayISO()} />}
      </CompactModal>

      {/* ── ADD CATEGORY modal ────────────────────────────────────────────── */}
      <CompactModal
        open={activeModal === 'category'} onClose={closeModal}
        icon={Tag} iconColor="var(--aurora-violet)" iconBg="color-mix(in srgb, var(--aurora-violet) 16%, transparent)"
        title={t.expenses.categories.newTitle}
        submitLabel={t.fab.saveCategory}
        onSubmit={saveCategory}
        submitDisabled={!catName.trim()}
        submitHint={t.common.needName}
      >
        <input
          type="text" placeholder={t.expenses.categories.namePlaceholder}
          value={catName}
          onChange={e => setCatName(e.target.value)}
          style={finputStyle}
        />

        <div style={{ display: 'flex', gap: 10, overflowX: 'auto', padding: '2px 2px 4px' }}>
          {PRESET_ICONS.map((em, i) => {
            const Icon = CATEGORY_ICON_MAP[em] ?? Tag
            const selected = catIcon === em
            return (
              <button
                key={em}
                type="button"
                aria-label={t.common.iconOption.replace('{n}', String(i + 1))}
                aria-pressed={selected}
                onClick={() => setCatIcon(em)}
                style={{
                  width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: selected ? catColor : 'var(--aurora-glass)',
                  border: selected ? '1px solid transparent' : '1px solid transparent',
                  cursor: 'pointer', transition: 'all 0.12s',
                }}
              >
                <Icon size={17} color={selected ? '#fff' : 'var(--aurora-lo)'} strokeWidth={1.8} />
              </button>
            )
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--aurora-faint)', fontWeight: 700, fontFamily: "'Manrope', sans-serif", marginRight: 2 }}>{t.expenses.categories.colorLabel}</span>
          {PRESET_COLORS.map(c => (
            <button
              key={c}
              type="button"
              onClick={() => setCatColor(c)}
              style={{
                width: 22, height: 22, borderRadius: '50%', background: c,
                border: 'none', cursor: 'pointer', flexShrink: 0,
                boxShadow: catColor === c ? `0 0 0 2px var(--aurora-panel), 0 0 0 4px ${c}` : 'none',
                transition: 'box-shadow 0.15s',
              }}
            />
          ))}
        </div>

        <AmountInput
          placeholder={`${t.expenses.categories.limitLabel} · ${t.expenses.categories.limitOptional}`}
          value={catBudgetLimit}
          onValueChange={setCatBudgetLimit}
          style={finputStyle}
        />
      </CompactModal>

      {/* ── ADD SAVINGS GOAL modal ────────────────────────────────────────── */}
      <CompactModal
        open={activeModal === 'savings'} onClose={closeModal}
        icon={PiggyBank} iconColor="var(--aurora-violet)" iconBg="color-mix(in srgb, var(--aurora-violet) 16%, transparent)"
        title={t.savings.addTitle}
        submitLabel={t.fab.saveSavings}
        onSubmit={saveSavingsGoal}
        submitDisabled={!savName.trim() || !savTarget}
        autoFocusAmount
      >
        {typeSwitch}
        <input
          type="text" placeholder={t.savings.namePlaceholder}
          value={savName}
          onChange={e => setSavName(e.target.value)}
          style={finputStyle}
        />

        <div style={{ display: 'flex', gap: 10, overflowX: 'auto', padding: '2px 2px 4px' }}>
          {SAVINGS_PRESET_ICONS.map((em, i) => {
            const Icon = SAVINGS_ICON_MAP[em] ?? PiggyBank
            const selected = savIcon === em
            return (
              <button
                key={em}
                type="button"
                aria-label={t.common.iconOption.replace('{n}', String(i + 1))}
                aria-pressed={selected}
                onClick={() => setSavIcon(em)}
                style={{
                  width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  background: selected ? '#A855F7' : 'var(--aurora-glass)',
                  border: selected ? '1px solid transparent' : '1px solid transparent',
                  cursor: 'pointer', transition: 'all 0.12s',
                }}
              >
                <Icon size={17} color={selected ? '#fff' : 'var(--aurora-lo)'} strokeWidth={1.8} />
              </button>
            )
          })}
        </div>

        <AmountField value={savTarget} onChange={setSavTarget} accent="var(--aurora-violet)" />

        <DateInput compact value={savDeadline} onChange={setSavDeadline} />
      </CompactModal>
    </>
  )
}
