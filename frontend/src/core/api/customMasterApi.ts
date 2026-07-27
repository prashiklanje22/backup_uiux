import client from './client'
const B = '/custom-masters'

export const customMasterApi = {
  // Master definitions
  listMasters:    ()                      => client.get(B).then(r => r.data),
  createMaster:   (data)                  => client.post(B, data).then(r => r.data),
  updateMaster:   (code, data)            => client.put(`${B}/${code}`, data).then(r => r.data),
  deleteMaster:   (code)                  => client.delete(`${B}/${code}`),

  // Extra columns
  listColumns:    (code)                  => client.get(`${B}/${code}/columns`).then(r => r.data),
  addColumn:      (code, data)            => client.post(`${B}/${code}/columns`, data).then(r => r.data),
  updateColumn:   (code, colCode, data)   => client.put(`${B}/${code}/columns/${colCode}`, data).then(r => r.data),
  dropColumn:     (code, colCode)         => client.delete(`${B}/${code}/columns/${colCode}`),

  // Introspect columns of a master table (for FK ref-column picker)
  getTableColumns: (table)               => client.get(`${B}/table-columns`, { params: { table } }).then(r => r.data),

  // Records within a master
  listRecords:    (code, params = {})     => client.get(`${B}/${code}/records`, { params }).then(r => r.data),
  createRecord:   (code, data)            => client.post(`${B}/${code}/records`, data).then(r => r.data),
  updateRecord:   (code, id, data)        => client.put(`${B}/${code}/records/${id}`, data).then(r => r.data),
  deleteRecord:   (code, id)              => client.delete(`${B}/${code}/records/${id}`),
}
