// V1: the year of Ročný prehľad as an A4 PDF, built in the browser with jsPDF
// (lazy-loaded with the embedded Unicode font, like pdfExport.ts); nothing goes
// to the server. Header, four figures, the months as a bar chart, the months
// table and the expense categories with their share.

export interface AnnualPdfMonth {
  label: string
  income: number
  expense: number
  /** Before tracking or with no data: drawn as an empty slot in the chart. */
  empty: boolean
}

export interface AnnualPdfOptions {
  title: string          // "Rodina Bližňákovci · 2026"
  generated: string      // "Finvu · 9. 12. 2026"
  fileName: string
  locale: string
  currency: string
  /** All twelve months for the chart */
  chart: AnnualPdfMonth[]
  /** Months for the table (from the first one with data) */
  table: AnnualPdfMonth[]
  categories: { name: string; total: number }[]
  totals: { income: number; expense: number; rate: number | null }
  labels: {
    income: string; expense: string; balance: string; rate: string
    month: string; total: string; category: string; amount: string; share: string
  }
}

const INK: [number, number, number] = [22, 24, 38]
const MUTED: [number, number, number] = [112, 116, 134]
const LINE: [number, number, number] = [226, 228, 236]
const TILE: [number, number, number] = [243, 244, 248]
const GREEN: [number, number, number] = [16, 150, 100]
const RED: [number, number, number] = [214, 48, 64]
const BAR_IN: [number, number, number] = [52, 196, 140]
const BAR_OUT: [number, number, number] = [150, 158, 182]

export async function generateAnnualPdf(o: AnnualPdfOptions): Promise<void> {
  const [{ jsPDF }, { ROBOTO_REGULAR_B64, ROBOTO_BOLD_B64 }] = await Promise.all([import('jspdf'), import('./pdfFont')])
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  doc.addFileToVFS('Roboto-Regular.ttf', ROBOTO_REGULAR_B64)
  doc.addFont('Roboto-Regular.ttf', 'Roboto', 'normal')
  doc.addFileToVFS('Roboto-Bold.ttf', ROBOTO_BOLD_B64)
  doc.addFont('Roboto-Bold.ttf', 'Roboto', 'bold')

  const W = doc.internal.pageSize.getWidth()
  const H = doc.internal.pageSize.getHeight()
  const M = 44
  const R = W - M
  const num = (v: number, digits = 2) => new Intl.NumberFormat(o.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)
  const money0 = (v: number) => new Intl.NumberFormat(o.locale, { style: 'currency', currency: o.currency, maximumFractionDigits: 0 }).format(v)
  // Plain hyphen: the embedded Roboto subset has no U+2212 minus sign
  const signed = (v: number, f: (n: number) => string) => `${v >= 0 ? '+' : '-'}${f(Math.abs(v))}`
  const font = (bold: boolean, size: number, color: [number, number, number] = INK) => {
    doc.setFont('Roboto', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(...color)
  }
  const fit = (text: string, maxW: number) => {
    if (doc.getTextWidth(text) <= maxW) return text
    let s = text
    while (s.length > 1 && doc.getTextWidth(s + '…') > maxW) s = s.slice(0, -1)
    return s + '…'
  }
  let y = M
  const ensure = (h: number) => { if (y + h > H - M) { doc.addPage(); y = M } }

  // ── Header ──
  font(true, 20)
  doc.text(fit(o.title, R - M - 140), M, y + 16)
  font(false, 9, MUTED)
  doc.text(o.generated, R, y + 14, { align: 'right' })
  y += 40

  // ── Four figures ──
  const balance = o.totals.income - o.totals.expense
  const tiles: [string, string, [number, number, number]][] = [
    [o.labels.income, money0(o.totals.income), GREEN],
    [o.labels.expense, money0(o.totals.expense), INK],
    [o.labels.balance, signed(balance, money0), balance >= 0 ? GREEN : RED],
    [o.labels.rate, o.totals.rate === null ? '—' : `${o.totals.rate} %`, INK],
  ]
  const gap = 8
  const tw = (R - M - gap * 3) / 4
  tiles.forEach(([label, value, color], i) => {
    const x = M + i * (tw + gap)
    doc.setFillColor(...TILE); doc.roundedRect(x, y, tw, 46, 6, 6, 'F')
    font(false, 8.5, MUTED); doc.text(label, x + 10, y + 16)
    font(true, 13, color); doc.text(fit(value, tw - 20), x + 10, y + 35)
  })
  y += 46 + 22

  // ── Months chart (January–December) ──
  const chartH = 120
  const max = Math.max(1, ...o.chart.map(m => Math.max(m.income, m.expense)))
  const slot = (R - M) / 12
  const bw = Math.min(14, (slot - 8) / 2)
  doc.setDrawColor(...LINE); doc.setLineWidth(0.6); doc.line(M, y + chartH, R, y + chartH)
  o.chart.forEach((m, i) => {
    const cx = M + i * slot + slot / 2
    if (!m.empty) {
      const hi = (m.income / max) * (chartH - 4)
      const he = (m.expense / max) * (chartH - 4)
      doc.setFillColor(...BAR_IN); if (hi > 0) doc.rect(cx - bw - 1, y + chartH - hi, bw, hi, 'F')
      doc.setFillColor(...BAR_OUT); if (he > 0) doc.rect(cx + 1, y + chartH - he, bw, he, 'F')
    }
    font(false, 7.5, MUTED); doc.text(m.label.slice(0, 3), cx, y + chartH + 11, { align: 'center' })
  })
  // legend
  font(false, 8, MUTED)
  doc.setFillColor(...BAR_IN); doc.rect(M, y + chartH + 20, 7, 7, 'F'); doc.text(o.labels.income, M + 11, y + chartH + 26.5)
  const lx = M + 15 + doc.getTextWidth(o.labels.income) + 12
  doc.setFillColor(...BAR_OUT); doc.rect(lx, y + chartH + 20, 7, 7, 'F'); doc.text(o.labels.expense, lx + 11, y + chartH + 26.5)
  y += chartH + 48

  // ── Table helper ──
  const table = (cols: { title: string; x: number; align: 'left' | 'right' }[], rows: { cells: string[]; colors?: ([number, number, number] | undefined)[]; bold?: boolean }[]) => {
    const head = () => {
      font(true, 8.5)
      cols.forEach(c => doc.text(c.title, c.x, y + 10, { align: c.align }))
      y += 16; doc.setDrawColor(...LINE); doc.line(M, y, R, y)
    }
    ensure(40); head()
    for (const r of rows) {
      if (y + 20 > H - M) { doc.addPage(); y = M; head() }
      if (r.bold) { doc.setDrawColor(...INK); doc.setLineWidth(0.8); doc.line(M, y, R, y); doc.setLineWidth(0.6) }
      cols.forEach((c, i) => {
        font(!!r.bold, 9, r.colors?.[i] ?? INK)
        const maxW = i === 0 ? (cols[1].x - c.x - 90) : 120
        doc.text(fit(r.cells[i], maxW), c.x, y + 13, { align: c.align })
      })
      y += 19
      if (!r.bold) { doc.setDrawColor(...LINE); doc.line(M, y, R, y) }
    }
  }

  // ── Months table ──
  const mCols = [
    { title: o.labels.month, x: M, align: 'left' as const },
    { title: o.labels.income, x: M + 280, align: 'right' as const },
    { title: o.labels.expense, x: M + 380, align: 'right' as const },
    { title: o.labels.balance, x: R, align: 'right' as const },
  ]
  table(mCols, [
    ...o.table.map(m => {
      const b = m.income - m.expense
      return { cells: [m.label, num(m.income), num(m.expense), signed(b, v => num(v))], colors: [undefined, undefined, undefined, b < 0 ? RED : undefined] }
    }),
    { cells: [o.labels.total, num(o.totals.income), num(o.totals.expense), signed(balance, v => num(v))], bold: true, colors: [undefined, undefined, undefined, balance < 0 ? RED : undefined] },
  ])
  y += 22

  // ── Expense categories ──
  if (o.categories.length > 0) {
    const all = o.categories.reduce((s, c) => s + c.total, 0) || 1
    table([
      { title: o.labels.category, x: M, align: 'left' },
      { title: o.labels.amount, x: R - 60, align: 'right' },
      { title: o.labels.share, x: R, align: 'right' },
    ], o.categories.map(c => ({ cells: [c.name, num(c.total), String(Math.round((c.total / all) * 100))] })))
  }

  doc.save(o.fileName)
}
