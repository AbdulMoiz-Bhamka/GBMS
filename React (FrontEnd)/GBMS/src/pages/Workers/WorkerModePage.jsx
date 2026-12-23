import { useCallback, useEffect, useRef, useState } from 'react'
import { Barcode, Camera, CheckCircle2, LoaderCircle, LogOut, PackageCheck, ScanLine } from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { materialHandlingService } from '../../services/materialHandlingService'
import useScrollReveal from '../../hooks/useScrollReveal'

export default function WorkerModePage() {
  const { user, logout } = useAuth()
  const canRemainder = user?.permissions?.includes('inventory.material.request')
  const canCutBox = user?.permissions?.includes('inventory.cutting_box.request')
  const canRequest = canRemainder || canCutBox
  const [barcodeValue, setBarcodeValue] = useState('')
  const [material, setMaterial] = useState(null)
  const [requestType, setRequestType] = useState(canRemainder ? 'REMAINDER' : 'CUTTING_OUTPUT')
  const [quantity, setQuantity] = useState('')
  const [note, setNote] = useState('')
  const [requests, setRequests] = useState([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [cameraMessage, setCameraMessage] = useState('')
  const [cameraActive, setCameraActive] = useState(false)
  const [requestOpen, setRequestOpen] = useState(false)
  const video = useRef(null)
  const revealRef = useRef(null)
  const stream = useRef(null)
  const animation = useRef(0)
  useScrollReveal(revealRef, requestOpen)

  const loadRequests = useCallback(async () => {
    if (!canRemainder && !canCutBox) return
    try { const data = await materialHandlingService.mine(); setRequests(data.items || []) } catch { /* keep the scan flow usable if request history is unavailable */ }
  }, [canRemainder, canCutBox])

  useEffect(() => {
    const timer = window.setTimeout(() => { loadRequests() }, 0)
    return () => window.clearTimeout(timer)
  }, [loadRequests])
  const stopCamera = useCallback(() => {
    cancelAnimationFrame(animation.current)
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    setCameraActive(false)
    if (video.current) video.current.srcObject = null
  }, [])
  useEffect(() => () => stopCamera(), [stopCamera])

  async function lookup(value) {
    setBusy(true); setError(''); setMessage('')
    try {
      const found = await materialHandlingService.scan(value.trim())
      setMaterial(found); setBarcodeValue(value.trim()); setQuantity('')
      setMessage('Material label recognized. Check the details before requesting a new label.')
    } catch (failure) { setMaterial(null); setError(failure.message || 'This barcode was not found in your company.') }
    finally { setBusy(false) }
  }

  async function startCamera() {
    setError(''); setCameraMessage('')
    if (!('BarcodeDetector' in window) || !navigator.mediaDevices?.getUserMedia) {
      setCameraMessage('Camera barcode scanning is unavailable in this browser. Type or use a handheld scanner below.')
      return
    }
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
      setCameraActive(true)
      if (video.current) { video.current.srcObject = stream.current; await video.current.play() }
      const detector = new window.BarcodeDetector({ formats: ['code_128', 'ean_13', 'ean_8', 'qr_code'] })
      setCameraMessage('Point the camera at the material label.')
      const detectFrame = async () => {
        if (!stream.current || !video.current) return
        try {
          const found = await detector.detect(video.current)
          if (found[0]?.rawValue) { const value = found[0].rawValue; stopCamera(); await lookup(value); return }
        } catch { /* Continue scanning the next camera frame. */ }
        animation.current = requestAnimationFrame(detectFrame)
      }
      animation.current = requestAnimationFrame(detectFrame)
    } catch (failure) {
      setCameraMessage(failure?.name === 'NotAllowedError' ? 'Camera access was denied. Allow camera access in your browser or enter the barcode manually.' : 'Could not start the camera. Enter the barcode manually.')
      stopCamera()
    }
  }

  async function submitRequest(event) {
    event.preventDefault(); setBusy(true); setError(''); setMessage('')
    try {
      await materialHandlingService.request({ barcode_value: barcodeValue, request_type: requestType, quantity: Number(requestType === 'REPRINT' ? material.quantity : quantity), note: note.trim() || null, idempotency_key: crypto.randomUUID() })
      setMessage('Request sent to your company inventory staff. They will check it and print the new label.')
      setMaterial(null); setQuantity(''); setNote(''); await loadRequests()
    } catch (failure) { setError(failure.message || 'Could not send the label request.') }
    finally { setBusy(false) }
  }

  return <main ref={revealRef} className="min-h-screen bg-slate-50 px-4 py-5 sm:px-6 lg:px-8">
    <div className="mx-auto max-w-xl space-y-5">
      <header className="flex items-center justify-between rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"><div><p className="text-xs font-bold uppercase tracking-wider text-sky-700">GBMS Worker Mode</p><h1 className="mt-1 text-xl font-semibold text-slate-900">Hello, {user?.full_name}</h1><p className="text-sm text-slate-500">Scan material labels and send requests to inventory staff.</p></div><button onClick={logout} className="btn btn-outline btn-sm" aria-label="Sign out"><LogOut size={16} /> Sign out</button></header>
      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
      {message && <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><CheckCircle2 size={18} className="shrink-0" />{message}</p>}
      {canRequest && <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Need a barcode for remaining material?</h2><p className="mt-1 text-sm text-slate-500">Scan the current label, enter the remaining quantity and reason, then send it for approval.</p></div><button type="button" onClick={() => { setRequestOpen((open) => !open); setError(''); setMessage('') }} className="btn btn-primary"><Barcode size={17} /> {requestOpen ? 'Close request' : 'Request barcode'}</button></div></section>}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6"><h2 className="text-lg font-semibold">Scan material</h2><p className="mt-1 text-sm text-slate-500">Use your phone camera or a handheld scanner.</p>
        <button disabled={busy} onClick={startCamera} className="mt-4 flex min-h-16 w-full items-center justify-center gap-3 rounded-xl bg-sky-700 px-5 py-4 text-lg font-semibold text-white hover:bg-sky-800 disabled:opacity-60"><Camera size={25} /> Scan barcode</button>
        {cameraMessage && <p className="mt-3 rounded-lg bg-sky-50 p-3 text-sm text-sky-800">{cameraMessage}</p>}
        <video ref={video} className="mt-4 max-h-64 w-full rounded-xl bg-slate-950" muted playsInline />
        {cameraActive && <button onClick={() => { stopCamera(); setCameraMessage('Camera stopped.') }} className="btn btn-ghost btn-sm mt-2">Stop camera</button>}
        <form onSubmit={(event) => { event.preventDefault(); if (barcodeValue.trim()) lookup(barcodeValue) }} className="mt-4 flex gap-2"><input aria-label="Barcode value" value={barcodeValue} onChange={(event) => setBarcodeValue(event.target.value)} placeholder="Or type / scan barcode" className="input input-bordered min-w-0 flex-1 bg-white" /><button disabled={busy || !barcodeValue.trim()} className="btn btn-outline"><ScanLine size={17} /> Find</button></form>
      </section>
      {requestOpen && canRequest && <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6"><div><p className="text-xs font-bold uppercase tracking-wide text-sky-700">New barcode request</p><h2 className="mt-1 text-xl font-semibold">Request details</h2><p className="text-sm text-slate-500">Your account and request date are recorded automatically.</p></div><dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm"><div><dt className="text-slate-500">Requested by</dt><dd className="font-medium">{user?.full_name || user?.username}</dd></div><div><dt className="text-slate-500">Worker ID</dt><dd className="font-medium">{user?.user_id ?? 'Assigned automatically'}</dd></div><div className="col-span-2"><dt className="text-slate-500">Request date</dt><dd className="font-medium">{new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date())}</dd></div></dl>
        {!material ? <p className="rounded-lg border border-sky-100 bg-sky-50 p-3 text-sm text-sky-800">Scan or enter the current product barcode above. Its product and stock details will appear here automatically.</p> : <><div><p className="text-xs font-bold uppercase tracking-wide text-sky-700">Scanned material</p><h3 className="mt-1 text-xl font-semibold">{material.product_name}</h3><p className="text-sm text-slate-500">{material.sku} · {material.unit_name} ({material.unit_code})</p></div>
        <dl className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm"><div><dt className="text-slate-500">Purchase order</dt><dd className="font-medium">{material.purchase_order_number || '—'}</dd></div><div><dt className="text-slate-500">Supplier</dt><dd className="font-medium">{material.supplier_name || '—'}</dd></div><div><dt className="text-slate-500">Received</dt><dd className="font-medium">{material.original_received_quantity} {material.unit_code}</dd></div><div><dt className="text-slate-500">Available in this lot</dt><dd className="font-semibold text-slate-900">{material.lot_remaining_quantity} {material.unit_code}</dd></div><div><dt className="text-slate-500">Scanned package</dt><dd className="font-medium">{material.quantity} {material.unit_code}</dd></div><div><dt className="text-slate-500">Status</dt><dd className="font-medium">{material.status}</dd></div></dl>
        {material.related_barcodes?.length > 1 && <div className="rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm"><p className="font-semibold text-sky-900">Barcodes linked to this material</p><ul className="mt-2 space-y-1 font-mono text-sky-900">{material.related_barcodes.map((unit) => <li key={unit.barcode_value}>{unit.barcode_value} · {unit.quantity} {unit.unit_code} · {unit.status.toLowerCase()}</li>)}</ul><p className="mt-2 font-sans text-xs text-sky-800">These labels identify connected quantities of the same product and lot.</p></div>}
        {material.status !== 'ACTIVE' ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This label has already been split. Use one of the active linked barcodes above for another request.</p> : <form onSubmit={submitRequest} className="space-y-4"><label className="block text-sm font-medium">Request type<select className="select select-bordered mt-1 w-full bg-white" value={requestType} onChange={(event) => setRequestType(event.target.value)}>{canRemainder && <><option value="REMAINDER">Remaining material label</option><option value="REPRINT">Reprint existing label</option></>}{canCutBox && <option value="CUTTING_OUTPUT">Cutting output box label</option>}</select></label>{requestType !== 'REPRINT' ? <label className="block text-sm font-medium">{requestType === 'REMAINDER' ? 'Remaining quantity' : 'Quantity in cutting box'}<input required type="number" min="0.001" max={material.quantity} step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="input input-bordered mt-1 w-full bg-white" /><span className="mt-1 block text-xs font-normal text-slate-500">Maximum: {material.quantity} {material.unit_code}. Inventory staff verifies the quantity before creating a label.</span></label> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Inventory staff will print the same barcode for this package. No stock change or new barcode is created.</p>}<label className="block text-sm font-medium">Reason for request<textarea required maxLength={500} value={note} onChange={(event) => setNote(event.target.value)} className="textarea textarea-bordered mt-1 w-full bg-white" placeholder="Explain why this material needs a new label" /></label><button disabled={busy} className="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-3 font-semibold text-white disabled:opacity-60">{busy ? <LoaderCircle className="animate-spin" /> : <PackageCheck size={19} />} {requestType === 'REPRINT' ? 'Request label reprint' : 'Send for approval'}</button></form>}</>}
      </section>}
      {canRequest && <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200"><div className="flex items-center gap-2"><Barcode size={19} className="text-sky-700" /><h2 className="font-semibold">My barcode requests</h2></div>{requests.length ? <ul className="mt-3 divide-y divide-slate-100">{requests.map((item) => <li key={item.request_id} className="flex justify-between gap-3 py-3 text-sm"><span>{item.product_name} · {item.quantity} {item.unit_code}<small className="block text-slate-500">{item.request_type.replaceAll('_', ' ')} · source {item.source_barcode}</small>{item.generated_barcode && <small className="block font-mono text-sky-800">New linked barcode: {item.generated_barcode}</small>}</span><span className="font-medium">{item.status}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-500">No requests yet.</p>}</section>}
    </div>
  </main>
}
