import client from './client'

export const entityApi = {
  list: () => client.get('/entity/').then(r => r.data),
}

export const codeMasterApi = {
  list:        (params)     => client.get('/code-master', { params }).then(r => r.data),
  groups:      (params)     => client.get('/code-master/groups', { params }).then(r => r.data),
  createGroup: (group_name, entity) => client.post('/code-master/groups', { group_name, entity: entity || null }).then(r => r.data),
  updateGroup: (code_mst_id, group_name, entity) => client.put(`/code-master/groups/${code_mst_id}`, { group_name, entity: entity || null }).then(r => r.data),
  byGroup:     (gid)        => client.get(`/code-master/by-group/${gid}`).then(r => r.data),
  create:      (body)       => client.post('/code-master', body).then(r => r.data),
  update:      (id, body)   => client.put(`/code-master/${id}`, body).then(r => r.data),
  remove:      (id)         => client.delete(`/code-master/${id}`),
  importTsv:   (tsv_data, entity) => client.post('/code-master/import-tsv', { tsv_data, entity: entity || null }).then(r => r.data),
}
