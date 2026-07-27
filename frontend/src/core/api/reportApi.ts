import client from './client'
const B = '/reports'

export const reportApi = {
  // Schema (returns { tables: {...}, views: {...} })
  schema:    ()            => client.get(`${B}/schema`).then(r => r.data),

  // Saved reports CRUD
  list:      ()            => client.get(B).then(r => r.data),
  myList:    ()            => client.get(`${B}/my`).then(r => r.data),
  get:       (id)          => client.get(`${B}/${id}`).then(r => r.data),
  create:    (data)        => client.post(B, data).then(r => r.data),
  update:    (id, data)    => client.put(`${B}/${id}`, data).then(r => r.data),
  delete:    (id)          => client.delete(`${B}/${id}`),
  preview:   (data)        => client.post(`${B}/preview`, data).then(r => r.data),
  ask:           (data)    => client.post(`${B}/ask`,            data).then(r => r.data),
  filterOptions: (sql)     => client.post(`${B}/filter-options`, { sql }).then(r => r.data),
  run:       (id, params)  => client.post(`${B}/${id}/run`, { params }).then(r => r.data),
  exportUrl: (id)          => `/api/reports/${id}/export`,

  // View CRUD (vw_* prefix enforced by backend)
  views: {
    list:   ()             => client.get(`${B}/views`).then(r => r.data),
    create: (data)         => client.post(`${B}/views`, data).then(r => r.data),
    update: (code, data)   => client.put(`${B}/views/${code}`, data).then(r => r.data),
    delete: (code)         => client.delete(`${B}/views/${code}`),
  },
}
