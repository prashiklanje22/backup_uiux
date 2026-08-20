// English messages — the baseline. Every key here should also exist in hi.ts.
// Missing translations in other locales fall back to English at runtime so
// nothing ever renders as an empty string.
//
// Scope: user-facing surfaces only (login screen, user panel, forms).
// The admin panel is intentionally English-only — do not add admin keys here.
const en = {
  // ── Language switcher ────────────────────────────────────────────────────
  locale_english:            'English',
  locale_hindi:              'हिन्दी',

  // ── Header / shell ───────────────────────────────────────────────────────
  header_logout:             'Logout',
  header_notifications:      'Notifications',
  header_two_factor:         'Two-factor authentication',
  header_language:           'Language',
  header_search:             'Search',
  header_notifications_none: 'No notifications',
  header_mark_all_read:      'Mark all read',
  header_view_all:           'View all',

  // ── Sidebar (user panel) ─────────────────────────────────────────────────
  sidebar_applications:      'Applications',
  sidebar_my_inbox:          'My Inbox',
  sidebar_my_applications:   'My Applications',
  sidebar_new_application:   'New Application',
  sidebar_modules:           'Modules',
  sidebar_pages:             'Pages',
  sidebar_reports:           'Reports',
  sidebar_management:        'Management',
  sidebar_admin:             'Admin',
  sidebar_platform:          'GFP Platform',

  // ── Login page ───────────────────────────────────────────────────────────
  login_welcome:             'Welcome Back',
  login_tagline:             'Sign in to access your dashboard and manage financial workflows.',
  login_platform_label:      'Government Financial Platform',
  login_id_label:            'Login ID',
  login_password_label:      'Password',
  login_id_placeholder:      'Enter your login ID',
  login_password_placeholder:'Enter your password',
  login_sign_in:             'Sign In',
  login_signing_in:          'Signing in...',
  login_sso:                 'Sign in with SSO',
  login_quick_dev:           'Quick Login — Dev Only',
  login_failed:              'Login failed. Check credentials.',
  login_footer:              'GFP Platform v1.0 · Confidential',
  login_or:                  'or',

  // ── MFA / Two-factor ─────────────────────────────────────────────────────
  mfa_verify_title:          'Two-factor authentication',
  mfa_enroll_title:          'Set up two-factor auth',
  mfa_verify_hint:           'Enter the 6-digit code from your authenticator app',
  mfa_enroll_hint:           'Scan the QR code, then enter the 6-digit code',
  mfa_code_label:            'Authentication code',
  mfa_verify_button:         'Verify',
  mfa_enroll_button:         'Enable & continue',
  mfa_verifying:             'Verifying...',
  mfa_back_to_login:         '← Back to login',
  mfa_incorrect:             'Incorrect authentication code.',

  // ── Inbox ────────────────────────────────────────────────────────────────
  inbox_title:               'My Inbox',
  inbox_subtitle:            'Applications assigned to you',
  inbox_empty:               'Inbox is empty',
  inbox_empty_hint:          'No applications assigned to you in the selected date range — widen the range above',
  inbox_search_placeholder:  'Search app no, status, stage…',
  inbox_urgent:              '{count} urgent',
  inbox_of_total:            '{shown} of {total} items',

  // ── My Applications ──────────────────────────────────────────────────────
  apps_title:                'My Applications',
  apps_subtitle:             'All applications you created or are involved in',
  apps_new:                  'New Application',
  apps_empty:                'No applications found',

  // ── New Application ──────────────────────────────────────────────────────
  newapp_title:              'New Application',
  newapp_subtitle:           'Select a workflow to start a new application',
  newapp_no_workflows:       'No workflows available',
  newapp_get_started:        'Get started',
  newapp_remarks:            'Optional remarks',

  // ── Application Detail / Workspace ───────────────────────────────────────
  appdet_not_found:          'Application not found or access denied',
  appdet_go_back:            'Go Back',
  appdet_history:            'History',
  appdet_documents:          'Documents',
  appdet_submit_for_review:  'Submit for Review',
  appdet_workflow_history:   'Workflow History',
  appdet_upload_documents:   'Upload Documents',
  appdet_stage_timeline:     'Stage Timeline',
  appdet_forms:              'Forms',
  appdet_no_stages:          'No stages yet',
  appdet_select_form:        'Select a form from the left panel',
  appdet_form_fill:          'Fill',
  appdet_form_current:       'Current',
  appdet_form_done:          'Done',
  appdet_form_required:      'Required',
  appdet_form_optional:      'Optional',
  appdet_form_in_progress:   'In Progress',
  appdet_form_new:           'New',
  appdet_form_no_doc:        'No document uploaded',

  // ── Dashboard tiles ──────────────────────────────────────────────────────
  dash_pending_approvals:    'Pending Approvals by Form',
  dash_pending_none:         'No pending approvals right now',
  dash_budget_by_head:       'Budget Allocation by Head',
  dash_budget_none:          'No budget allocations yet',
  dash_forms_overview:       'All Forms Overview',
  dash_recent_records:       'Recently Updated Records',
  dash_recent_none:          'No records yet',

  // ── Common ───────────────────────────────────────────────────────────────
  common_refresh:            'Refresh',
  common_save:               'Save',
  common_cancel:             'Cancel',
  common_close:              'Close',
  common_clear:              'Clear',
  common_search:             'Search',
  common_loading:            'Loading…',
  common_open:               'Open',
  common_delete:             'Delete',
  common_confirm:            'Confirm',
  common_yes:                'Yes',
  common_no:                 'No',
}

export type MessageKey = keyof typeof en
export default en
