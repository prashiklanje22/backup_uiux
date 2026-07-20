import client from './client'

const BASE = '/admin'

export const adminApi = {
  // Lookups
  // getModules:   modules that have at least one form (sidebar/nav)
  // getAllModules: every module in cfg_modules master table (Table Designer dropdown)
  getModules:       () => client.get('/modules').then(r => r.data),
  getAllModules:     () => client.get('/modules?all=true').then(r => r.data),
  getMasterTables:  () => client.get(`${BASE}/master-tables`).then(r => r.data),
  getSourceTables:  () => client.get(`${BASE}/source-tables`).then(r => r.data),

  // Tables
  listTables:   ()             => client.get(`${BASE}/tables`).then(r => r.data),
  getTable:     (code)         => client.get(`${BASE}/tables/${code}`).then(r => r.data),
  createTable:  (data)         => client.post(`${BASE}/tables`, data).then(r => r.data),
  updateTable:     (code, data)   => client.put(`${BASE}/tables/${code}`, data).then(r => r.data),
  setFormWorkflow: (code, data)   => client.put(`${BASE}/tables/${code}/workflow`, data).then(r => r.data),
  deleteTable:     (code)         => client.delete(`${BASE}/tables/${code}`),
  setDisplaySql:   (code, sql, mapping) => client.patch(`${BASE}/tables/${code}/display-sql`, { display_sql: sql || null, display_sql_mapping: mapping || null }).then(r => r.data),
  detectDisplaySqlColumns: (code, sql) => client.post(`${BASE}/tables/${code}/display-sql/columns`, { sql }).then(r => r.data),

  // Columns
  listColumns:  (code)         => client.get(`${BASE}/tables/${code}/columns`).then(r => r.data),
  addColumn:    (code, data)   => client.post(`${BASE}/tables/${code}/columns`, data).then(r => r.data),
  updateColumn: (code, id, data) => client.put(`${BASE}/tables/${code}/columns/${id}`, data).then(r => r.data),
  deleteColumn: (code, id)     => client.delete(`${BASE}/tables/${code}/columns/${id}`),

  // Form ordering
  updateFormOrder: (code, orderIndex) => client.patch(`${BASE}/tables/${code}/order`, { order_index: orderIndex }).then(r => r.data),

  // Generator
  generate:    (code)          => client.post(`${BASE}/tables/${code}/generate`).then(r => r.data),
  previewSql:  (code)          => client.get(`${BASE}/tables/${code}/preview-sql`).then(r => r.data),
  getMigrations:(code)         => client.get(`${BASE}/tables/${code}/migrations`).then(r => r.data),
}
