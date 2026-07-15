import client from './client'

const notificationsApi = {
  // ── User inbox ─────────────────────────────────────────────────────────────
  inbox:        (page = 1, pageSize = 20) =>
    client.get('/notif/inbox', { params: { page, page_size: pageSize } }).then(r => r.data),

  unreadCount:  () =>
    client.get('/notif/inbox/count').then(r => r.data),

  markRead:     (id) =>
    client.put(`/notif/inbox/${id}/read`).then(r => r.data),

  markAllRead:  () =>
    client.put('/notif/inbox/read-all').then(r => r.data),

  // ── Admin — events ─────────────────────────────────────────────────────────
  listEvents:   () =>
    client.get('/notif/admin/events').then(r => r.data),

  createEvent:  (data) =>
    client.post('/notif/admin/events', data).then(r => r.data),

  updateEvent:  (id, data) =>
    client.put(`/notif/admin/events/${id}`, data).then(r => r.data),

  // ── Admin — rules ──────────────────────────────────────────────────────────
  listRules:    (eventCode) =>
    client.get('/notif/admin/rules', { params: eventCode ? { event_code: eventCode } : {} }).then(r => r.data),

  createRule:   (data) =>
    client.post('/notif/admin/rules', data).then(r => r.data),

  updateRule:   (id, data) =>
    client.put(`/notif/admin/rules/${id}`, data).then(r => r.data),

  toggleRule:   (id) =>
    client.patch(`/notif/admin/rules/${id}/toggle`).then(r => r.data),

  deleteRule:   (id) =>
    client.delete(`/notif/admin/rules/${id}`).then(r => r.data),

  // ── Admin — outbox log ─────────────────────────────────────────────────────
  outbox:       (filters = {}) =>
    client.get('/notif/admin/outbox', { params: filters }).then(r => r.data),

  updateStatus: (id, status, failureReason) =>
    client.patch(`/notif/admin/outbox/${id}/status`, null, {
      params: { status, ...(failureReason ? { failure_reason: failureReason } : {}) }
    }).then(r => r.data),

  clearCache:   (eventCode) =>
    client.post('/notif/admin/cache/clear', null, {
      params: eventCode ? { event_code: eventCode } : {}
    }).then(r => r.data),
}

export default notificationsApi
