import client from './client'

export const moduleApi = {
  list:         ()           => client.get('/modules').then(r => r.data),
  // Same endpoint, ?all=true returns every module (needed for the parent-picker etc.)
  listAll:      ()           => client.get('/modules', { params: { all: true } }).then(r => r.data),
  create:       (data)       => client.post('/modules', data).then(r => r.data),
  update:       (code, data) => client.put(`/modules/${code}`, data).then(r => r.data),
  toggle:       (code)       => client.put(`/modules/${code}/toggle`).then(r => r.data),
  listForms:    (code)       => client.get(`/modules/${code}/forms`).then(r => r.data),
}

export const formWorkflowApi = {
  listForms:      ()                  => client.get('/form-workflow/forms').then(r => r.data),
  assignWorkflow: (tableCode, wfCode) => client.put(`/form-workflow/forms/${tableCode}/assign-workflow`, { workflow_code: wfCode }).then(r => r.data),
  toggleActive:   (tableCode)         => client.put(`/form-workflow/forms/${tableCode}/toggle-active`).then(r => r.data),
}
