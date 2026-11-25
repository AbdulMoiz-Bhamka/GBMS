import { useCallback, useEffect, useState } from 'react'
import { Check, Printer, RefreshCw, X } from 'lucide-react'
import { materialHandlingService } from '../../services/materialHandlingService'

function safe(value) { return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) }

function printLabel(label) {
  const page = window.open('', '_blank', 'width=520,height=420')
  if (!page) return false
  page.document.write(`<!doctype html><html><head><title>Material label</title><style>@page{margin:8mm}.label{font:14px Arial;color:#172b3a;border:1px solid #cbd5e1;border-radius:8px;padding:18px;width:330px}h1{font-size:18px}small{color:#475569}img{width:100%;height:72px;object-fit:contain}</style></head><body><article class="label"><small>GBMS · ${safe(label.request_type.replaceAll('_', ' '))}</small><h1>${safe(label.product_name)}</h1><p>SKU: ${safe(label.sku)}</p><p>Quantity: ${safe(label.quantity)} ${safe(label.unit_code)}</p><img src="data:image/svg+xml;base64,${label.barcode_svg_base64}"/><p>${safe(label.barcode_value)}</p><small>From: ${safe(label.source_barcode)}</small></article><script>window.onload=()=>window.print()</script></body></html>`)
  page.document.close()
  return true
}

export default function MaterialRequestsPage() {
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [statusFilter, setStatusFilter] = useState('PENDING')
  const load = useCallback(async () => {
    setError('')
    try { const result = await materialHandlingService.pending(statusFilter); setItems(result.items || []) }
    catch (failure) { setError(failure.message || 'Could not load barcode requests. Apply the prepared database migration first.') }
  }, [statusFilter])
  useEffect(() => {
    const timer = window.setTimeout(load, 0)
    return () => window.clearTimeout(timer)
  }, [load])

  async function review(item, decision) {
    setBusy(true); setNotice(''); setError('')
    try {
      await materialHandlingService.review(item.request_id, decision)
      if (decision === 'APPROVE') {
        const label = await materialHandlingService.label(item.request_id)
        const printed = printLabel(label)
        setNotice(printed ? `Approved and sent ${label.barcode_value} to print.` : 'Approved. Allow pop-ups to print the new label.')
        setStatusFilter('APPROVED')
      } else setNotice('Request rejected.')
      await load()
    } catch (failure) { setError(failure.message || 'Could not review this request.') }
    finally { setBusy(false) }
  }

  return <main className="mx-auto max-w-6xl space-y-5 p-5 sm:p-7"><header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-widest text-sky-700">Inventory operations</p><h1 className="mt-2 text-3xl font-semibold">Material barcode requests</h1><p className="mt-1 text-sm text-slate-500">Verify the material and quantity before approving a new physical-unit label.</p></div><button onClick={load} className="btn btn-outline"><RefreshCw size={16} /> Refresh</button></header>
    {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}{error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex justify-end border-b p-3"><label className="text-sm text-slate-600">Request status <select className="select select-bordered select-sm ml-2 bg-white" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option><option value="ALL">All</option></select></label></div><div className="overflow-x-auto"><table className="table"><thead><tr><th>Material / source</th><th>Requested by</th><th>Type</th><th>Quantity</th><th>Supplier / PO</th><th>Note</th><th>Actions</th></tr></thead><tbody>{items.map((item) => <tr key={item.request_id}><td><strong>{item.product_name}</strong><small className="block font-mono text-slate-500">{item.sku} · {item.source_barcode}</small></td><td>{item.requested_by}</td><td>{item.request_type.replaceAll('_', ' ')}</td><td>{item.quantity} {item.unit_code}<small className="block text-slate-500">source has {item.source_quantity}</small></td><td>{item.supplier_name || '—'}<small className="block text-slate-500">{item.purchase_order_number || ''}</small></td><td>{item.note || '—'}</td><td><div className="flex flex-wrap gap-2">{item.status === 'PENDING' && <><button disabled={busy} onClick={() => review(item, 'APPROVE')} className="btn btn-primary btn-sm"><Check size={15} /> Approve & print</button><button disabled={busy} onClick={() => review(item, 'REJECT')} className="btn btn-outline btn-sm" aria-label="Reject request"><X size={15} /></button></>}{item.status === 'APPROVED' && <button disabled={busy} onClick={async () => { try { printLabel(await materialHandlingService.label(item.request_id)) } catch (failure) { setError(failure.message) } }} className="btn btn-outline btn-sm"><Printer size={15} /> Reprint</button>}</div><small className="mt-1 block text-slate-500">{item.status}</small></td></tr>)}{!items.length && <tr><td colSpan="7" className="py-12 text-center text-slate-500">No barcode requests found.</td></tr>}</tbody></table></div></section>
  </main>
}
