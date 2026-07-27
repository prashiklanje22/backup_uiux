import client from './client'
const B = '/master-crud'

export const masterCrudApi = {
  // Financial Years
  listFinancialYears:   ()        => client.get(`${B}/financial-years`).then(r => r.data),
  createFinancialYear:  (data)    => client.post(`${B}/financial-years`, data).then(r => r.data),
  updateFinancialYear:  (id, data)=> client.put(`${B}/financial-years/${id}`, data).then(r => r.data),
  deleteFinancialYear:  (id)      => client.delete(`${B}/financial-years/${id}`),

  // Departments
  listDepartments:      ()        => client.get(`${B}/departments`).then(r => r.data),
  createDepartment:     (data)    => client.post(`${B}/departments`, data).then(r => r.data),
  updateDepartment:     (id, data)=> client.put(`${B}/departments/${id}`, data).then(r => r.data),
  deleteDepartment:     (id)      => client.delete(`${B}/departments/${id}`),

  // Budget Heads
  listBudgetHeads:      ()        => client.get(`${B}/budget-heads`).then(r => r.data),
  createBudgetHead:     (data)    => client.post(`${B}/budget-heads`, data).then(r => r.data),
  updateBudgetHead:     (id, data)=> client.put(`${B}/budget-heads/${id}`, data).then(r => r.data),
  deleteBudgetHead:     (id)      => client.delete(`${B}/budget-heads/${id}`),

  // Offices
  listOffices:          ()        => client.get(`${B}/offices`).then(r => r.data),
  createOffice:         (data)    => client.post(`${B}/offices`, data).then(r => r.data),
  updateOffice:         (id, data)=> client.put(`${B}/offices/${id}`, data).then(r => r.data),
  deleteOffice:         (id)      => client.delete(`${B}/offices/${id}`),

  // Countries
  listCountries:        ()        => client.get(`${B}/countries`).then(r => r.data),
  createCountry:        (data)    => client.post(`${B}/countries`, data).then(r => r.data),
  updateCountry:        (id, data)=> client.put(`${B}/countries/${id}`, data).then(r => r.data),
  deleteCountry:        (id)      => client.delete(`${B}/countries/${id}`),

  // States
  listStates:           (params={})=> client.get(`${B}/states`, { params }).then(r => r.data),
  createState:          (data)     => client.post(`${B}/states`, data).then(r => r.data),
  updateState:          (id, data) => client.put(`${B}/states/${id}`, data).then(r => r.data),
  deleteState:          (id)       => client.delete(`${B}/states/${id}`),

  // Cities
  listCities:           (params={})=> client.get(`${B}/cities`, { params }).then(r => r.data),
  createCity:           (data)     => client.post(`${B}/cities`, data).then(r => r.data),
  updateCity:           (id, data) => client.put(`${B}/cities/${id}`, data).then(r => r.data),
  deleteCity:           (id)       => client.delete(`${B}/cities/${id}`),

  // Transaction Type Codes (T-Code)
  listTCodes:           (params={})=> client.get(`${B}/t-codes`, { params }).then(r => r.data),
  createTCode:          (data)     => client.post(`${B}/t-codes`, data).then(r => r.data),
  updateTCode:          (id, data) => client.put(`${B}/t-codes/${id}`, data).then(r => r.data),
  deleteTCode:          (id)       => client.delete(`${B}/t-codes/${id}`),

  // Account Heads & Program Categories are now custom masters
  // (master_account_heads / master_program_categories) — use customMasterApi.

  // Code Master lookups (for form dropdowns backed by Code Master)
  listCodeMasterGroups: ()      => client.get('/code-master/groups').then(r => r.data),
  listCodesByGroup:     (gid)   => client.get(`/code-master/by-group/${gid}`).then(r => r.data),

  // Generic table lookup for FK dropdowns (works for core + custom-master tables)
  masterLookup:         (table, params = {}) => client.get(`/masters/${table}/lookup`, { params }).then(r => r.data),
}
