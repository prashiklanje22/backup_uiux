// Shared domain types — mirror the backend's cfg_gen_* shapes (_table_to_dict / Pydantic).
// Kept intentionally permissive where the backend is dynamic; tighten over time.

export type FormType =
  | 'SINGLE' | 'HEAD_LINES' | 'WIZARD' | 'TABBED'
  | 'SHUTTLE' | 'FILTER_GRID' | 'BATCH_GRID' | 'VARIANT'

export type RefType = 'MASTER' | 'FORM' | 'STATIC' | 'CODE_MASTER' | 'LOOKUP' | null

export interface StaticOption {
  value: string | number
  label: string
}

/** A configured column on a generated form/table (cfg_gen_columns). */
export interface Column {
  id?: number
  table_code?: string
  column_code: string
  column_label: string
  data_type: string
  order_index?: number
  section_name?: string | null
  is_required?: boolean
  is_readonly?: boolean
  show_in_list?: boolean
  show_in_form?: boolean
  col_span?: number
  code_snippet?: string | null
  default_value?: unknown
  ref_type?: RefType
  ref_target?: string | null
  ref_display_fields?: string | null
  ref_filter?: string | null
  ref_config?: Record<string, unknown> | null
  static_options?: StaticOption[] | null
  lov_mapping?: Record<string, string> | null
  placeholder?: string | null
  help_text?: string | null
  source_table?: string | null
  [key: string]: unknown
}

export type ChildRender = 'inline_grid' | 'tab' | 'modal_subgrid'

/** A HEAD_LINES child collection (line grid, per-line sub-table, or document tab). */
export interface ChildCollection {
  code: string
  table: string
  link_column?: string
  render?: ChildRender
  label?: string
  add_label?: string
  is_document_collection?: boolean
  modal_size?: 'sm' | 'md' | 'lg' | 'xl' | 'full'
  footer?: string[]
  sub_tables?: ChildCollection[]
}

/** A generated form/table definition (cfg_gen_tables). */
export interface FormTable {
  id?: number
  table_code: string
  table_name: string
  display_name: string
  module_code: string
  form_type: FormType
  icon?: string | null
  workflow_code?: string | null
  active_stages?: string | null
  number_prefix?: string | null
  source_type?: 'TABLE' | 'LIBRARY' | null
  source_tables?: string[] | null
  source_table_links?: Record<string, string> | null
  lines_table_code?: string | null
  link_columns?: string[] | null
  batch_config?: Record<string, unknown> | null
  child_collections?: ChildCollection[] | null
  is_transaction?: boolean
  is_backend_only?: boolean
  is_generated?: boolean
  is_active?: boolean
  doc_series_id?: number | null
  t_code_id?: number | null
  order_index?: number
  [key: string]: unknown
}

/** A code-master option row (from /code-master/by-group/{id}). */
export interface CodeMasterOption {
  code_mst_id: number
  code_desc: string
  display_code?: string | null
  code_group_id?: number
}

export interface Module {
  module_code: string
  module_name: string
  icon?: string | null
  description?: string | null
  is_active?: boolean
  order_index?: number
}

export interface WorkflowStage { workflow_code: string; stage_code: string; order_index: number }
export interface WorkflowTransition {
  workflow_code: string; from_status: string; to_status: string
  action_code: string; action_label: string; required_role?: string
}
export interface Workflow { workflow_code: string; workflow_name: string; initial_status?: string; is_active?: boolean }

export interface User { id: number; username?: string; full_name?: string; is_superuser?: boolean; [k: string]: unknown }
export interface Role { role_code: string; role_name?: string; [k: string]: unknown }
