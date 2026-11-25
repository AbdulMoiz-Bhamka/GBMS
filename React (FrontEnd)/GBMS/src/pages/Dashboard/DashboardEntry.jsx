import { useAuth } from '../../auth/useAuth'
import DashboardPage from './Dashboard'
import WorkerModePage from '../Workers/WorkerModePage'

export default function DashboardEntry() {
  const { user } = useAuth()
  return user?.role_name === 'WORKER' ? <WorkerModePage /> : <DashboardPage />
}
