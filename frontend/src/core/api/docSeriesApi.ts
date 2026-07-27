import client from './client'
const B = '/doc-series'

export const docSeriesApi = {
  list:           (params = {}) => client.get(B, { params }).then(r => r.data),
  get:            (id)          => client.get(`${B}/${id}`).then(r => r.data),
  create:         (data)        => client.post(B, data).then(r => r.data),
  update:         (id, data)    => client.put(`${B}/${id}`, data).then(r => r.data),
  remove:         (id)          => client.delete(`${B}/${id}`),
  listCounters:   (id)          => client.get(`${B}/${id}/counters`).then(r => r.data),
  resetCounter:   (id, periodKey, reason = '') =>
    client.post(`${B}/${id}/counters/${encodeURIComponent(periodKey)}/reset`, null, { params: { reason } }).then(r => r.data),
  preview:        (id)          => client.get(`${B}/${id}/preview`).then(r => r.data),
  listForms:      ()            => client.get(`${B}/meta/forms`).then(r => r.data),
  listColumns:    (formCode)    => client.get(`${B}/meta/columns`, { params: { form_code: formCode } }).then(r => r.data),
  listRefColumns: (formCode, columnCode) => client.get(`${B}/meta/ref-columns`, { params: { form_code: formCode, column_code: columnCode } }).then(r => r.data),
  listTenants:    ()            => client.get(`${B}/meta/tenants`).then(r => r.data),
}
