import client from './client'

export const customPageApi = {
  list:     ()           => client.get('/admin/custom-pages').then(r => r.data),
  get:      (code)       => client.get(`/admin/custom-pages/${code}`).then(r => r.data),
  create:   (data)       => client.post('/admin/custom-pages', data).then(r => r.data),
  update:   (code, data) => client.put(`/admin/custom-pages/${code}`, data).then(r => r.data),
  delete:   (code)       => client.delete(`/admin/custom-pages/${code}`),
  aiAssist: (data)       => client.post('/admin/custom-pages/ai-assist', data, { timeout: Number(import.meta.env.VITE_AI_TIMEOUT) || 300000 }).then(r => r.data),
}
