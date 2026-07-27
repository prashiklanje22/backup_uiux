// ─── Tour steps per admin page ─────────────────────────────────────────────────
// Each key matches the admin route. Steps use CSS selectors to highlight elements.

export const TOUR_STEPS = {

  overview: [
    { element: '#admin-overview-stats', popover: { title: 'Platform Stats', description: 'Quick summary of forms, workflows, users, and modules configured in the system.' } },
    { element: '#admin-overview-actions', popover: { title: 'Quick Actions', description: 'Jump directly to the most common tasks like creating a form or adding a workflow.' } },
  ],

  masters: [
    {
      element: '#md-header',
      popover: {
        title: '🗃️ Master Data',
        description: 'Master Data stores <strong>reference tables</strong> used across all forms — departments, offices, financial years, budget heads, and more. When a form field needs a dropdown populated from shared data, it reads from a master table.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#md-stats',
      popover: {
        title: '📊 Built-in vs Custom',
        description: '<strong>Built-in</strong> masters are pre-configured system tables (Financial Years, Departments, etc.). <strong>Custom</strong> masters are project-specific lookup tables you create for your own use cases.',
        side: 'bottom', align: 'end',
      },
    },
    {
      element: '#md-builtin-section',
      popover: {
        title: '🔧 Built-in Masters',
        description: 'These are the core reference tables shipped with the platform. Click any card to open that master and manage its records — add new financial years, departments, budget heads, etc.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#md-custom-section',
      popover: {
        title: '✨ Custom Masters',
        description: 'Create your own lookup tables here — for things the built-in masters don\'t cover. Custom masters can have any columns you define and are available as dropdown sources in the Field Library and Form Designer.',
        side: 'top', align: 'start',
      },
    },
    {
      element: '#md-custom-add-btn',
      popover: {
        title: '➕ Create Custom Master',
        description: 'Click <strong>New Master</strong> to define a new project-specific lookup table. You\'ll name it, define its columns, and then add records to it — exactly like a mini database table.',
        side: 'bottom', align: 'end',
      },
    },
  ],

  'field-library': [
    {
      element: '#fl-header',
      popover: {
        title: '📚 Welcome to Field Library',
        description: 'Field Library is where you define <strong>reusable field blueprints</strong>. Instead of configuring the same field (like Financial Year or Department) on every form separately, you define it once here and reuse it everywhere.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#fl-stats',
      popover: {
        title: '📊 Field Counts',
        description: '<strong>Fields</strong> shows the total library size. <strong>Common</strong> shows how many fields are auto-added to every new form you create — saving repetitive setup.',
        side: 'bottom', align: 'end',
      },
    },
    {
      element: '#fl-add-btn',
      popover: {
        title: '➕ Add a New Field',
        description: 'Click <strong>Add Field</strong> to define a new reusable field. You\'ll set its label, data type (VARCHAR, INTEGER, DATE…), whether it references a master table, and more. Once saved, it becomes available to all form designers.',
        side: 'bottom', align: 'end',
      },
    },
    {
      element: '#fl-common-banner',
      popover: {
        title: '⭐ Common Fields',
        description: 'Fields marked as <strong>Common</strong> are automatically injected into every new form — things like <em>created_by</em>, <em>remarks</em>, or <em>financial_year</em> that appear on almost every form. Hover any chip to edit it.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#fl-search',
      popover: {
        title: '🔍 Search Fields',
        description: 'Type a field <strong>name or code</strong> to instantly filter the list. Useful when the library grows large — find "department" or "amount" in one keystroke.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#fl-type-chips',
      popover: {
        title: '🏷️ Filter by Data Type',
        description: 'Click any type chip — <strong>VARCHAR, INTEGER, DATE, NUMERIC</strong> etc. — to show only fields of that type. Click the same chip again to clear the filter.',
        side: 'top', align: 'start',
      },
    },
    {
      element: '#fl-table',
      popover: {
        title: '📋 Field List',
        description: 'Each row is one reusable field. Columns show its <strong>Type</strong>, <strong>Reference</strong> (which master/lookup it points to), <strong>Section</strong> (where it appears on a form), and whether it\'s <strong>Required</strong>. Click the edit icon on any row to modify it.',
        side: 'top', align: 'start',
      },
    },
  ],

  'table-designer': [
    { popover: { title: 'Form Designer', description: 'This is where you design every form in the system — define columns, sections, field types, and layout.' } },
    { element: '#form-designer-list', popover: { title: 'Form List', description: 'All configured forms appear here. Click a form to open its designer.' } },
    { element: '#form-designer-new', popover: { title: 'Create New Form', description: 'Start a brand new form from scratch. You\'ll name it, assign it to a module, and then add fields.' } },
    { element: '#form-designer-generate', popover: { title: 'Regenerate', description: 'After changing field order or layout, click Regenerate to apply changes to the live form page.' } },
  ],

  lookups: [],

  modules: [
    { popover: { title: 'Module Manager', description: 'Modules are groupings of related forms shown together in the user sidebar (e.g. Budget Management, Sanction Management).' } },
    { element: '#modules-list', popover: { title: 'Module List', description: 'Each module has a name, icon, and ordering. Forms are assigned to modules in the Form Designer.' } },
    { element: '#modules-add', popover: { title: 'Create Module', description: 'Add a new module to group a set of related forms together in the navigation.' } },
  ],

  stages: [
    { popover: { title: 'Stage Catalog', description: 'Stages represent steps in an approval workflow — e.g. MAKER, CHECKER, APPROVER. They are defined here and reused across workflows.' } },
    { element: '#stages-list', popover: { title: 'Stage List', description: 'Every stage has a code, name, and type. Workflow designers pick from these when building approval flows.' } },
    { element: '#stages-add', popover: { title: 'Add Stage', description: 'Define a new stage. The stage code must be unique across the platform.' } },
  ],

  workflows: [
    { popover: { title: 'Workflow Designer', description: 'Workflows define the approval path for an application — which stages it passes through and in what order.' } },
    { element: '#workflow-list', popover: { title: 'Workflow List', description: 'Each workflow is tied to a module. When a user submits an application in that module, it follows this workflow.' } },
    { element: '#workflow-builder', popover: { title: 'Workflow Builder', description: 'Drag and connect stages to define the approval sequence. You can set conditions, SLA durations, and branching.' } },
  ],

  'stage-roles': [
    { popover: { title: 'Stage Roles', description: 'Defines which roles can act at each workflow stage. A MAKER stage role grants users of that role the ability to fill forms and submit applications.' } },
    { element: '#stage-roles-list', popover: { title: 'Role Assignments', description: 'Each row links a workflow stage to a role. Users with the assigned role will see those applications in their inbox.' } },
    { element: '#stage-roles-add', popover: { title: 'Assign Role to Stage', description: 'Pick a workflow, a stage within it, and the role that should handle that stage.' } },
  ],

  'doc-types': [
    { popover: { title: 'Document Types', description: 'Document types define what attachments are required or optional at each workflow stage. Users upload files of these types during the approval process.' } },
    { element: '#doc-types-list', popover: { title: 'Document Type List', description: 'Each doc type belongs to a stage and specifies whether the upload is mandatory.' } },
    { element: '#doc-types-add', popover: { title: 'Add Document Type', description: 'Define a new document requirement for a workflow stage.' } },
  ],

  access: [
    { popover: { title: 'Access Control', description: 'Control which users can access which forms. By default, all users with a role can see all forms — this lets you restrict specific forms to specific roles.' } },
    { element: '#access-roles-panel', popover: { title: 'Roles', description: 'Select a role from this list to see and edit which forms that role can access.' } },
    { element: '#access-forms-panel', popover: { title: 'Form Access', description: 'Toggle form access ON or OFF for the selected role. Changes take effect immediately.' } },
    { element: '#access-users-panel', popover: { title: 'User Assignments', description: 'Assign users to roles here. A user can have multiple roles, each granting access to different forms and workflow stages.' } },
  ],

  dashboards: [
    { popover: { title: 'Dashboard Engine', description: 'Create custom dashboards with charts and KPI tiles using real form data. Each dashboard can be shared with specific roles.' } },
    { element: '#dashboards-list', popover: { title: 'Dashboard List', description: 'All configured dashboards. Click to edit or preview a dashboard.' } },
    { element: '#dashboards-add', popover: { title: 'New Dashboard', description: 'Build a new dashboard — add chart widgets, KPI tiles, and connect them to form data sources.' } },
  ],

  reports: [
    {
      element: '#rb-header',
      popover: {
        title: '📊 Report Builder',
        description: 'Build custom reports from any form data in the system. Write SQL or use the visual builder, then display results as <strong>tables, bar charts, line charts, pie charts,</strong> or <strong>KPI cards</strong>. Reports can be run by users and exported to CSV.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#rb-new-btn',
      popover: {
        title: '➕ Create a Report',
        description: 'Click <strong>New Report</strong> to open the report editor. You\'ll write a SQL query against your live form tables, configure columns, and pick a chart type. The editor connects directly to your database schema.',
        side: 'bottom', align: 'end',
      },
    },
    {
      element: '#rb-views-btn',
      popover: {
        title: '👁️ Manage Database Views',
        description: '<strong>Views</strong> are saved SQL views created in the database. Define them here and they appear in the schema browser inside the editor — perfect for complex joins you want to reuse across multiple reports.',
        side: 'bottom', align: 'end',
      },
    },
    {
      element: '#rb-search',
      popover: {
        title: '🔍 Search Reports',
        description: 'Search by report name, code, or description to quickly find a saved report. Results filter instantly as you type.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#rb-type-filter',
      popover: {
        title: '🏷️ Filter by Chart Type',
        description: 'Show only reports of a specific output type — <strong>Table</strong>, <strong>Bar</strong>, <strong>Line</strong>, <strong>Pie</strong>, or <strong>Card</strong>. Each type renders differently when users run the report.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#rb-grid',
      popover: {
        title: '📋 Your Reports',
        description: 'Each card is a saved report. The coloured icon shows its chart type. <strong>Run</strong> executes it with live data, the pencil icon opens the editor, the download icon exports to CSV, and the red button deletes it. Reports marked with a dashboard badge are pinned to a dashboard.',
        side: 'top', align: 'start',
      },
    },
  ],

  'new-report': [
    {
      element: '#re-topbar',
      popover: {
        title: '📊 Creating a New Report',
        description: 'Start by typing a <strong>report name</strong> in the title bar. Then configure settings before writing your query — the Settings tab holds the report code (permanent identifier), chart type, and role access.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#re-settings-tab',
      popover: {
        title: '⚙️ Step 1 — Settings First',
        description: 'Open <strong>Settings</strong> first. Set the <strong>Report Code</strong> (snake_case, <em>cannot be changed after save</em>), pick a <strong>Chart Type</strong> (TABLE, BAR, LINE, PIE, CARD), and optionally restrict which roles can run the report.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#re-schema',
      popover: {
        title: '🗄️ Step 2 — Browse Your Data',
        description: 'Switch to <strong>Query Builder</strong>. This sidebar shows every form table and saved view. Click a table name to expand its columns. Click any <strong>column name</strong> to insert it at the cursor in the SQL editor — no typing needed.',
        side: 'right', align: 'start',
      },
    },
    {
      element: '#re-tab-bar',
      popover: {
        title: '✏️ Step 3 — Choose Your Mode',
        description: '<strong>Visual</strong> mode lets you drag-drop tables into a query without writing SQL. Switch to <strong>SQL</strong> mode for full control — paste any SELECT query or write from scratch with syntax highlighting.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#re-starter-templates',
      popover: {
        title: '⚡ Quick Start Templates',
        description: 'No query yet? Click a starter template to load a pre-written query for common patterns — budget summaries, pending approvals, department totals, status counts. Edit from there rather than starting from a blank slate.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#re-sql-area',
      popover: {
        title: '💻 Write Your SQL',
        description: 'Write any <code>SELECT</code> query here. Form tables are named <code>form_&lt;tablecode&gt;</code>. Add <code>:param_name</code> for user-fillable filter inputs — they appear automatically as input fields above the results. Press <strong>Ctrl+Enter</strong> to run.',
        side: 'top', align: 'start',
      },
    },
    {
      element: '#re-results',
      popover: {
        title: '📊 Step 4 — Run & Verify',
        description: 'Click <strong>Run</strong> to execute the query. Results appear here — verify the data looks correct. Then use the <strong>Columns</strong> button in the top bar to rename headers, format numbers (currency, %, date), or hide columns. Hit <strong>Save</strong> when done.',
        side: 'top', align: 'start',
      },
    },
  ],

  'manage-views': [
    {
      element: '#vm-header',
      popover: {
        title: '👁️ What are DB Views?',
        description: 'Views are saved SQL queries stored as virtual tables in the database — prefixed <code>vw_</code>. Use them to encapsulate complex joins or aggregations you want to reuse across multiple reports. They appear under the <strong>Views</strong> tab in the report editor\'s schema browser.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#vm-new-btn',
      popover: {
        title: '➕ Create a View',
        description: 'Click <strong>New View</strong> to open the view designer. Write a SELECT query using Visual or SQL mode, test it against live data (5-row preview), then save. The view is created as <code>vw_yourcode</code> in the database and appears in the report editor immediately.',
        side: 'bottom', align: 'end',
      },
    },
    {
      element: '#vm-grid',
      popover: {
        title: '📋 Saved Views',
        description: 'Each card shows a saved view with a live SQL preview. The purple badge shows the actual database view name. Click the <strong>pencil icon</strong> to edit the query, or the <strong>red icon</strong> to permanently drop the view — any reports using it will break, so check first.',
        side: 'top', align: 'start',
      },
    },
  ],

  'view-modal': [
    {
      element: '#vm-modal-topbar',
      popover: {
        title: '🏗️ View Designer',
        description: 'Type the <strong>view name</strong> in the title (what users see in the report schema browser). Use <strong>Visual</strong> mode to build a query with drag-drop tables, or <strong>SQL</strong> mode to write raw SQL. The view code becomes <code>vw_yourcode</code> in the database.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#vm-modal-meta',
      popover: {
        title: '🏷️ Code & Description',
        description: '<strong>Code</strong> is the permanent unique identifier — lowercase letters and underscores only, <code>vw_</code> prefix added automatically. Add a <strong>description</strong> to document what this view contains so teammates know when to use it.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#vm-modal-sql',
      popover: {
        title: '💻 Write the Query',
        description: 'Write a <code>SELECT</code> query here — this becomes the view body. Join multiple form tables, apply <code>SUM</code>/<code>COUNT</code> aggregations, add <code>WHERE</code> filters, alias columns. Only SELECT is allowed — INSERT/UPDATE/DELETE/DDL are blocked.',
        side: 'top', align: 'start',
      },
    },
    {
      element: '#vm-modal-test',
      popover: {
        title: '🧪 Test Before Saving',
        description: 'Click <strong>Test Query (5 rows)</strong> to run against the live database and preview results. Errors appear in red with the exact PostgreSQL message. Fix any issues before saving — this preview does <em>not</em> create the view.',
        side: 'bottom', align: 'end',
      },
    },
    {
      element: '#vm-modal-ai',
      popover: {
        title: '🤖 Ask AI for Help',
        description: 'Describe what you want in plain English — <em>"total approved budget by department for the current financial year"</em> — and the AI generates SQL using your actual table names and columns. Review before inserting.',
        side: 'bottom', align: 'end',
      },
    },
    {
      element: '#vm-modal-save',
      popover: {
        title: '✅ Create the View',
        description: 'Click <strong>Create View</strong> to save. This runs <code>CREATE OR REPLACE VIEW vw_yourcode AS ...</code> in the database. The view immediately appears in the report editor\'s schema browser under the <strong>Views</strong> tab — ready to use in any report.',
        side: 'bottom', align: 'end',
      },
    },
  ],

  'report-editor': [
    {
      element: '#re-schema',
      popover: {
        title: '🗄️ Schema Browser',
        description: 'Your live database schema — every generated form table plus any SQL Views you\'ve created. Click a <strong>table name</strong> to expand its columns. Click any <strong>column name</strong> to instantly insert it at the cursor position in the SQL editor.',
        side: 'right', align: 'start',
      },
    },
    {
      element: '#re-schema-tabs',
      popover: {
        title: '📑 Tables vs Views',
        description: '<strong>Tables</strong> are generated form tables (e.g. <code>form_budget_request</code>). <strong>Views</strong> are saved SQL views you create via Manage Views — great for complex joins you reuse across reports. Use the search box to filter by table or column name.',
        side: 'right', align: 'start',
      },
    },
    {
      element: '#re-topbar',
      popover: {
        title: '🎛️ Report Controls',
        description: 'Edit the <strong>report name</strong> inline — this is what users see. Execution time (ms) appears after each run. <strong>Ask AI</strong> generates SQL from plain English. <strong>Columns</strong> opens the column configurator after running. <strong>Run</strong> executes the query. <strong>Save</strong> persists all changes.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#re-tab-bar',
      popover: {
        title: '📌 Query Builder & Settings',
        description: '<strong>Query Builder</strong> is where you write SQL and see results. Switch between <strong>Visual</strong> mode (drag-drop table builder) and <strong>SQL</strong> mode (raw SQL editor). <strong>Settings</strong> lets you set the report code, chart type, allowed roles, and dashboard visibility.',
        side: 'bottom', align: 'start',
      },
    },
    {
      element: '#re-sql-area',
      popover: {
        title: '💻 SQL Editor',
        description: 'Write your query here with syntax highlighting and line numbers. Press <strong>Tab</strong> to indent, <strong>Ctrl+Enter</strong> to run. Click any column in the left schema sidebar to insert it at the cursor. Use <code>:param_name</code> syntax to add dynamic filter parameters — input fields appear automatically above the results.',
        side: 'top', align: 'start',
      },
    },
    {
      element: '#re-results',
      popover: {
        title: '📊 Live Results',
        description: 'Query results appear in a sortable, filterable, paginated table. Click column headers to sort. Use the <strong>Columns</strong> button in the top bar to rename columns, change number formats (currency, %, date), hide columns, or set alignment — these settings are saved with the report.',
        side: 'top', align: 'start',
      },
    },
  ],

  procedures: [],

  'form-rules': [],

}
