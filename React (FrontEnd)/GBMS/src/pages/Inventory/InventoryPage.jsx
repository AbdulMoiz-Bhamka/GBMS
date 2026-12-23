// src/pages/Inventory/InventoryPage.jsx
import { useCallback, useEffect, useState } from 'react'
import { Barcode, ChevronLeft, ChevronRight, Clock3, Package, Pencil, Plus, Power, Printer, Trash2, X, CirclePlus } from 'lucide-react'
import { inventoryService } from '../../services/inventoryService'
import { purchaseOrderService } from '../../services/purchaseOrderService'
import { supplierService } from '../../services/supplierService'
import { isLowStockProduct } from './stockPresentation'
import { useAuth } from '../../auth/useAuth'
import { SKU_PATTERN } from './skuValidation'

const emptyProduct = {
  sku: '', product_name: '', product_type: 'RAW_MATERIAL', category_id: '', quantity_on_hand: '0',
  unit_id: '', description: '', reorder_level: '0', variant_design: '', variant_size: '',
  variant_color: '', selling_price: '',
}

function normalizeSkuConfirmation(value) {
  return value.trim().replace(/^SKU\s+/i, '').toUpperCase()
}

function BarcodeLabelDialog({ label, onClose }) {
  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/40 p-4"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="barcode-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="no-print flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">Finished-garment label</p>
            <h2 id="barcode-title" className="mt-1 text-xl font-semibold">{label.product_name}</h2>
          </div>
          <button type="button" aria-label="Close barcode label" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div id="gbms-barcode-label" className="garment-label mt-5 border border-slate-200 p-5">
          <p className="text-center text-sm font-bold">{label.product_name}</p>
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <div><dt className="font-semibold text-slate-500">SKU</dt><dd className="font-mono">{label.sku}</dd></div>
            <div><dt className="font-semibold text-slate-500">Design</dt><dd>{label.variant_design || '—'}</dd></div>
            <div><dt className="font-semibold text-slate-500">Size</dt><dd>{label.variant_size || '—'}</dd></div>
            <div><dt className="font-semibold text-slate-500">Colour</dt><dd>{label.variant_color || '—'}</dd></div>
            <div className="col-span-2">
              <dt className="font-semibold text-slate-500">Selling price</dt>
              <dd className="font-semibold">{label.selling_price == null ? 'Not set' : `PKR ${Number(label.selling_price).toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</dd>
            </div>
          </dl>
          <img className="mx-auto mt-3 max-h-12 max-w-full" alt={`Code 128 barcode for ${label.sku}`} src={`data:image/svg+xml;base64,${label.barcode_svg_base64}`} />
          <p className="mt-1 text-center font-mono text-[9px] tracking-wider">{label.barcode_value}</p>
        </div>
        <div className="no-print mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Close</button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white"><Printer size={16} /> Print Label</button>
        </div>
        <style>{`@page { size: 80mm 50mm; margin: 0; }
          @media print {
            body * { visibility: hidden !important; }
            #gbms-barcode-label, #gbms-barcode-label * { visibility: visible !important; }
            #gbms-barcode-label { position: fixed; inset: 0 auto auto 0; box-sizing: border-box; width: 80mm; height: 50mm; margin: 0 !important; padding: 4mm !important; border: 0 !important; box-shadow: none !important; overflow: hidden; }
            .no-print { display: none !important; }
          }
        `}</style>
      </section>
    </div>
  )
}

export default function InventoryPage({ productType = null }) {
  const { user } = useAuth()
  const canCreate = user?.permissions?.includes('inventory.create')
  const canUpdate = user?.permissions?.includes('inventory.update')
  const canDeleteProducts = user?.permissions?.includes('inventory.delete')
  const canManageBarcodes = user?.permissions?.includes('inventory.barcode.manage')
  const canReceiveStock = user?.permissions?.includes('inventory.stock.receive')
  const canViewHistory = user?.permissions?.includes('inventory.view')
  const canSelectSupplier = user?.permissions?.includes('suppliers.view')
  const canSelectPurchaseOrder = user?.permissions?.includes('purchasing.view')
  const [products, setProducts] = useState([])
  const [categories, setCategories] = useState([])
  const [units, setUnits] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [optionsError, setOptionsError] = useState('')
  const [success, setSuccess] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [offset, setOffset] = useState(0)
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyProduct)
  const [categoryFormOpen, setCategoryFormOpen] = useState(false)
  const [categoryForm, setCategoryForm] = useState({ category_name: '', description: '' })
  const [categorySaving, setCategorySaving] = useState(false)
  const [barcodeLabel, setBarcodeLabel] = useState(null)
  const [barcodeLoadingId, setBarcodeLoadingId] = useState(null)
  const [lowStockOnly, setLowStockOnly] = useState(false)
  const [sortBy, setSortBy] = useState('name')
  const [stockProduct, setStockProduct] = useState(null)
  const [stockForm, setStockForm] = useState({ quantity: '', supplier_id: '', purchase_order_id: '', reference_number: '', notes: '' })
  const [stockSuppliers, setStockSuppliers] = useState([])
  const [stockOrders, setStockOrders] = useState([])
  const [stockSaving, setStockSaving] = useState(false)
  const [stockRequestKey, setStockRequestKey] = useState('')
  const [historyProduct, setHistoryProduct] = useState(null)
  const [historyRows, setHistoryRows] = useState([])
  const [historyFilter, setHistoryFilter] = useState({ transaction_type: '', date_from: '', date_to: '' })
  const [historyLoading, setHistoryLoading] = useState(false)
  const [deleteProduct, setDeleteProduct] = useState(null)
  const [deleteAuthorizationToken, setDeleteAuthorizationToken] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [deleteConfirmationSku, setDeleteConfirmationSku] = useState('')
  const [deleteSaving, setDeleteSaving] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const limit = 20

  const loadProducts = useCallback(async (requestedOffset = offset) => {
    try {
      const result = await inventoryService.products({
        search,
        category_id: categoryId || undefined,
        product_type: productType || undefined,
        low_stock_only: lowStockOnly || undefined,
        sort_by: sortBy,
        limit,
        offset: requestedOffset,
      })
      setProducts(result.items)
      setTotal(result.total)
      setError('')
    } catch (failure) {
      setError(failure.message || 'Could not load products.')
    } finally {
      setLoading(false)
    }
  }, [categoryId, lowStockOnly, offset, productType, search, sortBy])

  useEffect(() => {
    let active = true
    inventoryService.products({ search, category_id: categoryId || undefined, product_type: productType || undefined, low_stock_only: lowStockOnly || undefined, sort_by: sortBy, limit, offset }).then((result) => {
      if (!active) return
      setProducts(result.items)
      setTotal(result.total)
      setError('')
    }).catch((failure) => {
      if (active) setError(failure.message || 'Could not load products.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [search, categoryId, offset, lowStockOnly, sortBy, productType])

  useEffect(() => {
    let active = true
    Promise.all([inventoryService.categories(), inventoryService.units()])
      .then(([companyCategories, availableUnits]) => {
        if (active) {
          setCategories(companyCategories)
          setUnits(availableUnits)
          setOptionsError('')
        }
      })
      .catch((failure) => { if (active) setOptionsError(failure.message || 'Could not load inventory options.') })
    return () => { active = false }
  }, [])

  const openCreate = () => {
    setEditingId(null)
    setForm({ ...emptyProduct, product_type: productType || emptyProduct.product_type })
    setError('')
    setSuccess('')
    setFormOpen(true)
  }

  const openEdit = async (productId) => {
    setError('')
    setSuccess('')
    try {
      const product = await inventoryService.getProduct(productId)
      setEditingId(productId)
      setForm({
        sku: product.sku,
        product_name: product.product_name,
        product_type: product.product_type,
        category_id: product.category_id ? String(product.category_id) : '',
        unit_id: String(product.unit_id),
        description: product.description || '',
        quantity_on_hand: String(product.quantity_on_hand ?? 0),
        reorder_level: String(product.reorder_level ?? 0),
        variant_design: product.variant_design || '',
        variant_size: product.variant_size || '',
        variant_color: product.variant_color || '',
        selling_price: product.selling_price == null ? '' : String(product.selling_price),
      })
      setFormOpen(true)
    } catch (failure) {
      setError(failure.message || 'Could not load product details.')
    }
  }

  const saveProduct = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSuccess('')
    const payload = {
      sku: form.sku.trim(),
      product_name: form.product_name.trim(),
      product_type: productType || form.product_type,
      category_id: form.category_id ? Number(form.category_id) : null,
      unit_id: Number(form.unit_id),
      description: form.description.trim() || null,
      ...(!editingId ? { quantity_on_hand: form.quantity_on_hand } : {}),
      reorder_level: form.reorder_level,
      variant_design: form.variant_design.trim() || null,
      variant_size: form.variant_size.trim() || null,
      variant_color: form.variant_color.trim() || null,
      selling_price: (productType || form.product_type) === 'FINISHED_GOOD' && form.selling_price !== '' ? form.selling_price : null,
    }
    try {
      if (editingId) {
        await inventoryService.updateProduct(editingId, payload)
        window.dispatchEvent(new Event('gbms:inventory-stock-changed'))
        setSuccess('Product updated.')
        setFormOpen(false)
        await loadProducts()
      } else {
        await inventoryService.createProduct(payload)
        window.dispatchEvent(new Event('gbms:inventory-stock-changed'))
        setSuccess('Product created.')
        setFormOpen(false)
        setOffset(0)
        await loadProducts(0)
      }
    } catch (failure) {
      setError(failure.message || 'Could not save product.')
    } finally {
      setSaving(false)
    }
  }

  const requestBarcodeLabel = async (product, request, refreshProducts = false) => {
    setBarcodeLoadingId(product.product_id)
    setError('')
    try {
      const label = await request(product.product_id)
      setBarcodeLabel(label)
      if (refreshProducts) await loadProducts()
    } catch (failure) {
      setError(failure.message || 'Could not load the barcode label.')
    } finally {
      setBarcodeLoadingId(null)
    }
  }

  const generateBarcode = (product) => requestBarcodeLabel(product, inventoryService.generateBarcode, true)
  const printBarcodeLabel = (product) => requestBarcodeLabel(product, inventoryService.barcodeLabel)

  const openReceiveStock = async (product) => {
    setError('')
    setStockProduct(product)
    setStockForm({ quantity: '', supplier_id: '', purchase_order_id: '', reference_number: '', notes: '' })
    setStockRequestKey(crypto.randomUUID())
    try {
      if (canSelectPurchaseOrder) {
        const options = await purchaseOrderService.formOptions()
        setStockSuppliers(options.suppliers.filter((item) => item.supplier_status === 'ACTIVE'))
      } else if (canSelectSupplier) {
        const result = await supplierService.list({ supplier_status: 'ACTIVE', limit: 100 })
        setStockSuppliers(result.items)
      } else setStockSuppliers([])
      if (canSelectPurchaseOrder) {
        const result = await purchaseOrderService.list({ limit: 100, offset: 0 })
        setStockOrders(result.items.filter((order) => ['SUBMITTED', 'PARTIALLY_RECEIVED'].includes(order.status)))
      } else setStockOrders([])
    } catch { setStockSuppliers([]); setStockOrders([]) }
  }

  const submitStockReceipt = async (event) => {
    event.preventDefault()
    if (!stockProduct || !stockRequestKey) return
    setStockSaving(true); setError('')
    try {
      await inventoryService.receiveStock(stockProduct.product_id, {
        received_quantity: stockForm.quantity,
        supplier_id: stockForm.supplier_id ? Number(stockForm.supplier_id) : null,
        purchase_order_id: stockForm.purchase_order_id ? Number(stockForm.purchase_order_id) : null,
        reference_number: stockForm.reference_number.trim() || null,
        notes: stockForm.notes.trim() || null,
        idempotency_key: stockRequestKey,
      })
      setStockProduct(null)
      setSuccess(`Stock received for ${stockProduct.product_name}.`)
      window.dispatchEvent(new Event('gbms:inventory-stock-changed'))
      await loadProducts()
    } catch (failure) { setError(failure.message || 'Could not receive stock.') }
    finally { setStockSaving(false) }
  }

  const showStockHistory = async (product) => {
    setHistoryProduct(product); setHistoryLoading(true)
    try {
      const result = await inventoryService.stockHistory(product.product_id, historyFilter)
      setHistoryRows(result.items)
    } catch (failure) { setError(failure.message || 'Could not load stock history.'); setHistoryProduct(null) }
    finally { setHistoryLoading(false) }
  }

  const toggleStatus = async (product) => {
    const isActive = !product.is_active
    const action = isActive ? 'activate' : 'deactivate'
    if (!window.confirm(`Are you sure you want to ${action} ${product.product_name}?`)) return
    setError('')
    setSuccess('')
    try {
      await inventoryService.setProductStatus(product.product_id, isActive)
      window.dispatchEvent(new Event('gbms:inventory-stock-changed'))
      setSuccess(`${product.product_name} is now ${isActive ? 'active' : 'inactive'}.`)
      await loadProducts()
    } catch (failure) {
      setError(failure.message || 'Could not update product status.')
    }
  }

  const beginProductDelete = (product) => {
    setDeleteProduct(product)
    setDeleteAuthorizationToken('')
    setDeletePassword('')
    setDeleteConfirmationSku('')
    setDeleteError('')
  }

  const closeProductDelete = () => {
    if (deleteSaving) return
    setDeleteProduct(null)
    setDeleteAuthorizationToken('')
    setDeletePassword('')
    setDeleteConfirmationSku('')
    setDeleteError('')
  }

  const authorizeProductDelete = async (event) => {
    event.preventDefault()
    if (!deleteProduct) return
    setDeleteSaving(true)
    setDeleteError('')
    try {
      const result = await inventoryService.authorizeProductDeletion(deleteProduct.product_id, { current_password: deletePassword })
      setDeleteAuthorizationToken(result.authorization_token)
      setDeletePassword('')
    } catch (failure) {
      setDeleteError(failure.message || 'Could not verify your password.')
    } finally {
      setDeleteSaving(false)
    }
  }

  const confirmProductDelete = async (event) => {
    event.preventDefault()
    if (!deleteProduct || !deleteAuthorizationToken || normalizeSkuConfirmation(deleteConfirmationSku) !== deleteProduct.sku.toUpperCase()) return
    setDeleteSaving(true)
    setDeleteError('')
    try {
      await inventoryService.deleteProduct(deleteProduct.product_id, {
        authorization_token: deleteAuthorizationToken,
        confirmation_sku: normalizeSkuConfirmation(deleteConfirmationSku),
      })
      const deletedName = deleteProduct.product_name
      setDeleteProduct(null)
      setDeleteAuthorizationToken('')
      setDeletePassword('')
      setDeleteConfirmationSku('')
      setDeleteError('')
      setError('')
      setSuccess(`${deletedName} was removed from active inventory.`)
      window.dispatchEvent(new Event('gbms:inventory-stock-changed'))
      await loadProducts()
    } catch (failure) {
      setDeleteError(failure.message || 'Could not delete the product.')
    } finally {
      setDeleteSaving(false)
    }
  }

  const addCategory = async (event) => {
    event.preventDefault()
    setCategorySaving(true)
    setError('')
    setSuccess('')
    try {
      const created = await inventoryService.createCategory({
        category_name: categoryForm.category_name.trim(),
        description: categoryForm.description.trim() || null,
      })
      setCategories((current) => [...current, created].sort((a, b) => a.category_name.localeCompare(b.category_name)))
      setForm((current) => ({ ...current, category_id: String(created.category_id) }))
      setCategoryForm({ category_name: '', description: '' })
      setCategoryFormOpen(false)
      setSuccess('Category created for your company.')
    } catch (failure) {
      setError(failure.message || 'Could not create category.')
    } finally {
      setCategorySaving(false)
    }
  }

  const submitSearch = (event) => {
    event.preventDefault()
    setOffset(0)
    setSearch(searchInput.trim())
  }

  return (
    <section className="space-y-6 text-slate-800">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-sky-700">Company operations</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{productType === 'RAW_MATERIAL' ? 'Raw material inventory' : productType === 'FINISHED_GOOD' ? 'Finished goods inventory' : 'Inventory'}</h1>
          <p className="mt-2 text-sm text-slate-500">Manage this company’s {productType === 'RAW_MATERIAL' ? 'production materials' : productType === 'FINISHED_GOOD' ? 'manufactured garment variants' : 'product catalogue'} and reorder thresholds.</p>
        </div>
        {canCreate && <button type="button" onClick={openCreate} disabled={units.length === 0} className="inline-flex items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"><Plus size={17} /> Add product</button>}
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {optionsError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{optionsError}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{success}</p>}

      {formOpen && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-4"><div><h2 className="font-semibold">{editingId ? 'Edit product' : 'Add product'}</h2><p className="mt-1 text-sm text-slate-500">Product records are saved to your assigned company.</p></div><button type="button" aria-label="Close product form" onClick={() => setFormOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div>
          <form onSubmit={saveProduct}>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-sm font-medium text-slate-700">SKU *<input required maxLength={60} pattern={SKU_PATTERN} value={form.sku} onChange={(event) => setForm({ ...form, sku: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" /></label>
            <label className="text-sm font-medium text-slate-700">Product name *<input required maxLength={180} value={form.product_name} onChange={(event) => setForm({ ...form, product_name: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" /></label>
            {!productType && <label className="text-sm font-medium text-slate-700">Product type *<select required value={form.product_type} onChange={(event) => setForm({ ...form, product_type: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal outline-none focus:border-sky-500"><option value="RAW_MATERIAL">Raw material</option><option value="FINISHED_GOOD">Finished good</option></select></label>}
            {form.product_type === 'FINISHED_GOOD' && <>
              <label className="text-sm font-medium text-slate-700">Design / model<input maxLength={100} value={form.variant_design} onChange={(event) => setForm({ ...form, variant_design: event.target.value })} placeholder="e.g. Summer Floral 01" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500" /></label>
              <label className="text-sm font-medium text-slate-700">Size<input maxLength={40} value={form.variant_size} onChange={(event) => setForm({ ...form, variant_size: event.target.value })} placeholder="e.g. Medium" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500" /></label>
              <label className="text-sm font-medium text-slate-700">Colour<input maxLength={50} value={form.variant_color} onChange={(event) => setForm({ ...form, variant_color: event.target.value })} placeholder="e.g. Navy" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500" /></label>
              <label className="text-sm font-medium text-slate-700">Selling price (PKR)<input type="number" min="0" step="0.01" value={form.selling_price} onChange={(event) => setForm({ ...form, selling_price: event.target.value })} placeholder="Set before generating a barcode" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500" /></label>
            </>}
            <label className="text-sm font-medium text-slate-700">Unit of measure *<select required value={form.unit_id} onChange={(event) => setForm({ ...form, unit_id: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal outline-none focus:border-sky-500"><option value="">Select a unit</option>{units.map((unit) => <option key={unit.unit_id} value={unit.unit_id}>{unit.unit_name} ({unit.symbol || unit.unit_code})</option>)}</select></label>
            <div><label htmlFor="product-category" className="text-sm font-medium text-slate-700">Category</label><select id="product-category" value={form.category_id} onChange={(event) => setForm({ ...form, category_id: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-500"><option value="">No category</option>{categories.map((category) => <option key={category.category_id} value={category.category_id}>{category.category_name}</option>)}</select>{canCreate && <button type="button" onClick={() => setCategoryFormOpen((open) => !open)} className="mt-1 text-xs font-semibold text-sky-700 hover:text-sky-900">{categoryFormOpen ? 'Cancel new category' : '+ Create a category'}</button>}</div>
            <label className="text-sm font-medium text-slate-700">Opening stock<input required type="number" min="0" step="0.001" value={form.quantity_on_hand} onChange={(event) => setForm({ ...form, quantity_on_hand: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" /><span className="mt-1 block text-xs font-normal text-slate-500">Saved as the first stock history entry.</span></label>
            <label className="text-sm font-medium text-slate-700">Reorder level *<input required type="number" min="0" step="0.001" value={form.reorder_level} onChange={(event) => setForm({ ...form, reorder_level: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" /></label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2 lg:col-span-3">Description<textarea rows={2} maxLength={1000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100" /></label>
          </div>
          <div className="mt-5 flex justify-end gap-3"><button type="button" onClick={() => setFormOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Cancel</button><button disabled={saving || units.length === 0 || (editingId ? !canUpdate : !canCreate)} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create product'}</button></div>
          </form>
          {categoryFormOpen && canCreate && <form className="mt-5 grid gap-3 rounded-xl border border-sky-100 bg-sky-50/50 p-4 sm:grid-cols-[1fr_1.5fr_auto] sm:items-end" onSubmit={addCategory}>
            <label className="text-sm font-medium text-slate-700">New category *<input required maxLength={100} value={categoryForm.category_name} onChange={(event) => setCategoryForm({ ...categoryForm, category_name: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" /></label>
            <label className="text-sm font-medium text-slate-700">Description<input maxLength={300} value={categoryForm.description} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal" /></label>
            <button disabled={categorySaving} className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm font-semibold text-sky-800 disabled:opacity-50">{categorySaving ? 'Adding…' : 'Add category'}</button>
          </form>}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700"><Package size={20} /></span><div><h2 className="font-semibold">Products</h2><p className="text-xs text-slate-500">{total} products in this company</p></div></div>
          <div className="flex flex-wrap gap-2"><form onSubmit={submitSearch} className="flex gap-2"><label htmlFor="product-search" className="sr-only">Search products</label><input id="product-search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search SKU, name or barcode" className="min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500" /><button className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50">Search</button></form><label htmlFor="category-filter" className="sr-only">Filter by category</label><select id="category-filter" value={categoryId} onChange={(event) => { setOffset(0); setCategoryId(event.target.value) }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">All categories</option>{categories.map((category) => <option key={category.category_id} value={category.category_id}>{category.category_name}</option>)}</select><label htmlFor="stock-filter" className="sr-only">Stock status</label><select id="stock-filter" value={lowStockOnly ? 'low' : 'all'} onChange={(event) => { setOffset(0); setLowStockOnly(event.target.value === 'low') }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="all">All stock</option><option value="low">Low stock only</option></select><label htmlFor="stock-sort" className="sr-only">Sort products</label><select id="stock-sort" value={sortBy} onChange={(event) => { setOffset(0); setSortBy(event.target.value) }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="name">Sort: name</option><option value="quantity">Sort: quantity</option><option value="reorder_level">Sort: reorder level</option></select></div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1160px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3 font-semibold">SKU</th><th className="px-5 py-3 font-semibold">Product / variant</th><th className="px-5 py-3 font-semibold">Category</th><th className="px-5 py-3 font-semibold">Type</th><th className="px-5 py-3 font-semibold">Unit</th><th className="px-5 py-3 font-semibold">On hand</th><th className="px-5 py-3 font-semibold">Selling price</th><th className="px-5 py-3 font-semibold">Barcode</th><th className="px-5 py-3 font-semibold">Status</th><th className="px-5 py-3 text-right font-semibold">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((product) => <tr key={product.product_id} className={isLowStockProduct(product) ? 'bg-rose-50/60' : ''}>
                <td className="px-5 py-4 font-mono text-xs text-slate-600">{product.sku}</td><td className="px-5 py-4 font-semibold text-slate-800">{product.product_name}<p className="mt-1 text-xs font-normal text-slate-500">{[product.variant_design, product.variant_size, product.variant_color].filter(Boolean).join(' · ') || 'No variant details'}</p></td><td className="px-5 py-4 text-slate-600">{product.category_name || '—'}</td><td className="px-5 py-4 text-slate-600">{product.product_type === 'RAW_MATERIAL' ? 'Raw material' : 'Finished good'}</td><td className="px-5 py-4 text-slate-600">{product.unit_name} ({product.unit_code})</td><td className={`px-5 py-4 font-medium ${isLowStockProduct(product) ? 'text-rose-700' : 'text-slate-700'}`}>{product.quantity_on_hand} {product.unit_code}{isLowStockProduct(product) && <span className="ml-2 rounded-full bg-rose-100 px-2 py-1 text-[10px] font-bold text-rose-700">LOW STOCK</span>}</td><td className="px-5 py-4 text-slate-600">{product.selling_price == null ? '—' : `PKR ${Number(product.selling_price).toLocaleString()}`}</td><td className="px-5 py-4 font-mono text-xs text-slate-600">{product.barcode_value ? 'Generated' : product.product_type === 'FINISHED_GOOD' ? 'Not generated' : '—'}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${product.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{product.is_active ? 'ACTIVE' : 'INACTIVE'}</span></td><td className="px-5 py-4"><div className="flex justify-end gap-2">{canReceiveStock && product.is_active && <button type="button" onClick={() => openReceiveStock(product)} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50"><CirclePlus size={14} /> Add stock</button>}{canViewHistory && <button type="button" onClick={() => showStockHistory(product)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"><Clock3 size={14} /> History</button>}{canUpdate && <><button type="button" onClick={() => openEdit(product.product_id)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"><Pencil size={14} /> Edit</button><button type="button" onClick={() => toggleStatus(product)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"><Power size={14} />{product.is_active ? 'Deactivate' : 'Activate'}</button></>}{canManageBarcodes && product.product_type === 'FINISHED_GOOD' && (product.barcode_value ? <button type="button" onClick={() => printBarcodeLabel(product)} disabled={barcodeLoadingId === product.product_id} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 px-2.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-50 disabled:opacity-50"><Printer size={14} />{barcodeLoadingId === product.product_id ? 'Preparing…' : 'Print Label'}</button> : <button type="button" onClick={() => generateBarcode(product)} disabled={barcodeLoadingId === product.product_id || !product.is_active} title={!product.is_active ? 'Activate this product before generating its barcode.' : undefined} className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 px-2.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-50 disabled:opacity-50"><Barcode size={14} />{barcodeLoadingId === product.product_id ? 'Generating…' : 'Generate Barcode'}</button>)}{canDeleteProducts && <button type="button" onClick={() => beginProductDelete(product)} title="Delete this product" className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"><Trash2 size={14} /> Delete</button>}</div></td>
              </tr>)}
              {!loading && products.length === 0 && <tr><td colSpan={10} className="px-5 py-14 text-center"><Package className="mx-auto text-slate-300" size={28} /><p className="mt-3 font-medium text-slate-700">No products yet</p><p className="mt-1 text-sm text-slate-500">Add a product to start this company’s catalogue.</p></td></tr>}
              {loading && <tr><td colSpan={10} className="px-5 py-12 text-center text-sm text-slate-500" role="status">Loading products…</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:px-5"><span>{total === 0 ? '0 products' : `${offset + 1}–${Math.min(offset + products.length, total)} of ${total}`}</span><div className="flex gap-2"><button type="button" aria-label="Previous page" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - limit))} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronLeft size={16} /></button><button type="button" aria-label="Next page" disabled={offset + limit >= total || loading} onClick={() => setOffset(offset + limit)} className="rounded-lg border border-slate-200 p-2 disabled:opacity-40"><ChevronRight size={16} /></button></div></div>
      </div>
      {deleteProduct && <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeProductDelete() }}><section role="dialog" aria-modal="true" aria-labelledby="delete-product-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-wider text-rose-700">Remove product from inventory</p><h2 id="delete-product-title" className="mt-1 text-xl font-semibold">{deleteAuthorizationToken ? 'Confirm product deletion' : 'Verify your identity'}</h2></div><button type="button" aria-label="Close delete product dialog" disabled={deleteSaving} onClick={closeProductDelete} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"><X size={18} /></button></div><div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm"><p className="font-semibold">{deleteProduct.product_name}</p><p className="mt-1 text-slate-500">SKU: {deleteProduct.sku} · {deleteProduct.product_type === 'RAW_MATERIAL' ? 'Raw material' : 'Finished good'}</p></div>{!deleteAuthorizationToken ? <form className="mt-4 space-y-4" onSubmit={authorizeProductDelete}><p className="text-sm text-slate-600">Enter your account password to authorize this deletion. The authorization will expire after five minutes.</p><label className="block text-sm font-medium">Current account password<input autoFocus required type="password" autoComplete="current-password" maxLength={1024} value={deletePassword} onChange={(event) => setDeletePassword(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><div className="flex justify-end gap-2"><button type="button" disabled={deleteSaving} onClick={closeProductDelete} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button><button disabled={deleteSaving} className="inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{deleteSaving ? 'Verifying…' : 'Authorize deletion'}</button></div></form> : <form className="mt-4 space-y-4" onSubmit={confirmProductDelete}><div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><p className="font-semibold">This removes the product from active inventory. Existing stock and history records are retained.</p><p className="mt-1">The product will no longer appear in active inventory or be available for new stock activity. Existing records are kept for history.</p></div><label className="block text-sm font-medium">Enter the product SKU exactly as shown<input autoFocus required maxLength={80} placeholder={deleteProduct.sku} value={deleteConfirmationSku} onChange={(event) => setDeleteConfirmationSku(event.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 font-mono" /></label><div className="flex justify-end gap-2"><button type="button" disabled={deleteSaving} onClick={closeProductDelete} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button><button disabled={deleteSaving || normalizeSkuConfirmation(deleteConfirmationSku) !== deleteProduct.sku.toUpperCase()} className="inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Trash2 size={15} />{deleteSaving ? 'Deleting…' : 'Remove product'}</button></div></form>}{deleteError && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">{deleteError}</p>}</section></div>}
      {stockProduct && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !stockSaving) setStockProduct(null) }}><section role="dialog" aria-modal="true" aria-labelledby="receive-stock-title" className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wider text-sky-700">Inventory transaction</p><h2 id="receive-stock-title" className="mt-1 text-xl font-semibold">Add stock</h2><p className="mt-1 text-sm text-slate-500">{stockProduct.product_name} · {stockProduct.sku} · {stockProduct.product_type === 'RAW_MATERIAL' ? 'Raw material' : 'Finished good'} · {stockProduct.unit_name} ({stockProduct.unit_code}) · Current: {stockProduct.quantity_on_hand} {stockProduct.unit_code}</p></div><button type="button" aria-label="Close" onClick={() => setStockProduct(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div><form onSubmit={submitStockReceipt} className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm font-medium">Quantity received *<input autoFocus required type="number" min="0.001" step="0.001" value={stockForm.quantity} onChange={(event) => setStockForm({ ...stockForm, quantity: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label>{canSelectSupplier && <label className="text-sm font-medium">Supplier (optional)<select value={stockForm.supplier_id} onChange={(event) => setStockForm({ ...stockForm, supplier_id: event.target.value, purchase_order_id: '' })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">No supplier</option>{stockSuppliers.map((supplier) => <option key={supplier.supplier_id} value={supplier.supplier_id}>{supplier.supplier_name}</option>)}</select></label>}{canSelectPurchaseOrder && <label className="text-sm font-medium sm:col-span-2">Purchase order (optional)<select value={stockForm.purchase_order_id} onChange={(event) => setStockForm({ ...stockForm, purchase_order_id: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">No purchase order</option>{stockOrders.map((order) => <option key={order.purchase_order_id} value={order.purchase_order_id}>{order.purchase_order_number} · {order.supplier_name}</option>)}</select><span className="mt-1 block text-xs font-normal text-slate-500">The API verifies the order and product belong to this company.</span></label>}<label className="text-sm font-medium">Invoice / reference<input maxLength={100} value={stockForm.reference_number} onChange={(event) => setStockForm({ ...stockForm, reference_number: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label><label className="text-sm font-medium sm:col-span-2">Notes<textarea rows={3} maxLength={1000} value={stockForm.notes} onChange={(event) => setStockForm({ ...stockForm, notes: event.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2" /></label><div className="flex justify-end gap-2 sm:col-span-2"><button type="button" disabled={stockSaving} onClick={() => setStockProduct(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button><button disabled={stockSaving} className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{stockSaving ? 'Saving…' : 'Receive stock'}</button></div></form></section></div>}
      {historyProduct && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/40 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setHistoryProduct(null) }}><section role="dialog" aria-modal="true" aria-labelledby="stock-history-title" className="max-h-[90vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white p-6 shadow-xl"><div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-wider text-sky-700">Inventory ledger</p><h2 id="stock-history-title" className="mt-1 text-xl font-semibold">Stock history · {historyProduct.product_name}</h2></div><button type="button" aria-label="Close stock history" onClick={() => setHistoryProduct(null)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={18} /></button></div><form className="my-4 flex flex-wrap gap-2" onSubmit={async (event) => { event.preventDefault(); setHistoryLoading(true); try { const result = await inventoryService.stockHistory(historyProduct.product_id, historyFilter); setHistoryRows(result.items) } catch (failure) { setError(failure.message || 'Could not filter history.') } finally { setHistoryLoading(false) } }}><select aria-label="Transaction type" value={historyFilter.transaction_type} onChange={(event) => setHistoryFilter({ ...historyFilter, transaction_type: event.target.value })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">All transaction types</option>{['OPENING_STOCK','STOCK_RECEIPT','GOODS_RECEIPT','STOCK_ISSUE','MATERIAL_ISSUE','MATERIAL_CONSUMPTION','PRODUCTION_CONSUMPTION','PRODUCTION_OUTPUT','STOCK_ADJUSTMENT'].map((type) => <option key={type}>{type}</option>)}</select><input aria-label="From date" type="date" value={historyFilter.date_from} onChange={(event) => setHistoryFilter({ ...historyFilter, date_from: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /><input aria-label="To date" type="date" value={historyFilter.date_to} onChange={(event) => setHistoryFilter({ ...historyFilter, date_to: event.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /><button className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Filter</button></form><div className="overflow-x-auto rounded-xl border border-slate-200"><table className="w-full min-w-[850px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{['Date','Type','Change','Previous','New balance','Supplier / PO','Reference','By'].map((name) => <th key={name} className="px-3 py-2">{name}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{historyRows.map((row) => <tr key={row.transaction_id}><td className="px-3 py-2">{new Date(row.transaction_at).toLocaleString()}</td><td className="px-3 py-2">{row.transaction_type.replaceAll('_', ' ')}</td><td className={`px-3 py-2 font-medium ${Number(row.quantity_changed) < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{row.quantity_changed}</td><td className="px-3 py-2">{row.previous_balance}</td><td className="px-3 py-2">{row.new_balance}</td><td className="px-3 py-2">{row.supplier_name || '—'}{row.purchase_order_number ? ` / ${row.purchase_order_number}` : ''}</td><td className="px-3 py-2">{row.reference_number || '—'}</td><td className="px-3 py-2">{row.created_by_name || 'System'}</td></tr>)}{!historyLoading && historyRows.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">No stock transactions found.</td></tr>}</tbody></table>{historyLoading && <p className="p-4 text-center text-sm text-slate-500">Loading history…</p>}</div></section></div>}
      {barcodeLabel && <BarcodeLabelDialog label={barcodeLabel} onClose={() => setBarcodeLabel(null)} />}
    </section>
  )
}
