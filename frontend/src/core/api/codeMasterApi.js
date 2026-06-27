import client from './client'

export const codeMasterApi = {
  list:        (params)     => client.get('/code-master', { params }).then(r => r.data),
  groups:      ()           => client.get('/code-master/groups').then(r => r.data),
  createGroup: (group_name) => client.post('/code-master/groups', { group_name }).then(r => r.data),
  byGroup:     (gid)        => client.get(`/code-master/by-group/${gid}`).then(r => r.data),
  create:      (body)       => client.post('/code-master', body).then(r => r.data),
  update:      (id, body)   => client.put(`/code-master/${id}`, body).then(r => r.data),
  remove:      (id)         => client.delete(`/code-master/${id}`),
}
