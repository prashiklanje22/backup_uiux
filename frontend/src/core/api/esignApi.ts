import client from './client'
const B = '/esign'

export const esignApi = {
  listConfig:  ()            => client.get(`${B}/config`).then(r => r.data),
  getConfig:   (scope)       => client.get(`${B}/config/${scope}`).then(r => r.data),
  saveConfig:  (payload)     => client.put(`${B}/config`, payload).then(r => r.data),
  status:      (tc, id)      => client.get(`${B}/status/${tc}/${id}`).then(r => r.data),
  sign:        (tc, id)      => client.post(`${B}/sign/${tc}/${id}`).then(r => r.data),
  verify:      (tc, id)      => client.get(`${B}/verify/${tc}/${id}`).then(r => r.data),
}
