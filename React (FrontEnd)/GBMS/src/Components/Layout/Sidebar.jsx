// src/Components/Layout/Sidebar.jsx
import { NavLink, useLocation } from 'react-router-dom'
import {
  ArrowUpRight, BarChart3, Building2, ChevronDown, FileChartColumn, Layers3,
  Settings, ShoppingCart, Users, Wallet, Warehouse, X,
} from 'lucide-react'
import { useAuth } from '../../auth/useAuth'
import { useCallback, useEffect, useState } from 'react'
import { inventoryService } from '../../services/inventoryService'
import { canSeeCompanyModule } from './navigationAccess'

export default function Sidebar({ isOpen = false, onClose = () => {} }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  const isSuperAdmin = user?.role_name === 'SUPER_ADMIN'
  const isWorker = user?.role_name === 'WORKER'
  const hasPermission = (code) => canSeeCompanyModule(user, code)
  const [lowStockCounts, setLowStockCounts] = useState({ total: 0, rawMaterials: 0, finishedGoods: 0 })
  const [inventoryOpen, setInventoryOpen] = useState(() => ['/inventory', '/raw-materials', '/finished-goods', '/goods-receipts', '/barcodes', '/material-requests'].includes(window.location.pathname))
  const refreshLowStock = useCallback(() => {
    setLowStockCounts({ total: 0, rawMaterials: 0, finishedGoods: 0 })
    if (!user?.company_id || !user?.permissions?.includes('inventory.view')) return
    inventoryService.lowStockCount()
      .then((result) => setLowStockCounts({
        total: result.count || 0,
        rawMaterials: result.raw_material_count || 0,
        finishedGoods: result.finished_good_count || 0,
      }))
      .catch(() => setLowStockCounts({ total: 0, rawMaterials: 0, finishedGoods: 0 }))
  }, [user?.company_id, user?.permissions])
  useEffect(() => {
    // Don't fire API calls while auth is still initialising from sessionStorage
    if (isLoading) return undefined
    const timer = window.setTimeout(refreshLowStock, 0)
    window.addEventListener('gbms:inventory-stock-changed', refreshLowStock)
    return () => { window.clearTimeout(timer); window.removeEventListener('gbms:inventory-stock-changed', refreshLowStock) }
  }, [isLoading, refreshLowStock])
  const navigationGroups = [
    { title: 'OVERVIEW', items: [{ label: 'Overview', path: '/dashboard', icon: BarChart3, available: true }] },
    ...(isSuperAdmin ? [{ title: 'PLATFORM', items: [{ label: 'Companies', path: '/companies', icon: Building2, available: true }] }] : []),
    ...((hasPermission('users.view') || hasPermission('inventory.view') || hasPermission('inventory.stock.receive') || hasPermission('inventory.barcode.manage') || hasPermission('inventory.material_request.review') || hasPermission('suppliers.view') || hasPermission('purchasing.view') || hasPermission('reports.view')) ? [{ title: 'COMPANY', items: [
      ...(hasPermission('users.view') ? [{ label: 'Team and access', path: '/users', icon: Users, available: true }] : []),
      ...((hasPermission('inventory.view') || hasPermission('inventory.stock.receive') || hasPermission('inventory.barcode.manage') || hasPermission('inventory.material_request.review')) ? [{
        label: 'Inventory', path: '/inventory', icon: Warehouse, expandable: true,
        children: [
          ...(hasPermission('inventory.view') ? [{ label: 'Raw Inventory', path: '/raw-materials', lowStockCount: lowStockCounts.rawMaterials }, { label: 'Product catalogue', path: '/inventory', lowStockCount: lowStockCounts.total }] : []),
          ...(hasPermission('inventory.view') ? [{ label: 'Finished Inventory', path: '/finished-goods', lowStockCount: lowStockCounts.finishedGoods }] : []),
          ...(hasPermission('inventory.stock.receive') ? [{ label: 'Goods receipts', path: '/goods-receipts' }] : []),
          ...(hasPermission('inventory.barcode.manage') ? [{ label: 'Finished barcodes', path: '/barcodes' }] : []),
          ...(hasPermission('inventory.material_request.review') ? [{ label: 'Barcode requests', path: '/material-requests' }] : []),
        ],
      }] : []),
      ...(hasPermission('suppliers.view') ? [{ label: 'Suppliers', path: '/suppliers', icon: ShoppingCart, available: true }] : []),
      ...(hasPermission('purchasing.view') ? [{ label: 'Purchase orders', path: '/purchase-orders', icon: ShoppingCart, available: true }] : []),
      ...(hasPermission('reports.view') ? [{ label: 'Reporting', path: '/reports', icon: FileChartColumn, available: true }] : []),
    ] }] : []),
    ...(!isWorker ? [{
      title: 'COMING SOON',
      items: [
        { label: 'Production', icon: Layers3 },
        { label: 'Sales', icon: ArrowUpRight },
        { label: 'Employees', icon: Users },
        { label: 'Finance', icon: Wallet },
        { label: 'Assets', icon: Building2 },
      ],
    }] : []),
  ]

  return (
    <>
      {isOpen && <button type="button" aria-label="Close navigation menu" className="fixed inset-0 z-40 bg-slate-900/30 lg:hidden" onClick={onClose} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex min-h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-[#e8edf0] bg-white px-4 py-5 transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="mb-8 flex items-center gap-3 px-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#345c74] text-lg font-bold text-white">G</span>
          <div><h2 className="text-sm font-extrabold tracking-wide text-[#345c74]">GBMS</h2><p className="text-xs text-[#7d8c98]">Business Management</p></div>
          <button type="button" aria-label="Close navigation menu" onClick={onClose} className="ml-auto rounded-lg p-2 text-[#526574] hover:bg-[#f7f9fa] lg:hidden"><X size={18} /></button>
        </div>

        <nav className="flex-1 space-y-6">
          {navigationGroups.map((group) => (
            <section key={group.title}>
              <h3 className="mb-2 px-3 text-[10px] font-bold tracking-[0.12em] text-[#7d8c98]">{group.title}</h3>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon
                  if (item.expandable) return <div key={item.label}>
                    <button type="button" aria-expanded={inventoryOpen} onClick={() => setInventoryOpen((open) => !open)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${item.children.some((child) => location.pathname === child.path) ? 'bg-[#edf3f6] font-semibold text-[#345c74]' : 'text-[#526574] hover:bg-[#f7f9fa]'}`}>
                      <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{lowStockCounts.total > 0 && <span className="ml-auto rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700" aria-label={`${lowStockCounts.total} low stock products`}>{lowStockCounts.total}</span>}<ChevronDown size={15} className={`ml-1 transition-transform ${inventoryOpen ? 'rotate-180' : ''}`} />
                    </button>
                    {inventoryOpen && <div className="ml-4 mt-1 space-y-1 border-l border-slate-200 pl-3">{item.children.map((child) => <NavLink key={child.path} to={child.path} onClick={onClose} className={({ isActive }) => `flex items-center justify-between rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-[#edf3f6] font-semibold text-[#345c74]' : 'text-[#667987] hover:bg-[#f7f9fa] hover:text-[#345c74]'}`}><span>{child.label}</span>{child.lowStockCount > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700" aria-label={`${child.lowStockCount} low stock products`}>{child.lowStockCount}</span>}</NavLink>)}</div>}
                  </div>
                  return item.available ? (
                    <NavLink key={item.path} to={item.path} onClick={onClose} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${isActive ? 'bg-[#edf3f6] font-semibold text-[#345c74]' : 'text-[#526574] hover:bg-[#f7f9fa] hover:text-[#345c74]'}`}>
                      <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{item.path === '/inventory' && lowStockCounts.total > 0 && <span className="ml-auto rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700" aria-label={`${lowStockCounts.total} low stock products`}>{lowStockCounts.total}</span>}
                    </NavLink>
                  ) : (
                    <div key={item.label} title="This module is not available yet" aria-disabled="true" className="flex cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-400">
                      <Icon size={17} strokeWidth={1.8} /><span>{item.label}</span><span className="ml-auto text-[9px] uppercase tracking-wide">Soon</span>
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </nav>

        <div className="mt-6 border-t border-[#e8edf0] pt-4">
          <button type="button" disabled title="Settings are not available yet" className="flex w-full cursor-not-allowed items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-slate-400"><Settings size={17} strokeWidth={1.8} />Settings <span className="ml-auto text-[9px] uppercase tracking-wide">Soon</span></button>
        </div>
      </aside>
    </>
  )
}
