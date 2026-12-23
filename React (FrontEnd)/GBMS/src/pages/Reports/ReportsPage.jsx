import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, ChevronLeft, ChevronRight, Download, FileChartColumn, Search } from 'lucide-react'
import { reportsService } from '../../services/reportsService'

const PAGE_SIZE = 25
const currentMonth = () => {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}
const currentYear = () => String(new Date().getFullYear())

function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function weekEndDate(startDate) {
  if (!startDate) return ''
  const end = new Date(`${startDate}T12:00:00`)
  end.setDate(end.getDate() + 6)
  return localDate(end)
}

const money = (value) => value == null ? 'Not available' : `PKR ${Number(value).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const number = (value) => Number(value || 0).toLocaleString('en-PK', { maximumFractionDigits: 3 })
const dateLabel = (value) => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString('en-PK', { year: 'numeric', month: 'short', day: 'numeric' }) : '—'
const quoteCsv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
const safeCsvText = (value) => /^[=+\-@\t\r]/.test(String(value ?? '')) ? `'${value}` : value

function getPeriodParams(period, fields) {
  if (period === 'weekly') {
    return { period, start_date: fields.weekStart }
  }
  if (period === 'monthly') {
    const [year, month] = fields.month.split('-')
    return { period, year, month }
  }
  if (period === 'yearly') return { period, year: fields.year }
  return { period: 'custom', start_date: fields.startDate, end_date: fields.endDate }
}

function StatCard({ title, value, detail, tone = 'blue' }) {
  const tones = {
    blue: 'bg-sky-50 text-sky-700', green: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-700', slate: 'bg-slate-100 text-slate-600',
  }
  return <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
    <div className={`mb-4 grid h-9 w-9 place-items-center rounded-xl ${tones[tone]}`}><BarChart3 size={18} /></div>
    <p className="text-sm text-slate-500">{title}</p><p className="mt-1 break-words text-xl font-semibold text-slate-900">{value}</p>
    {detail && <p className="mt-2 text-xs leading-5 text-slate-500">{detail}</p>}
  </article>
}

function TrendChart({ items }) {
  if (!items.length) return <div className="grid h-52 place-items-center text-sm text-slate-500">No received purchases in this period.</div>
  const width = 720
  const height = 230
  const left = 48
  const right = 18
  const top = 16
  const bottom = 34
  const max = Math.max(...items.map((item) => item.amount), 1)
  const points = items.map((item, index) => {
    const x = left + (items.length === 1 ? (width - left - right) / 2 : index * (width - left - right) / (items.length - 1))
    const y = top + (height - top - bottom) * (1 - item.amount / max)
    return `${x},${y}`
  }).join(' ')
  return <div className="overflow-x-auto">
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Received purchase value trend" className="h-52 min-w-[560px] w-full">
      {[0, 0.5, 1].map((ratio) => <g key={ratio}><line x1={left} x2={width - right} y1={top + (height - top - bottom) * ratio} y2={top + (height - top - bottom) * ratio} stroke="#e2e8f0" strokeDasharray="4 5" /><text x={left - 8} y={top + (height - top - bottom) * ratio + 4} textAnchor="end" fontSize="10" fill="#64748b">{Math.round(max * (1 - ratio)).toLocaleString('en-PK')}</text></g>)}
      <polyline fill="none" stroke="#1976aa" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={points} />
      {items.map((item, index) => {
        const x = left + (items.length === 1 ? (width - left - right) / 2 : index * (width - left - right) / (items.length - 1))
        const y = top + (height - top - bottom) * (1 - item.amount / max)
        return <circle key={item.period_start} cx={x} cy={y} r="4" fill="white" stroke="#1976aa" strokeWidth="2" />
      })}
    </svg>
    <div className="mt-2 flex justify-between gap-3 text-xs text-slate-500"><span>{dateLabel(items[0].period_start)}</span>{items.length > 1 && <span>{dateLabel(items.at(-1).period_start)}</span>}</div>
  </div>
}

export default function ReportsPage() {
  const [period, setPeriod] = useState('monthly')
  const [fields, setFields] = useState({ month: currentMonth(), year: currentYear(), weekStart: localDate(), startDate: '', endDate: '' })
  const [offset, setOffset] = useState(0)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState({ by: 'date', direction: 'desc' })
  const [summary, setSummary] = useState(null)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [trend, setTrend] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const requestGeneration = useRef(0)
  const periodParams = useMemo(() => getPeriodParams(period, fields), [period, fields])
  const weekEnd = useMemo(() => weekEndDate(fields.weekStart), [fields.weekStart])

  const load = useCallback(async () => {
    const generation = ++requestGeneration.current
    if (period === 'custom' && (!fields.startDate || !fields.endDate)) {
      setError('')
      setSummary(null)
      setRows([])
      setTotal(0)
      setTrend(null)
      setLoading(false)
      return
    }
    if (period === 'custom' && fields.endDate < fields.startDate) {
      setSummary(null)
      setRows([])
      setTotal(0)
      setTrend(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      const [nextSummary, nextRows, nextTrend] = await Promise.all([
        reportsService.summary(periodParams),
        reportsService.transactions({ ...periodParams, search, sort_by: sort.by, direction: sort.direction, limit: PAGE_SIZE, offset }),
        reportsService.trends(periodParams),
      ])
      if (generation !== requestGeneration.current) return
      setSummary(nextSummary)
      setRows(nextRows.items)
      setTotal(nextRows.total)
      setTrend(nextTrend)
    } catch (failure) {
      if (generation !== requestGeneration.current) return
      setError(failure.message || 'Could not load company reports.')
    } finally {
      if (generation === requestGeneration.current) setLoading(false)
    }
  }, [fields.endDate, fields.startDate, offset, period, periodParams, search, sort])

  useEffect(() => {
    const timer = window.setTimeout(() => { void load() }, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const applySearch = (event) => {
    event.preventDefault()
    setOffset(0)
    setSearch(searchInput.trim())
  }
  const changeSort = (by) => {
    setOffset(0)
    setSort((current) => ({ by, direction: current.by === by && current.direction === 'asc' ? 'desc' : 'asc' }))
  }
  const exportCsv = () => {
    const lines = [
      ['Date', 'Reference', 'Category', 'Description', 'Supplier', 'Type', 'Quantity', 'Unit', 'Amount', 'Status'],
      ...rows.map((row) => [dateLabel(row.date), row.reference_number, row.category, row.description, row.supplier_name, row.transaction_type, row.quantity, row.unit_code, row.amount, row.status]),
    ]
    const csv = lines.map((line) => line.map((value) => quoteCsv(safeCsvText(value))).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `gbms-received-purchases-page-${Math.floor(offset / PAGE_SIZE) + 1}.csv`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  const page = Math.floor(offset / PAGE_SIZE) + 1
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const receipt = summary?.received_purchases
  const commitments = summary?.open_purchase_commitments
  const canShowTrend = trend?.complete && receipt?.status === 'available'

  return <div className="mx-auto max-w-[1500px] space-y-6">
    <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
      <div><p className="text-xs font-semibold uppercase tracking-[0.14em] text-sky-700">COMPANY OPERATIONS</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Company Reports</h1><p className="mt-2 max-w-2xl text-sm text-slate-600">Review recorded goods receipts and open purchasing commitments for your company.</p></div>
      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <label className="min-w-36 text-xs font-medium text-slate-600">Report period<select className="select select-bordered mt-1 w-full bg-white text-sm" value={period} onChange={(event) => { setPeriod(event.target.value); setOffset(0) }}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option><option value="custom">Custom date range</option></select></label>
        {period === 'weekly' && <><label className="text-xs font-medium text-slate-600">Week start date<input aria-label="Select first date of report week" type="date" value={fields.weekStart} onChange={(event) => { setFields((value) => ({ ...value, weekStart: event.target.value })); setOffset(0) }} className="input input-bordered mt-1 bg-white text-sm" /></label><p className="self-center pb-1 text-xs text-slate-500">Includes {fields.weekStart ? `${dateLabel(fields.weekStart)} through ${dateLabel(weekEnd)}` : 'the selected date and next 6 days'}</p></>}
        {period === 'monthly' && <label className="text-xs font-medium text-slate-600">Month<input aria-label="Select month" type="month" value={fields.month} onChange={(event) => { setFields((value) => ({ ...value, month: event.target.value })); setOffset(0) }} className="input input-bordered mt-1 bg-white text-sm" /></label>}
        {period === 'yearly' && <label className="text-xs font-medium text-slate-600">Year<input aria-label="Select year" type="number" min="1900" max="9998" value={fields.year} onChange={(event) => { setFields((value) => ({ ...value, year: event.target.value })); setOffset(0) }} className="input input-bordered mt-1 w-28 bg-white text-sm" /></label>}
        {period === 'custom' && <><label className="text-xs font-medium text-slate-600">Start date<input type="date" value={fields.startDate} onChange={(event) => { setFields((value) => ({ ...value, startDate: event.target.value })); setOffset(0) }} className="input input-bordered mt-1 bg-white text-sm" /></label><label className="text-xs font-medium text-slate-600">End date<input type="date" value={fields.endDate} onChange={(event) => { setFields((value) => ({ ...value, endDate: event.target.value })); setOffset(0) }} className="input input-bordered mt-1 bg-white text-sm" /></label></>}
        <button type="button" disabled={loading || Boolean(error)} onClick={exportCsv} className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50" title={rows.length ? 'Export the rows on this page' : 'Export a CSV with column headers for this empty page'}><Download size={16} /> Export page</button>
      </div>
    </header>

    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}<button type="button" onClick={load} className="ml-3 font-semibold underline">Retry</button></div>}
    {period === 'custom' && fields.startDate && fields.endDate && fields.endDate < fields.startDate && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">End date must be on or after start date.</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
      <StatCard title="Total sales" value="Not tracked" detail="Sales transactions are not recorded." tone="slate" />
      <StatCard title="Received purchases" value={loading && !summary ? 'Loading…' : money(receipt?.amount)} detail={receipt?.status === 'incomplete' ? `${receipt.missing_cost_line_count} receipt line(s) lack a cost; total hidden.` : `${number(receipt?.receipt_count)} receipts · ${number(receipt?.line_count)} item lines`} tone="green" />
      <StatCard title="Total expenses" value="Not tracked" detail="Expense transactions are not recorded." tone="slate" />
      <StatCard title="Net difference" value="Not available" detail="Sales and expense data are required for this calculation." tone="slate" />
      <StatCard title="Transactions" value={loading && !summary ? 'Loading…' : number(summary?.transactions.count)} detail="Recorded goods receipt item lines." tone="blue" />
      <StatCard title="Employees" value="Not tracked" detail="Worker login accounts do not represent a full employee directory." tone="amber" />
    </div>

    <section className="grid gap-4 xl:grid-cols-[minmax(0,1.65fr)_minmax(280px,0.85fr)]">
      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><div className="mb-3 flex items-start gap-3"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-700"><FileChartColumn size={18} /></span><div><h2 className="font-semibold text-slate-900">Received purchase trend</h2><p className="mt-1 text-xs text-slate-500">Recorded receipt value only. This is not cash paid or profit.</p></div></div>
        {loading ? <div className="grid h-52 place-items-center text-sm text-slate-500">Loading report data…</div> : canShowTrend ? <TrendChart items={trend.items} /> : <div className="grid min-h-52 place-items-center rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">{receipt?.status === 'incomplete' ? 'The trend is hidden because some received lines have no recorded unit cost.' : 'No trend chart is available for this period.'}</div>}
      </article>
      <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"><p className="text-xs font-semibold uppercase tracking-wide text-sky-700">PURCHASING CONTEXT</p><h2 className="mt-2 text-lg font-semibold text-slate-900">Open commitments</h2><p className="mt-1 text-sm text-slate-500">Remaining value on submitted and partially received purchase orders dated in this period.</p><p className="mt-6 text-2xl font-semibold text-slate-900">{loading && !summary ? 'Loading…' : money(commitments?.amount)}</p>{commitments?.missing_cost_line_count > 0 && <p className="mt-2 text-xs text-amber-700">Some order lines have no recorded cost; this amount may be incomplete.</p>}<p className="mt-3 text-xs leading-5 text-slate-500">Commitments are shown separately and are not included in received purchase totals.</p></article>
    </section>

    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"><div><h2 className="font-semibold text-slate-900">Goods receipt transactions</h2><p className="mt-1 text-xs text-slate-500">Actual recorded received items for the selected period.</p></div><form onSubmit={applySearch} className="flex gap-2"><label className="sr-only" htmlFor="report-search">Search receipts</label><input id="report-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search reference, supplier, item…" className="input input-bordered min-w-0 bg-white sm:w-72" /><button type="submit" className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm hover:bg-slate-50"><Search size={15} /> Search</button></form></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>{[['date', 'Date'], ['reference', 'Reference'], ['category', 'Category'], ['description', 'Description'], ['supplier', 'Supplier'], ['amount', 'Amount'], ['status', 'Status']].map(([key, label]) => <th key={key} scope="col" className="px-4 py-3"><button type="button" onClick={() => changeSort(key)} className="font-semibold hover:text-sky-700">{label}{sort.by === key ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : ''}</button></th>)}<th scope="col" className="px-4 py-3">Transaction type</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{loading ? <tr><td colSpan="8" className="h-44 text-center text-slate-500">Loading transactions…</td></tr> : rows.length ? rows.map((row, index) => <tr key={`${row.reference_number}-${row.sku}-${row.date}-${index}`} className="hover:bg-slate-50"><td className="whitespace-nowrap px-4 py-3 text-slate-600">{dateLabel(row.date)}</td><td className="px-4 py-3 font-mono text-xs text-slate-700">{row.reference_number}</td><td className="px-4 py-3 text-slate-600">{row.category === 'RAW_MATERIAL' ? 'Raw material' : row.category === 'FINISHED_GOOD' ? 'Finished good' : row.category}</td><td className="px-4 py-3"><span className="font-medium text-slate-900">{row.description}</span><span className="block text-xs text-slate-500">{row.sku} · {number(row.quantity)} {row.unit_code}</span></td><td className="px-4 py-3 text-slate-600">{row.supplier_name}</td><td className="whitespace-nowrap px-4 py-3 font-medium text-slate-800">{money(row.amount)}</td><td className="px-4 py-3"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{row.status}</span></td><td className="px-4 py-3 text-slate-600">Received purchase</td></tr>) : <tr><td colSpan="8" className="h-48 text-center"><div className="mx-auto grid max-w-sm justify-items-center px-4"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-100 text-slate-500"><FileChartColumn size={20} /></span><p className="mt-3 font-medium text-slate-800">No receipt transactions found</p><p className="mt-1 text-sm text-slate-500">Try another period or search term.</p></div></td></tr>}</tbody></table></div>
      <footer className="flex flex-col gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between"><span>{loading ? 'Updating…' : total ? `${offset + 1}–${Math.min(offset + PAGE_SIZE, total)} of ${number(total)} receipt lines` : '0 receipt lines'}</span><div className="flex items-center gap-2"><span className="mr-2 text-xs">Page {page} of {pages}</span><button type="button" aria-label="Previous page" disabled={offset === 0 || loading} onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 disabled:opacity-40"><ChevronLeft size={17} /></button><button type="button" aria-label="Next page" disabled={offset + PAGE_SIZE >= total || loading} onClick={() => setOffset((value) => value + PAGE_SIZE)} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 disabled:opacity-40"><ChevronRight size={17} /></button></div></footer>
    </section>
    <p className="text-xs leading-5 text-slate-500">Currency follows the existing GBMS PKR display convention; no company-specific currency setting was found. Sales, expenses, accounting profit, and employee counts are omitted because those records are not currently tracked.</p>
  </div>
}
