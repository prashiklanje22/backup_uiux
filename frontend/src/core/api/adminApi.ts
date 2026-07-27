import client from './client'
import type { Column, FormTable } from '../../types/domain'

const BASE = '/admin'

export const adminApi = {
  // Lookups — getModules: modules with ≥1 form (nav); getAllModules: every cfg_modules row
  getModules:       (): Promise<any>        => client.get('/modules').then(r => r.data),
  getAllModules:    (): Promise<any>        => client.get('/modules?all=true').then(r => r.data),
  getMasterTables:  (): Promise<any>        => client.get(`${BASE}/master-tables`).then(r => r.data),
  getSourceTables:  (): Promise<any>        => client.get(`${BASE}/source-tables`).then(r => r.data),

  // Tables
  listTables:   (params?: Record<string, unknown>): Promise<FormTable[]> =>
    client.get(`${BASE}/tables`, { params }).then(r => r.data),
  getTable:     (code: string): Promise<FormTable>       => client.get(`${BASE}/tables/${code}`).then(r => r.data),
  createTable:  (data: Partial<FormTable>): Promise<FormTable> => client.post(`${BASE}/tables`, data).then(r => r.data),
  updateTable:  (code: string, data: Partial<FormTable>): Promise<FormTable> =>
    client.put(`${BASE}/tables/${code}`, data).then(r => r.data),
  setFormWorkflow: (code: string, data: unknown): Promise<any> =>
    client.put(`${BASE}/tables/${code}/workflow`, data).then(r => r.data),
  deleteTable:  (code: string) => client.delete(`${BASE}/tables/${code}`),
  setDisplaySql: (code: string, sql?: string | null, mapping?: unknown): Promise<any> =>
    client.patch(`${BASE}/tables/${code}/display-sql`, { display_sql: sql || null, display_sql_mapping: mapping || null }).then(r => r.data),
  detectDisplaySqlColumns: (code: string, sql: string): Promise<any> =>
    client.post(`${BASE}/tables/${code}/display-sql/columns`, { sql }).then(r => r.data),

  // Columns
  listColumns:  (code: string): Promise<Column[]> => client.get(`${BASE}/tables/${code}/columns`).then(r => r.data),
  addColumn:    (code: string, data: Partial<Column>): Promise<Column> =>
    client.post(`${BASE}/tables/${code}/columns`, data).then(r => r.data),
  updateColumn: (code: string, id: number, data: Partial<Column>): Promise<Column> =>
    client.put(`${BASE}/tables/${code}/columns/${id}`, data).then(r => r.data),
  deleteColumn: (code: string, id: number) => client.delete(`${BASE}/tables/${code}/columns/${id}`),

  // Form ordering
  updateFormOrder: (code: string, orderIndex: number): Promise<any> =>
    client.patch(`${BASE}/tables/${code}/order`, { order_index: orderIndex }).then(r => r.data),

  // Generator
  generate:     (code: string): Promise<any> => client.post(`${BASE}/tables/${code}/generate`).then(r => r.data),
  previewSql:   (code: string): Promise<{ sql: string }> => client.get(`${BASE}/tables/${code}/preview-sql`).then(r => r.data),
  getMigrations:(code: string): Promise<any> => client.get(`${BASE}/tables/${code}/migrations`).then(r => r.data),
}
