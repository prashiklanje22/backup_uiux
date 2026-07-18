import client from './client'

const ADMIN = '/admin/dashboards'

export const dashboardEngineApi = {
  // ── Admin: Dashboard CRUD ─────────────────────────────────────────────────
  listRoles:    ()             => client.get(`${ADMIN}/roles`).then(r => r.data),
  list:         ()             => client.get(ADMIN).then(r => r.data),
  create:       (data)         => client.post(ADMIN, data).then(r => r.data),
  get:          (id)           => client.get(`${ADMIN}/${id}`).then(r => r.data),
  update:       (id, data)     => client.put(`${ADMIN}/${id}`, data).then(r => r.data),
  remove:       (id)           => client.delete(`${ADMIN}/${id}`).then(r => r.data),

  // ── Admin: Widget CRUD ────────────────────────────────────────────────────
  addWidget:    (id, data)     => client.post(`${ADMIN}/${id}/widgets`, data).then(r => r.data),
  updateWidget: (id, wid, d)   => client.put(`${ADMIN}/${id}/widgets/${wid}`, d).then(r => r.data),
  deleteWidget: (id, wid)      => client.delete(`${ADMIN}/${id}/widgets/${wid}`).then(r => r.data),

  // ── Admin: Layout & SQL preview ───────────────────────────────────────────
  saveLayout:   (id, widgets)  => client.post(`${ADMIN}/${id}/save-layout`, { widgets }).then(r => r.data),
  previewSql:   (sql_query)    => client.post(`${ADMIN}/widget-preview`, { sql_query }).then(r => r.data),

  // ── User-facing ───────────────────────────────────────────────────────────
  getConfigured: ()            => client.get('/dashboard/configured').then(r => r.data),
  getWidgetData: (key, sql)    => client.post('/dashboard/widget-data', { widget_key: key, sql_query: sql }).then(r => r.data),
}
