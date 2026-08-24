import client from './client'

const base = '/db-designer'

export const dbDesignerApi = {
  // Tables
  listTables:       ()              => client.get(`${base}/tables`).then(r => r.data),
  getColumns:       (name)          => client.get(`${base}/tables/${name}/columns`).then(r => r.data),
  createTable:      (payload)       => client.post(`${base}/tables`, payload).then(r => r.data),
  addColumns:       (name, payload) => client.patch(`${base}/tables/${name}`, payload).then(r => r.data),
  listSystemColumns: ()             => client.get(`${base}/system-columns`).then(r => r.data),
  addSystemColumns: (name, cols)    => client.post(`${base}/tables/${name}/system-columns`, { system_columns: cols }).then(r => r.data),
  addRowId:         (name)          => client.post(`${base}/tables/${name}/add-row-id`).then(r => r.data),
  dropTable:        (name)          => client.delete(`${base}/tables/${name}`).then(r => r.data),

  // Table meta (FK + indexes)
  getTableMeta:     (name)          => client.get(`${base}/tables/${name}/meta`).then(r => r.data),

  // Foreign keys
  addForeignKey:    (name, payload) => client.post(`${base}/tables/${name}/foreign-keys`, payload).then(r => r.data),
  // Generic constraints (UNIQUE / CHECK)
  addConstraint:    (name, payload) => client.post(`${base}/tables/${name}/constraints`, payload).then(r => r.data),
  dropConstraint:   (name, cname)   => client.delete(`${base}/tables/${name}/constraints/${cname}`).then(r => r.data),
  // Column modify (nullable / default / data_type + length/precision/scale)
  modifyColumn:     (name, col, payload) => client.patch(`${base}/tables/${name}/columns/${col}`, payload).then(r => r.data),
  // Add computed (Postgres STORED generated column) to an existing table
  addComputed:      (name, payload) => client.post(`${base}/tables/${name}/computed`, payload).then(r => r.data),

  // Indexes
  addIndex:         (name, payload) => client.post(`${base}/tables/${name}/indexes`, payload).then(r => r.data),
  dropIndex:        (name, iname)   => client.delete(`${base}/tables/${name}/indexes/${iname}`).then(r => r.data),

  // Views
  listViews:        ()              => client.get(`${base}/views`).then(r => r.data),
  getView:          (name)          => client.get(`${base}/views/${name}`).then(r => r.data),
  createView:       (payload)       => client.post(`${base}/views`, payload).then(r => r.data),
  dropView:         (name)          => client.delete(`${base}/views/${name}`).then(r => r.data),

  // Triggers
  listTriggers:         ()                                => client.get(`${base}/triggers`).then(r => r.data),
  getTrigger:           (name, table)                     => client.get(`${base}/triggers/${name}`, { params: { table } }).then(r => r.data),
  createTrigger:        (payload)                         => client.post(`${base}/triggers`, payload).then(r => r.data),
  dropTrigger:          (name, table, dropFunction=false) => client.delete(`${base}/triggers/${name}`, { params: { table, drop_function: dropFunction } }).then(r => r.data),
  listTriggerFunctions: ()                                => client.get(`${base}/trigger-functions`).then(r => r.data),

  // Available tables for ERD / joins
  availableTables:  ()              => client.get(`${base}/available-tables`).then(r => r.data),

  // Field library picker
  fieldLibrary:     ()              => client.get(`${base}/field-library`).then(r => r.data),
  createFieldLibrary: (payload)     => client.post(`${base}/field-library`, payload).then(r => r.data),

  // AI
  ask:              (payload)       => client.post(`${base}/ask`, payload).then(r => r.data),
}
