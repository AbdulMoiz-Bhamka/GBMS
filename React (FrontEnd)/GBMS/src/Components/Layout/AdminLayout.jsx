// src/Components/Layout/AdminLayout.jsx
import { useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import { useAuth } from '../../auth/useAuth'
import useScrollReveal from '../../hooks/useScrollReveal'

export default function AdminLayout() {
    const [sidebarOpen, setSidebarOpen] = useState(false)
    const { user } = useAuth()
    const location = useLocation()
    const revealRef = useRef(null)
    useScrollReveal(revealRef, location.pathname)

    if (user?.role_name === 'WORKER') return <Outlet />

    return (
        <div className="flex min-h-screen overflow-x-hidden bg-[#f7f9fa]">
            <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

            <div className="min-w-0 flex-1">
                <Topbar onMenuClick={() => setSidebarOpen(true)} />

                <main ref={revealRef} className="min-w-0 p-4 sm:p-6 lg:p-8">
                    <Outlet />
                </main>
            </div>
        </div>
    )
}
