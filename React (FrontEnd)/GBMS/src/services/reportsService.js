import { apiRequest } from './authService'

function queryString(params) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value)
  })
  return query.toString()
}

export const reportsService = {
  summary: (params) => apiRequest(`/api/v1/reports/summary?${queryString(params)}`),
  transactions: (params) => apiRequest(`/api/v1/reports/transactions?${queryString(params)}`),
  trends: (params) => apiRequest(`/api/v1/reports/trends?${queryString(params)}`),
}
