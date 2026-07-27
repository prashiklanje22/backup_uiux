import client from './client'

// Admin CRUD (superuser)
export const adminChecklist = {
  list: (tableCode) =>
    client.get(`/admin/doc-checklist${tableCode ? `?table_code=${tableCode}` : ''}`).then(r => r.data),
  create: (data) =>
    client.post('/admin/doc-checklist', data).then(r => r.data),
  update: (id, data) =>
    client.put(`/admin/doc-checklist/${id}`, data).then(r => r.data),
  remove: (id) =>
    client.delete(`/admin/doc-checklist/${id}`),
}

// Public — all authenticated users
export const getChecklistRules = (tableCode, stage) =>
  client.get(`/doc-checklist/rules/${tableCode}${stage ? `?stage=${stage}` : ''}`).then(r => r.data)

export const checkMissingDocs = (tableCode, recordId, stage) =>
  client.get(`/doc-checklist/check/${tableCode}/${recordId}${stage ? `?stage=${stage}` : ''}`).then(r => r.data)

// Uploads
export const listUploads = (tableCode, recordId) =>
  client.get(`/doc-checklist/uploads/${tableCode}/${recordId}`).then(r => r.data)

export const uploadDocument = (tableCode: any, recordId: any, checklistId: any, file: any, onProgress?: any, docTypeCode?: any) => {
  const form = new FormData()
  form.append('file', file)
  const qs = docTypeCode ? `?doc_type_code=${encodeURIComponent(docTypeCode)}` : ''
  return client.post(`/doc-checklist/uploads/${tableCode}/${recordId}/${checklistId}${qs}`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
  }).then(r => r.data)
}

export const deleteUpload = (id) => client.delete(`/doc-checklist/uploads/${id}`)

// App-level stage document uploads (not tied to a form record)
export const listAppUploads = (appId) =>
  client.get(`/doc-checklist/app-uploads/${appId}`).then(r => r.data)

export const uploadStageDoc = (appId, stageCode, docTypeCode, file) => {
  const form = new FormData()
  form.append('file', file)
  return client.post(
    `/doc-checklist/app-uploads/${appId}/${stageCode}/${docTypeCode}`,
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  ).then(r => r.data)
}

export const verifyUpload = (id, status, remarks) =>
  client.post(`/doc-checklist/uploads/${id}/verify`, { status, remarks }).then(r => r.data)

export const downloadUrl = (id) => `/api/doc-checklist/uploads/${id}/download`
