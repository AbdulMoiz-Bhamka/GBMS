import { apiRequest } from './authService'

export const materialHandlingService = {
  scan: (barcode) => apiRequest(`/api/v1/material-handling/scan/${encodeURIComponent(barcode)}`),
  request: (payload) => apiRequest('/api/v1/material-handling/requests', { method: 'POST', body: JSON.stringify(payload) }),
  mine: () => apiRequest('/api/v1/material-handling/requests/mine'),
  pending: (status = 'PENDING') => apiRequest(`/api/v1/material-handling/requests?status=${encodeURIComponent(status)}`),
  review: (id, decision, note = '') => apiRequest(`/api/v1/material-handling/requests/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, note }) }),
  label: (id) => apiRequest(`/api/v1/material-handling/requests/${id}/label`),
}
