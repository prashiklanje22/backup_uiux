import client from './client'
const B = '/workflow-admin'

export const workflowAdminApi = {
  // workflows
  listWorkflows:     ()          => client.get(`${B}/workflows`).then(r=>r.data),
  getWorkflow:       (code)      => client.get(`${B}/workflows/${code}`).then(r=>r.data),
  getStages:         (code)      => client.get(`${B}/workflows/${code}/stages`).then(r=>r.data),
  // Stage → role mapping (global per stage — same cfg_stage_role table as the Stage Roles menu)
  listAllRoles:      ()          => client.get('/roles').then(r=>r.data),
  getStageRoles:     (stage)     => client.get(`/admin/stages/${stage}/roles`).then(r=>r.data),
  setStageRoles:     (stage, role_codes) => client.put(`/admin/stages/${stage}/roles`, { role_codes }).then(r=>r.data),
  createWorkflow:    (data)      => client.post(`${B}/workflows`,data).then(r=>r.data),
  updateWorkflow:    (code,data) => client.put(`${B}/workflows/${code}`,data).then(r=>r.data),
  deleteWorkflow:    (code)      => client.delete(`${B}/workflows/${code}`),
  // transitions
  listTransitions:   (code)      => client.get(`${B}/workflows/${code}/transitions`).then(r=>r.data),
  addTransition:     (code,data) => client.post(`${B}/workflows/${code}/transitions`,data).then(r=>r.data),
  updateTransition:  (code,id,data) => client.put(`${B}/workflows/${code}/transitions/${id}`,data).then(r=>r.data),
  deleteTransition:  (code,id)   => client.delete(`${B}/workflows/${code}/transitions/${id}`),
  // helpers
  getAvailableRoles: ()          => client.get(`${B}/available-roles`).then(r=>r.data),
}

export const permissionsApi = {
  getMatrix:  ()                       => client.get('/permissions/matrix').then(r=>r.data),
  getRoles:   ()                       => client.get('/permissions/roles').then(r=>r.data),
  setPermission: (data)                => client.post('/permissions/set',data).then(r=>r.data),
  deletePermission: (roleCode,formCode)=> client.delete(`/permissions/${roleCode}/${formCode}`),
}
