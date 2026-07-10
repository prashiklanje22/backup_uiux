import client from './client'

const base = '/db-designer'

export const dbDesignerApi = {
  // Tables
  listTables:      ()             => client.get(`${base}/tables`).then(r => r.data),
  getColumns:      (name)         => client.get(`${base}/tables/${name}/columns`).then(r => r.data),
  createTable:     (payload)      => client.post(`${base}/tables`, payload).then(r => r.data),
  addColumns:      (name, payload) => client.patch(`${base}/tables/${name}`, payload).then(r => r.data),

  // Views
  listViews:       ()             => client.get(`${base}/views`).then(r => r.data),
  getView:         (name)         => client.get(`${base}/views/${name}`).then(r => r.data),
  createView:      (payload)      => client.post(`${base}/views`, payload).then(r => r.data),
  dropView:        (name)         => client.delete(`${base}/views/${name}`).then(r => r.data),

  // Available tables for ERD / joins
  availableTables: ()             => client.get(`${base}/available-tables`).then(r => r.data),

  // Field library picker
  fieldLibrary:    ()             => client.get(`${base}/field-library`).then(r => r.data),

  // AI
  ask:             (payload)      => client.post(`${base}/ask`, payload).then(r => r.data),
}
