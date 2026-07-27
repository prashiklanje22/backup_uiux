import client from './client'
const B = '/users'

export const usersApi = {
  list:         ()            => client.get(B).then(r => r.data),
  get:          (id)          => client.get(`${B}/${id}`).then(r => r.data),
  create:       (data)        => client.post(B, data).then(r => r.data),
  update:       (id, data)    => client.put(`${B}/${id}`, data).then(r => r.data),
  resetPassword:(id, pwd)     => client.put(`${B}/${id}/password`, { new_password: pwd }).then(r => r.data),
  assignRoles:  (id, codes)   => client.put(`${B}/${id}/roles`, { role_codes: codes }).then(r => r.data),
  toggleActive: (id)          => client.put(`${B}/${id}/toggle-active`).then(r => r.data),
  listRoles:    ()             => client.get(`${B}/roles`).then(r => r.data),
}
