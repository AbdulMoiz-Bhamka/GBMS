import assert from 'node:assert/strict'
import test from 'node:test'
import { visibleCompanyModulePaths } from './navigationAccess.js'

test('a company admin sees each implemented module granted by the backend', () => {
  const user = {
    role_name: 'COMPANY_ADMIN',
    company_id: 41,
    permissions: ['users.view', 'inventory.view', 'inventory.barcode.manage', 'suppliers.view', 'purchasing.view', 'reports.view'],
  }

  assert.deepEqual(visibleCompanyModulePaths(user), [
    '/users', '/inventory', '/barcodes', '/suppliers', '/purchase-orders', '/reports',
  ])
})

test('barcode workspace is hidden without its explicit permission', () => {
  assert.deepEqual(visibleCompanyModulePaths({
    role_name: 'SUB_ADMIN', company_id: 41, permissions: ['inventory.view'],
  }), ['/inventory'])
})

test('reporting is hidden without its explicit company permission', () => {
  assert.equal(visibleCompanyModulePaths({
    role_name: 'SUB_ADMIN', company_id: 41, permissions: ['purchasing.view'],
  }).includes('/reports'), false)
})

test('navigation hides modules without permission and never shows tenant modules without a company', () => {
  assert.deepEqual(visibleCompanyModulePaths({
    role_name: 'INVENTORY_USER', company_id: 41, permissions: ['inventory.view'],
  }), ['/inventory'])
  assert.deepEqual(visibleCompanyModulePaths({
    role_name: 'SUPER_ADMIN', company_id: null, permissions: ['inventory.view'],
  }), [])
})

test('material request review navigation requires the explicit reviewer permission', () => {
  assert.deepEqual(visibleCompanyModulePaths({
    role_name: 'INVENTORY_USER', company_id: 41, permissions: ['inventory.material_request.review'],
  }), ['/material-requests'])
})
