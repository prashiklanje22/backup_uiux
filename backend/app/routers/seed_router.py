"""
Budget Module Seeder
====================
POST  /api/admin/seed/budget  →  Full reset + recreate of all 8 budget forms.
GET   /api/admin/seed/budget  →  Status check (what currently exists).

POST steps
----------
1.  Wipe cfg_gen_columns / cfg_gen_tables for module=BUDGET
2.  Drop physical form_budget_* tables from the DB
3.  Delete all generated backend + frontend files for budget
4.  Recreate 8 forms in cfg_gen_tables with complete cfg_gen_columns
5.  Run the GFP generator for each form (SQL + model + router + React pages + API service)
6.  Write role_permissions (ADMIN/MAKER/CHECKER/APPROVER/AUDITOR/VIEW_ONLY)
7.  Return full summary
"""
from __future__ import annotations

import shutil
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete, text

from app.core.database import get_db
from app.core.dependencies import get_current_user
from app.models.config_models import CfgGenTable, CfgGenColumn, CfgGenMigration
from app.models.auth_models import Role, RolePermission

router = APIRouter(prefix="/admin/seed", tags=["Seeder"])

# ─────────────────────────────────────────────────────────────────────────────
# PATHS
# ─────────────────────────────────────────────────────────────────────────────

_BACKEND_GEN   = Path(__file__).resolve().parent.parent / "generated"
_FRONTEND_GEN  = Path(__file__).resolve().parent.parent.parent.parent / "frontend" / "src" / "generated"

# ─────────────────────────────────────────────────────────────────────────────
# STATIC OPTIONS  (inline — no extra DB lookups required)
# ─────────────────────────────────────────────────────────────────────────────

_OPTS = {
    "release_tranche": [
        {"value": "FIRST",    "label": "First Tranche"},
        {"value": "SECOND",   "label": "Second Tranche"},
        {"value": "THIRD",    "label": "Third Tranche"},
        {"value": "FOURTH",   "label": "Fourth Tranche"},
        {"value": "SPECIAL",  "label": "Special / Supplementary"},
    ],
    "utilization_rule": [
        {"value": "GENERAL",  "label": "General Use"},
        {"value": "SPECIFIC", "label": "Specific Use Only"},
        {"value": "CAPITAL",  "label": "Capital Expenditure Only"},
        {"value": "REVENUE",  "label": "Revenue Expenditure Only"},
    ],
    "program_category": [
        {"value": "REVENUE",        "label": "Revenue"},
        {"value": "CAPITAL",        "label": "Capital"},
        {"value": "DEVELOPMENT",    "label": "Development"},
        {"value": "NON_DEVELOPMENT","label": "Non-Development"},
    ],
    "priority": [
        {"value": "HIGH",   "label": "High"},
        {"value": "MEDIUM", "label": "Medium"},
        {"value": "LOW",    "label": "Low"},
    ],
    "is_recurring": [
        {"value": "RECURRING",     "label": "Recurring"},
        {"value": "NON_RECURRING", "label": "Non-Recurring"},
    ],
    "budget_control_level": [
        {"value": "GRANT",      "label": "Grant Level"},
        {"value": "SUB_GRANT",  "label": "Sub-Grant Level"},
        {"value": "DEPARTMENT", "label": "Department Level"},
        {"value": "OFFICE",     "label": "Office Level"},
    ],
    "transaction_type": [
        {"value": "ALL",         "label": "All Transactions"},
        {"value": "SALARY",      "label": "Salary"},
        {"value": "NON_SALARY",  "label": "Non-Salary"},
        {"value": "CONTINGENCY", "label": "Contingency"},
        {"value": "CAPITAL",     "label": "Capital"},
    ],
    "control_type": [
        {"value": "WARNING",   "label": "Warning Only"},
        {"value": "SOFT_STOP", "label": "Soft Stop (Allow with Override)"},
        {"value": "HARD_STOP", "label": "Hard Stop (Block Transaction)"},
    ],
    "freeze_type": [
        {"value": "FULL",           "label": "Full Freeze"},
        {"value": "PARTIAL",        "label": "Partial Freeze"},
        {"value": "NEW_COMMITMENT", "label": "New Commitment Freeze"},
        {"value": "PAYMENT",        "label": "Payment Freeze"},
    ],
    "urgency_category": [
        {"value": "EMERGENCY", "label": "Emergency"},
        {"value": "URGENT",    "label": "Urgent"},
        {"value": "NORMAL",    "label": "Normal"},
    ],
    "reason_category": [
        {"value": "SAVINGS",          "label": "Savings"},
        {"value": "UNSPENT",          "label": "Unspent Funds"},
        {"value": "UNUTILIZED",       "label": "Unutilized Provision"},
        {"value": "EXCESS_ALLOCATION","label": "Excess Allocation"},
        {"value": "PROGRAMME_DISC",   "label": "Programme Discontinuation"},
    ],
}


def _col(
    code, label, dtype, *,
    req=False, ref_type=None, ref_target=None, ref_filter=None, ref_display=None,
    opts_key=None, show_list=False, show_form=True,
    section="Details", help=None, idx=10, span=2,
):
    return {
        "column_code":        code,
        "column_label":       label,
        "data_type":          dtype,
        "is_required":        req,
        "is_nullable":        not req,
        "ref_type":           ref_type,
        "ref_target":         ref_target,
        "ref_filter":         ref_filter,
        "ref_display_fields": ref_display,
        "static_options":     _OPTS.get(opts_key) if opts_key else None,
        "show_in_list":       show_list,
        "show_in_form":       show_form,
        "section_name":       section,
        "help_text":          help,
        "order_index":        idx,
        "col_span":           span,
        "placeholder":        None,
        "default_value":      None,
        "ref_config":         None,
        "code_snippet":       None,
    }


# ─────────────────────────────────────────────────────────────────────────────
# FORM DEFINITIONS
# ─────────────────────────────────────────────────────────────────────────────

BUDGET_FORMS = [

    # ── 1. Budget Allocation ─────────────────────────────────────────────────
    {
        "table_code":    "budget_allocation",
        "table_name":    "Budget Allocation",
        "display_name":  "Budget Allocation",
        "number_prefix": "BGT-ALC",
        "icon":          "💰",
        "order_index":   1,
        "active_stages": "MAKER,CHECKER,APPROVER",
        "columns": [
            _col("financial_year_id", "Financial Year",          "INTEGER", req=True,  ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name",    show_list=True,  section="Basic Info",         idx=10),
            _col("department_id",     "Department",              "INTEGER", req=True,  ref_type="MASTER", ref_target="departments",     ref_display="dept_code,dept_name",     show_list=True,  section="Basic Info",         idx=20),
            _col("office_id",         "Office",                  "INTEGER", req=True,  ref_type="MASTER", ref_target="offices",         ref_display="office_code,office_name", show_list=True,  section="Basic Info",         idx=30),
            _col("budget_head_id",    "Budget Head",             "INTEGER", req=True,  ref_type="MASTER", ref_target="budget_heads",   ref_display="head_code,head_name",     show_list=True,  section="Basic Info",         idx=40, help="Select the budget head / account head"),
            _col("source_authority",  "Source Authority",        "VARCHAR", req=True,                                                                                         show_list=False, section="Allocation Details", idx=50, span=2, help="Sanctioning/allotting authority name or reference"),
            _col("allocation_date",   "Allocation Date",         "DATE",                                                                                                      show_list=True,  section="Allocation Details", idx=60),
            _col("amount",            "Allocation Amount (Rs.)", "NUMERIC", req=True,                                                                                         show_list=True,  section="Allocation Details", idx=70),
            _col("release_tranche",   "Release Tranche",         "VARCHAR",             ref_type="STATIC", opts_key="release_tranche",                                        show_list=False, section="Allocation Details", idx=80),
            _col("effective_date",    "Effective Date",          "DATE",                                                                                                      show_list=True,  section="Allocation Details", idx=90),
            _col("utilization_rule",  "Utilization Rule",        "VARCHAR",             ref_type="STATIC", opts_key="utilization_rule",                                       show_list=False, section="Conditions",         idx=100),
            _col("conditions",        "Conditions / Restrictions","TEXT",                                                                                                     show_list=False, section="Conditions",         idx=110, span=4),
            _col("freeze_flag",       "Freeze on Approval",      "BOOLEAN",                                                                                                   show_list=False, section="Conditions",         idx=120, help="Lock from modification after approval"),
            _col("document_reference","Document Reference No.",  "VARCHAR",                                                                                                   show_list=False, section="Conditions",         idx=130),
            _col("narration",         "Narration / Purpose",     "TEXT",    req=True,                                                                                         show_list=False, section="Remarks",            idx=140, span=4),
            _col("remarks",           "Remarks",                 "TEXT",                                                                                                      show_list=False, section="Remarks",            idx=150, span=4),
        ],
    },

    # ── 2. Budget Estimate ───────────────────────────────────────────────────
    {
        "table_code":    "budget_estimate",
        "table_name":    "Budget Estimate",
        "display_name":  "Budget Estimate",
        "number_prefix": "BGT-EST",
        "icon":          "📊",
        "order_index":   2,
        "active_stages": "MAKER,CHECKER,APPROVER",
        "columns": [
            _col("financial_year_id",       "Financial Year",                 "INTEGER", req=True,  ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name",    show_list=True,  section="Basic Info",      idx=10),
            _col("department_id",           "Department",                     "INTEGER", req=True,  ref_type="MASTER", ref_target="departments",     ref_display="dept_code,dept_name",     show_list=True,  section="Basic Info",      idx=20),
            _col("office_id",               "Office",                         "INTEGER", req=True,  ref_type="MASTER", ref_target="offices",         ref_display="office_code,office_name", show_list=True,  section="Basic Info",      idx=30),
            _col("budget_head_id",          "Budget Head",                    "INTEGER", req=True,  ref_type="MASTER", ref_target="budget_heads",   ref_display="head_code,head_name",     show_list=True,  section="Basic Info",      idx=40),
            _col("transaction_date",        "Estimate Date",                  "DATE",                                                                                                       show_list=True,  section="Basic Info",      idx=50),
            _col("proposed_amount",         "Proposed Amount (Rs.)",          "NUMERIC", req=True,                                                                                          show_list=True,  section="Estimate Details", idx=60),
            _col("program_category",        "Program / Category",             "VARCHAR", req=True,  ref_type="STATIC", opts_key="program_category",                                        show_list=True,  section="Estimate Details", idx=70),
            _col("priority",                "Priority",                       "VARCHAR",             ref_type="STATIC", opts_key="priority",                                               show_list=False, section="Estimate Details", idx=80),
            _col("is_recurring",            "Nature of Expenditure",          "VARCHAR",             ref_type="STATIC", opts_key="is_recurring",                                           show_list=False, section="Estimate Details", idx=90),
            _col("current_year_sanctioned", "Current Year Sanctioned (Rs.)",  "NUMERIC",                                                                                                   show_list=False, section="Basis",           idx=100, help="Sanctioned amount for current year"),
            _col("prior_year_actual",       "Prior Year Actual (Rs.)",        "NUMERIC",                                                                                                   show_list=False, section="Basis",           idx=110, help="Auto-filled if available"),
            _col("demand_number",           "Demand Number",                  "VARCHAR",                                                                                                   show_list=False, section="Basis",           idx=120, help="Grant/Demand number if applicable"),
            _col("basis_of_estimate",       "Basis of Estimate",              "TEXT",    req=True,                                                                                          show_list=False, section="Basis",           idx=130, span=4),
            _col("narration",               "Narration / Purpose",            "TEXT",    req=True,                                                                                          show_list=False, section="Remarks",         idx=140, span=4),
            _col("justification",           "Justification",                  "TEXT",                                                                                                      show_list=False, section="Remarks",         idx=150, span=4),
            _col("document_reference",      "Document Reference No.",         "VARCHAR",                                                                                                   show_list=False, section="Remarks",         idx=160),
        ],
    },

    # ── 3. Budget Distribution ───────────────────────────────────────────────
    {
        "table_code":    "budget_distribution",
        "table_name":    "Budget Distribution",
        "display_name":  "Budget Distribution",
        "number_prefix": "BGT-DST",
        "icon":          "🔀",
        "order_index":   3,
        "active_stages": "MAKER,APPROVER",
        "columns": [
            _col("financial_year_id",       "Financial Year",              "INTEGER", req=True,  ref_type="MASTER", ref_target="financial_years",  ref_display="year_code,year_name",    show_list=True,  section="Basic Info",        idx=10),
            _col("department_id",           "Department",                  "INTEGER", req=True,  ref_type="MASTER", ref_target="departments",      ref_display="dept_code,dept_name",     show_list=True,  section="Basic Info",        idx=20),
            _col("office_id",               "Office",                      "INTEGER", req=True,  ref_type="MASTER", ref_target="offices",          ref_display="office_code,office_name", show_list=True,  section="Basic Info",        idx=30),
            _col("transaction_date",        "Distribution Date",           "DATE",                                                                                                         show_list=True,  section="Basic Info",        idx=40),
            _col("parent_allocation_id",    "Parent Allocation",           "INTEGER", req=True,  ref_type="FORM",   ref_target="budget_allocation", ref_filter="APPROVED",               show_list=True,  section="Distribution",      idx=50, span=2, help="Link to the parent approved allocation"),
            _col("budget_head_id",          "Budget Head",                 "INTEGER", req=True,  ref_type="MASTER", ref_target="budget_heads",    ref_display="head_code,head_name",     show_list=True,  section="Distribution",      idx=60),
            _col("distribution_amount",     "Distribution Amount (Rs.)",   "NUMERIC", req=True,                                                                                            show_list=True,  section="Distribution",      idx=70),
            _col("distribution_percentage", "Distribution Percentage (%)", "NUMERIC",                                                                                                      show_list=False, section="Distribution",      idx=80, help="Percentage of parent allocation being distributed"),
            _col("budget_control_level",    "Budget Control Level",        "VARCHAR",             ref_type="STATIC", opts_key="budget_control_level",                                    show_list=False, section="Details",           idx=90),
            _col("valid_from",              "Valid From",                  "DATE",                                                                                                         show_list=False, section="Details",           idx=100),
            _col("valid_to",                "Valid To",                    "DATE",                                                                                                         show_list=False, section="Details",           idx=110),
            _col("purpose",                 "Purpose / Description",       "TEXT",                                                                                                         show_list=False, section="Details",           idx=120, span=4),
            _col("narration",               "Narration / Purpose",         "TEXT",    req=True,                                                                                            show_list=False, section="Remarks",           idx=130, span=4),
            _col("remarks",                 "Remarks",                     "TEXT",                                                                                                         show_list=False, section="Remarks",           idx=140, span=4),
            _col("document_reference",      "Document Reference No.",      "VARCHAR",                                                                                                      show_list=False, section="Remarks",           idx=150),
        ],
    },

    # ── 4. Budget Control Rule ───────────────────────────────────────────────
    {
        "table_code":    "budget_control_rule",
        "table_name":    "Budget Control Rule",
        "display_name":  "Budget Control Rule",
        "number_prefix": "BGT-CTL",
        "icon":          "🛡️",
        "order_index":   4,
        "active_stages": "MAKER,APPROVER",
        "columns": [
            _col("financial_year_id",   "Financial Year",          "INTEGER", req=True,  ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name",    show_list=True,  section="Rule Identity",  idx=10),
            _col("rule_code",           "Rule Code",               "VARCHAR", req=True,                                                                                         show_list=True,  section="Rule Identity",  idx=20, help="Unique code e.g. BCR-001"),
            _col("rule_name",           "Rule Name",               "VARCHAR", req=True,                                                                                         show_list=True,  section="Rule Identity",  idx=30, span=4),
            _col("department_id",       "Department",              "INTEGER", req=True,  ref_type="MASTER", ref_target="departments",     ref_display="dept_code,dept_name",     show_list=True,  section="Scope",          idx=40),
            _col("office_id",           "Office",                  "INTEGER",             ref_type="MASTER", ref_target="offices",         ref_display="office_code,office_name", show_list=False, section="Scope",          idx=50),
            _col("budget_head_id",      "Budget Head",             "INTEGER",             ref_type="MASTER", ref_target="budget_heads",   ref_display="head_code,head_name",     show_list=False, section="Scope",          idx=60),
            _col("transaction_type",    "Transaction Type",        "VARCHAR",             ref_type="STATIC", opts_key="transaction_type",                                       show_list=False, section="Scope",          idx=70),
            _col("control_type",        "Control Type",            "VARCHAR",             ref_type="STATIC", opts_key="control_type",                                           show_list=True,  section="Thresholds",     idx=80),
            _col("warning_threshold",   "Warning Threshold (%)",   "NUMERIC",                                                                                                   show_list=False, section="Thresholds",     idx=90, help="Show warning when utilization exceeds this %"),
            _col("hard_stop_threshold", "Hard Stop Threshold (%)","NUMERIC",                                                                                                    show_list=False, section="Thresholds",     idx=100, help="Block transaction when utilization exceeds this %"),
            _col("is_active",           "Active",                  "BOOLEAN",                                                                                                   show_list=True,  section="Thresholds",     idx=110),
            _col("effective_date",      "Effective Date",          "DATE",                                                                                                      show_list=True,  section="Dates",          idx=120),
            _col("document_reference",  "Document Reference No.",  "VARCHAR",                                                                                                   show_list=False, section="Dates",          idx=130),
            _col("narration",           "Narration / Purpose",     "TEXT",    req=True,                                                                                         show_list=False, section="Remarks",        idx=140, span=4),
        ],
    },

    # ── 5. Budget Freeze ─────────────────────────────────────────────────────
    {
        "table_code":    "budget_freeze",
        "table_name":    "Budget Freeze",
        "display_name":  "Budget Freeze",
        "number_prefix": "BGT-FRZ",
        "icon":          "🔒",
        "order_index":   5,
        "active_stages": "MAKER,APPROVER",
        "columns": [
            _col("financial_year_id",   "Financial Year",               "INTEGER", req=True,  ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name",    show_list=True,  section="Basic Info",    idx=10),
            _col("department_id",       "Department",                   "INTEGER", req=True,  ref_type="MASTER", ref_target="departments",     ref_display="dept_code,dept_name",     show_list=True,  section="Basic Info",    idx=20),
            _col("office_id",           "Office",                       "INTEGER",             ref_type="MASTER", ref_target="offices",         ref_display="office_code,office_name", show_list=False, section="Basic Info",    idx=30),
            _col("budget_head_id",      "Budget Head",                  "INTEGER",             ref_type="MASTER", ref_target="budget_heads",   ref_display="head_code,head_name",     show_list=False, section="Basic Info",    idx=40),
            _col("period",              "Period",                       "VARCHAR", req=True,                                                                                          show_list=True,  section="Freeze Details",idx=50, help="e.g. April 2025, Q1 2025-26, Full Year"),
            _col("freeze_type",         "Freeze Type",                  "VARCHAR",             ref_type="STATIC", opts_key="freeze_type",                                            show_list=True,  section="Freeze Details",idx=60),
            _col("effective_timestamp", "Effective From (Timestamp)",   "TIMESTAMP",                                                                                                 show_list=True,  section="Freeze Details",idx=70),
            _col("transaction_date",    "Freeze Date",                  "DATE",                                                                                                      show_list=False, section="Freeze Details",idx=80),
            _col("reason",              "Freeze Reason",                "TEXT",                                                                                                      show_list=False, section="Conditions",    idx=90, span=4),
            _col("allowed_exceptions",  "Allowed Exceptions",           "TEXT",                                                                                                      show_list=False, section="Conditions",    idx=100, span=2, help="Transactions permitted during freeze"),
            _col("unfreeze_rule",       "Unfreeze Rule / Condition",    "TEXT",                                                                                                      show_list=False, section="Conditions",    idx=110, span=2, help="Condition under which freeze is lifted"),
            _col("narration",           "Narration / Purpose",          "TEXT",    req=True,                                                                                         show_list=False, section="Remarks",       idx=120, span=4),
            _col("document_reference",  "Document Reference No.",       "VARCHAR",                                                                                                   show_list=False, section="Remarks",       idx=130),
        ],
    },

    # ── 6. Budget Re-appropriation ───────────────────────────────────────────
    {
        "table_code":    "budget_reappropriation",
        "table_name":    "Budget Re-appropriation",
        "display_name":  "Budget Re-appropriation",
        "number_prefix": "BGT-REA",
        "icon":          "🔄",
        "order_index":   6,
        "active_stages": "MAKER,CHECKER,APPROVER",
        "columns": [
            _col("financial_year_id", "Financial Year",               "INTEGER", req=True,  ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name",    show_list=True,  section="Basic Info",      idx=10),
            _col("department_id",     "Department",                   "INTEGER", req=True,  ref_type="MASTER", ref_target="departments",     ref_display="dept_code,dept_name",     show_list=True,  section="Basic Info",      idx=20),
            _col("transaction_date",  "Transfer Date",                "DATE",    req=True,                                                                                           show_list=True,  section="Basic Info",      idx=30),
            _col("from_office_id",    "From Office",                  "INTEGER", req=True,  ref_type="MASTER", ref_target="offices",         ref_display="office_code,office_name", show_list=False, section="Transfer From",   idx=40),
            _col("from_head_id",      "From Budget Head",             "INTEGER", req=True,  ref_type="MASTER", ref_target="budget_heads",   ref_display="head_code,head_name",     show_list=True,  section="Transfer From",   idx=50),
            _col("to_office_id",      "To Office",                    "INTEGER", req=True,  ref_type="MASTER", ref_target="offices",         ref_display="office_code,office_name", show_list=False, section="Transfer To",     idx=60),
            _col("to_head_id",        "To Budget Head",               "INTEGER", req=True,  ref_type="MASTER", ref_target="budget_heads",   ref_display="head_code,head_name",     show_list=True,  section="Transfer To",     idx=70),
            _col("transfer_amount",   "Transfer Amount (Rs.)",        "NUMERIC", req=True,                                                                                           show_list=True,  section="Transfer Details",idx=80),
            _col("amount",            "Available Balance After (Rs.)","NUMERIC",                                                                                                     show_list=False, section="Transfer Details",idx=90, help="Auto-calculated remaining balance (informational)"),
            _col("rule_reference",    "Rule / Delegation Reference",  "VARCHAR",                                                                                                     show_list=False, section="Transfer Details",idx=100, help="Applicable delegation or financial rule reference"),
            _col("impact_note",       "Impact Note",                  "TEXT",                                                                                                        show_list=False, section="Remarks",         idx=110, span=2, help="Impact on other programmes if funds are re-appropriated"),
            _col("narration",         "Narration / Purpose",          "TEXT",    req=True,                                                                                           show_list=False, section="Remarks",         idx=120, span=4),
            _col("justification",     "Justification",                "TEXT",                                                                                                        show_list=False, section="Remarks",         idx=130, span=4),
            _col("document_reference","Document Reference No.",       "VARCHAR",                                                                                                     show_list=False, section="Remarks",         idx=140),
        ],
    },

    # ── 7. Budget Supplementary ──────────────────────────────────────────────
    {
        "table_code":    "budget_supplementary",
        "table_name":    "Budget Supplementary",
        "display_name":  "Budget Supplementary",
        "number_prefix": "BGT-SUP",
        "icon":          "➕",
        "order_index":   7,
        "active_stages": "MAKER,CHECKER,APPROVER",
        "columns": [
            _col("financial_year_id",      "Financial Year",                 "INTEGER", req=True,  ref_type="MASTER", ref_target="financial_years", ref_display="year_code,year_name",    show_list=True,  section="Basic Info",          idx=10),
            _col("department_id",          "Department",                     "INTEGER", req=True,  ref_type="MASTER", ref_target="departments",     ref_display="dept_code,dept_name",     show_list=True,  section="Basic Info",          idx=20),
            _col("office_id",              "Office",                         "INTEGER", req=True,  ref_type="MASTER", ref_target="offices",         ref_display="office_code,office_name", show_list=True,  section="Basic Info",          idx=30),
            _col("budget_head_id",         "Budget Head",                    "INTEGER", req=True,  ref_type="MASTER", ref_target="budget_heads",   ref_display="head_code,head_name",     show_list=True,  section="Basic Info",          idx=40),
            _col("transaction_date",       "Application Date",               "DATE",                                                                                                       show_list=True,  section="Basic Info",          idx=50),
            _col("existing_provision",     "Existing Provision (Rs.)",       "NUMERIC", req=True,                                                                                          show_list=True,  section="Supplementary Details",idx=60, help="Current year approved budget provision"),
            _col("additional_amount",      "Additional Requirement (Rs.)",   "NUMERIC", req=True,                                                                                          show_list=True,  section="Supplementary Details",idx=70, help="Additional amount being requested"),
            _col("urgency_category",       "Urgency Category",               "VARCHAR",             ref_type="STATIC", opts_key="urgency_category",                                       show_list=False, section="Supplementary Details",idx=80),
            _col("program_category",       "Program / Category",             "VARCHAR",             ref_type="STATIC", opts_key="program_category",                                       show_list=False, section="Supplementary Details",idx=90),
            _col("basis_of_estimate",      "Basis of Estimate",              "TEXT",                                                                                                       show_list=False, section="Basis",               idx=100, span=4),
            _col("expected_utilization",   "Expected Utilization Plan",      "TEXT",                                                                                                       show_list=False, section="Basis",               idx=110, span=2, help="How the additional amount will be utilized"),
            _col("narration",              "Narration / Purpose",            "TEXT",    req=True,                                                                                          show_list=False, section="Remarks",             idx=120, span=4),
            _col("justification",          "Justification",                  "TEXT",                                                                                                       show_list=False, section="Remarks",             idx=130, span=4),
            _col("document_reference",     "Document Reference No.",         "VARCHAR",                                                                                                    show_list=False, section="Remarks",             idx=140),
        ],
    },

    # ── 8. Budget Surrender ──────────────────────────────────────────────────
    {
        "table_code":    "budget_surrender",
        "table_name":    "Budget Surrender",
        "display_name":  "Budget Surrender",
        "number_prefix": "BGT-SRD",
        "icon":          "↩️",
        "order_index":   8,
        "active_stages": "MAKER,APPROVER",
        "columns": [
            _col("financial_year_id",   "Financial Year",             "INTEGER", req=True,  ref_type="MASTER", ref_target="financial_years",  ref_display="year_code,year_name",    show_list=True,  section="Basic Info",      idx=10),
            _col("department_id",       "Department",                 "INTEGER", req=True,  ref_type="MASTER", ref_target="departments",      ref_display="dept_code,dept_name",     show_list=True,  section="Basic Info",      idx=20),
            _col("office_id",           "Office",                     "INTEGER", req=True,  ref_type="MASTER", ref_target="offices",          ref_display="office_code,office_name", show_list=True,  section="Basic Info",      idx=30),
            _col("budget_head_id",      "Budget Head",                "INTEGER", req=True,  ref_type="MASTER", ref_target="budget_heads",    ref_display="head_code,head_name",     show_list=True,  section="Basic Info",      idx=40),
            _col("transaction_date",    "Surrender Date",             "DATE",                                                                                                         show_list=True,  section="Surrender Details",idx=50),
            _col("surrender_amount",    "Surrender Amount (Rs.)",     "NUMERIC", req=True,                                                                                           show_list=True,  section="Surrender Details",idx=60),
            _col("reason_category",     "Reason Category",            "VARCHAR", req=True,  ref_type="STATIC", opts_key="reason_category",                                          show_list=True,  section="Surrender Details",idx=70),
            _col("linked_allocation_id","Linked Allocation",          "INTEGER",             ref_type="FORM",   ref_target="budget_allocation", ref_filter="APPROVED",              show_list=False, section="Surrender Details",idx=80, help="Link to the original approved allocation being surrendered"),
            _col("amount",              "Balance After Surrender",    "NUMERIC",                                                                                                     show_list=False, section="Surrender Details",idx=90, help="Informational: remaining balance after this surrender"),
            _col("supporting_note",     "Supporting Note",            "TEXT",                                                                                                        show_list=False, section="Supporting",       idx=100, span=4),
            _col("narration",           "Narration / Purpose",        "TEXT",    req=True,                                                                                          show_list=False, section="Remarks",          idx=110, span=4),
            _col("document_reference",  "Document Reference No.",     "VARCHAR",                                                                                                     show_list=False, section="Remarks",          idx=120),
        ],
    },
]

# ─────────────────────────────────────────────────────────────────────────────
# ROLE PERMISSION MATRIX
# ─────────────────────────────────────────────────────────────────────────────
# (role_code, can_view, can_create, can_edit, can_delete, can_approve, can_export)
ROLE_PERMS = [
    ("ADMIN",     True,  True,  True,  True,  True,  True),
    ("MAKER",     True,  True,  True,  False, False, False),
    ("CHECKER",   True,  False, False, False, False, True),
    ("APPROVER",  True,  False, False, False, True,  True),
    ("AUDITOR",   True,  False, False, False, False, True),
    ("VIEW_ONLY", True,  False, False, False, False, False),
]

# ─────────────────────────────────────────────────────────────────────────────
# HELPER: delete generated files for a list of table codes
# ─────────────────────────────────────────────────────────────────────────────

def _delete_generated_files(table_codes: list[str]) -> list[str]:
    removed = []
    for tc in table_codes:
        pascal = "".join(w.capitalize() for w in tc.split("_"))
        targets = [
            _BACKEND_GEN  / "models"  / f"{tc}_model.py",
            _BACKEND_GEN  / "routers" / f"{tc}_router.py",
            _FRONTEND_GEN / "services" / f"{pascal}Api.js",
            _FRONTEND_GEN / "pages" / pascal / "ListPage.jsx",
            _FRONTEND_GEN / "pages" / pascal / "ListPageBase.jsx",
            _FRONTEND_GEN / "pages" / pascal / "FormPage.jsx",
            _FRONTEND_GEN / "pages" / pascal / "FormPageBase.jsx",
        ]
        for p in targets:
            if p.exists():
                p.unlink()
                removed.append(str(p))
        # Remove empty page directory
        page_dir = _FRONTEND_GEN / "pages" / pascal
        if page_dir.exists() and not any(page_dir.iterdir()):
            page_dir.rmdir()
    return removed


# ─────────────────────────────────────────────────────────────────────────────
# STATUS  (GET)
# ─────────────────────────────────────────────────────────────────────────────

@router.get("/budget")
async def budget_seed_status(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Return status of each budget form — exists / generated / file-present."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    status = []
    for fd in BUDGET_FORMS:
        tc = fd["table_code"]
        result = await db.execute(
            select(CfgGenTable).where(CfgGenTable.table_code == tc)
        )
        row = result.scalar_one_or_none()
        pascal = "".join(w.capitalize() for w in tc.split("_"))
        status.append({
            "table_code":   tc,
            "display_name": fd["display_name"],
            "in_config":    row is not None,
            "is_generated": row.is_generated if row else False,
            "model_file":   (_BACKEND_GEN / "models" / f"{tc}_model.py").exists(),
            "router_file":  (_BACKEND_GEN / "routers" / f"{tc}_router.py").exists(),
            "pages_exist":  (_FRONTEND_GEN / "pages" / pascal).exists(),
        })
    return {"forms": status, "total": len(BUDGET_FORMS)}


# ─────────────────────────────────────────────────────────────────────────────
# SEED  (POST)
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/budget")
async def seed_budget(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Full reset + recreate of the entire Budget module.
    WARNING: drops all form_budget_* tables and regenerates everything.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    from app.generator.engine import generate_table as gen_engine

    budget_codes = [fd["table_code"] for fd in BUDGET_FORMS]
    log: list[str] = []

    # ── STEP 1 — Wipe config rows ─────────────────────────────────────────────
    await db.execute(
        delete(CfgGenColumn).where(CfgGenColumn.table_code.in_(budget_codes))
    )
    await db.execute(
        delete(CfgGenMigration).where(CfgGenMigration.table_code.in_(budget_codes))
    )
    await db.execute(
        delete(CfgGenTable).where(CfgGenTable.table_code.in_(budget_codes))
    )
    await db.commit()
    log.append(f"Deleted config rows for {len(budget_codes)} budget forms")

    # ── STEP 2 — Drop physical DB tables ─────────────────────────────────────
    dropped_tables = []
    for tc in budget_codes:
        physical = f"form_{tc}"
        try:
            await db.execute(text(f"DROP TABLE IF EXISTS {physical} CASCADE"))
            dropped_tables.append(physical)
        except Exception as exc:
            log.append(f"WARN: could not drop {physical}: {exc}")
    await db.commit()
    log.append(f"Dropped physical tables: {', '.join(dropped_tables)}")

    # ── STEP 3 — Delete generated files ──────────────────────────────────────
    removed_files = _delete_generated_files(budget_codes)
    log.append(f"Deleted {len(removed_files)} generated files")

    # ── STEP 4 — Recreate cfg_gen_tables + cfg_gen_columns ───────────────────
    for fd in BUDGET_FORMS:
        tc = fd["table_code"]

        tbl = CfgGenTable(
            table_code    = tc,
            table_name    = fd["table_name"],
            display_name  = fd["display_name"],
            module_code   = "BUDGET",
            icon          = fd.get("icon", "💰"),
            number_prefix = fd["number_prefix"],
            workflow_code = "GLOBAL",
            active_stages = fd["active_stages"],
            order_index   = fd["order_index"],
            is_generated  = False,
            is_active     = True,
        )
        db.add(tbl)
        await db.flush()

        for col_data in fd["columns"]:
            db.add(CfgGenColumn(table_code=tc, **col_data))

    await db.commit()
    log.append(f"Inserted {len(BUDGET_FORMS)} form definitions with all columns")

    # ── STEP 5 — Generate code for each form ─────────────────────────────────
    gen_results = []
    for fd in BUDGET_FORMS:
        tc = fd["table_code"]
        try:
            result = await gen_engine(tc, db)
            if result.get("success"):
                gen_results.append({"form": tc, "ok": True,  "files": result.get("files", [])})
                log.append(f"Generated: {tc}")
            else:
                gen_results.append({"form": tc, "ok": False, "error": result.get("error")})
                log.append(f"WARN: generation failed for {tc}: {result.get('error')}")
        except Exception as exc:
            gen_results.append({"form": tc, "ok": False, "error": str(exc)})
            log.append(f"ERROR generating {tc}: {exc}")

    # ── STEP 6 — Set up role permissions ─────────────────────────────────────
    # Load role id map
    role_result = await db.execute(select(Role))
    role_map = {r.role_code: r for r in role_result.scalars().all()}

    # Delete existing budget permissions for all roles
    for rcode, role_obj in role_map.items():
        for tc in budget_codes:
            await db.execute(
                delete(RolePermission).where(
                    RolePermission.role_id  == role_obj.id,
                    RolePermission.form_code == tc,
                )
            )

    # Insert fresh permissions
    perm_rows = 0
    for rcode, can_view, can_create, can_edit, can_delete, can_approve, can_export in ROLE_PERMS:
        role_obj = role_map.get(rcode)
        if not role_obj:
            continue
        for tc in budget_codes:
            db.add(RolePermission(
                role_id    = role_obj.id,
                form_code  = tc,
                module_code= "BUDGET",
                can_view   = can_view,
                can_create = can_create,
                can_edit   = can_edit,
                can_delete = can_delete,
                can_approve= can_approve,
                can_export = can_export,
            ))
            perm_rows += 1

    await db.commit()
    log.append(f"Written {perm_rows} role-permission rows ({len(ROLE_PERMS)} roles × {len(budget_codes)} forms)")

    # ── Summary ───────────────────────────────────────────────────────────────
    ok_count   = sum(1 for r in gen_results if r["ok"])
    fail_count = sum(1 for r in gen_results if not r["ok"])

    return {
        "status":       "done" if fail_count == 0 else "partial",
        "forms_seeded": len(BUDGET_FORMS),
        "generated_ok": ok_count,
        "generated_fail": fail_count,
        "permissions_written": perm_rows,
        "generation": gen_results,
        "log": log,
    }


# ─────────────────────────────────────────────────────────────────────────────
# FULL PLATFORM RESET  (POST /api/admin/seed/reset)
# Wipes ALL generated forms, ALL modules, ALL role-permissions, ALL generated
# files.  Leaves users / roles / workflows / stage catalog untouched.
# ─────────────────────────────────────────────────────────────────────────────

_STANDARD_MODULES = [
    ("BUDGET",      "Budget Management",     "💰", 1),
    ("SANCTION",    "Sanction Management",   "📋", 2),
    ("BILL",        "Bill & Voucher",        "🧾", 3),
    ("PAYMENT",     "Payment & Treasury",    "💳", 4),
    ("RECEIPT",     "Receipt & Revenue",     "🏦", 5),
    ("HRMS",        "HRMS & Payroll",        "👥", 6),
    ("BENEFICIARY", "Beneficiary Transfer",  "🤝", 7),
    ("WORKS",       "Works & Projects",      "🏗️", 8),
    ("PROCUREMENT", "Procurement",           "📦", 9),
    ("INTEGRATION", "System Integration",   "🔗", 10),
    ("REPORTING",   "Reporting & Analytics","📊", 11),
    ("ADMIN",       "Core Administration",  "⚙️", 12),
]


@router.post("/reset")
async def full_reset(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Nuclear reset — clears ALL generated forms, custom pages, non-core roles/users,
    then re-seeds the standard 12-module catalog.

    What is CLEARED:
      • cfg_gen_columns, cfg_gen_tables, cfg_gen_migrations, role_permissions
      • cfg_modules, cfg_custom_pages
      • form_* physical tables (CASCADE)
      • All generated .py / .jsx / .js files + routes.jsx
      • Custom page .jsx files (keeps _routes.js skeleton)
      • Non-core roles (user-created; keeps ADMIN/MAKER/CHECKER/APPROVER/AUDITOR/VIEW_ONLY/SUPERADMIN)
      • Non-superuser users (keeps all is_superuser=True accounts)

    What is KEPT:
      • All superuser accounts (is_superuser=True)
      • Core roles: ADMIN, MAKER, CHECKER, APPROVER, AUDITOR, VIEW_ONLY, SUPERADMIN
      • cfg_workflows + cfg_workflow_transitions
      • cfg_stage_catalog + cfg_workflow_stages
      • cfg_field_library
      • Entity data (tenants, entities, branches)
      • Master data (financial_years, departments, offices, budget_heads)
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    from app.models.config_models import CfgModule, CfgCustomPage
    from app.models.auth_models import AppUser
    log: list[str] = []

    # ── 1. Collect all generated table codes ──────────────────────────────────
    all_tables_r = await db.execute(select(CfgGenTable))
    all_tables   = all_tables_r.scalars().all()
    all_codes    = [t.table_code for t in all_tables]
    log.append(f"Found {len(all_codes)} generated forms: {', '.join(all_codes) or '(none)'}")

    # ── 2. Wipe config tables ─────────────────────────────────────────────────
    await db.execute(delete(CfgGenColumn))
    await db.execute(delete(CfgGenMigration))
    await db.execute(delete(CfgGenTable))
    await db.execute(delete(RolePermission))
    await db.execute(delete(CfgModule))
    await db.commit()
    log.append("Cleared: cfg_gen_columns, cfg_gen_tables, cfg_gen_migrations, role_permissions, cfg_modules")

    # ── 3. Drop every physical form_* table ───────────────────────────────────
    dropped = []
    for tc in all_codes:
        physical = f"form_{tc}"
        try:
            await db.execute(text(f"DROP TABLE IF EXISTS {physical} CASCADE"))
            dropped.append(physical)
        except Exception as exc:
            log.append(f"WARN: could not drop {physical}: {exc}")

    # Also sweep for any stray form_* tables not in config
    try:
        stray_r = await db.execute(text(
            "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'form_%'"
        ))
        for (tn,) in stray_r.all():
            if tn not in dropped:
                await db.execute(text(f"DROP TABLE IF EXISTS {tn} CASCADE"))
                dropped.append(tn)
    except Exception as exc:
        log.append(f"WARN: stray table sweep failed: {exc}")

    await db.commit()
    log.append(f"Dropped {len(dropped)} physical tables: {', '.join(dropped) or '(none)'}")

    # ── 4. Delete all generated backend + frontend files ─────────────────────
    removed_files = _delete_generated_files(all_codes)

    # Also nuke any leftover files the above missed (full folder sweep)
    extra_deleted = 0
    for folder in [
        _BACKEND_GEN  / "models",
        _BACKEND_GEN  / "routers",
        _FRONTEND_GEN / "services",
    ]:
        if folder.exists():
            for f in folder.glob("*.py"):
                if f.name != "__init__.py":
                    f.unlink(); extra_deleted += 1
            for f in folder.glob("*.js"):
                f.unlink(); extra_deleted += 1

    # Delete every subdirectory inside frontend/pages (generated page folders)
    pages_dir = _FRONTEND_GEN / "pages"
    if pages_dir.exists():
        for sub in list(pages_dir.iterdir()):
            if sub.is_dir():
                shutil.rmtree(sub)
                extra_deleted += 1

    # Reset routes.jsx to an empty shell
    routes_file = _FRONTEND_GEN / "routes.jsx"
    routes_file.write_text(
        "// Auto-generated -- do not edit manually.\n"
        "// Run POST /api/admin/seed/budget (or any module seeder) to regenerate.\n\n"
        "export const GENERATED_ROUTES = [];\n",
        encoding="utf-8",
    )

    log.append(f"Deleted {len(removed_files) + extra_deleted} generated files; routes.jsx reset")

    # ── 5. Wipe custom pages (DB + files) ────────────────────────────────────
    r = await db.execute(delete(CfgCustomPage))
    custom_pages_deleted = r.rowcount
    await db.commit()

    custom_pages_dir = Path(__file__).resolve().parent.parent.parent.parent / "frontend" / "src" / "custom-pages"
    cp_files_deleted = 0
    if custom_pages_dir.exists():
        for f in custom_pages_dir.glob("*.jsx"):
            f.unlink(); cp_files_deleted += 1
        for f in custom_pages_dir.glob("*.tsx"):
            f.unlink(); cp_files_deleted += 1
    # Reset _routes.js to empty
    routes_js = custom_pages_dir / "_routes.js"
    routes_js.write_text(
        "// Auto-managed — do not edit manually.\n"
        "// Custom pages are managed via Admin → Custom Pages.\n\n"
        "export default [];\n",
        encoding="utf-8",
    )
    log.append(f"Wiped {custom_pages_deleted} custom page records + {cp_files_deleted} page files; _routes.js reset")

    # ── 6. Wipe non-core roles ────────────────────────────────────────────────
    CORE_ROLES = {"ADMIN", "MAKER", "CHECKER", "APPROVER", "AUDITOR", "VIEW_ONLY", "SUPERADMIN"}
    r = await db.execute(delete(Role).where(~Role.role_code.in_(list(CORE_ROLES))))
    roles_deleted = r.rowcount
    await db.commit()
    log.append(f"Deleted {roles_deleted} non-core roles (kept: {', '.join(sorted(CORE_ROLES))})")

    # ── 7. Wipe non-superuser users ───────────────────────────────────────────
    r = await db.execute(delete(AppUser).where(AppUser.is_superuser.is_(False)))
    users_deleted = r.rowcount
    await db.commit()
    log.append(f"Deleted {users_deleted} non-core users (kept all is_superuser=True accounts)")

    # ── 8. Re-seed standard 12 modules ───────────────────────────────────────
    for code, name, icon, order in _STANDARD_MODULES:
        db.add(CfgModule(
            module_code=code, module_name=name, icon=icon,
            order_index=order, is_active=True,
        ))
    await db.commit()
    log.append(f"Re-seeded {len(_STANDARD_MODULES)} standard modules")

    return {
        "status":               "reset_complete",
        "forms_cleared":        len(all_codes),
        "tables_dropped":       len(dropped),
        "files_deleted":        len(removed_files) + extra_deleted,
        "custom_pages_deleted": custom_pages_deleted,
        "cp_files_deleted":     cp_files_deleted,
        "roles_deleted":        roles_deleted,
        "users_deleted":        users_deleted,
        "modules_reseeded":     len(_STANDARD_MODULES),
        "log":                  log,
        "next_steps": [
            "POST /api/admin/seed/budget  → recreate all 8 budget forms",
            "Use Admin → Table Designer to create other module forms",
        ],
    }


# ─────────────────────────────────────────────────────────────────────────────
# FORM DATA + WORKFLOW HISTORY CLEAR
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/clear-form-data")
async def clear_form_data(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Delete ALL records from every form_* table + wipe gen_workflow_history.
    Config (cfg_gen_tables, columns, permissions) is untouched.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    # 1. Wipe workflow history for all generated forms
    wh = await db.execute(text("DELETE FROM gen_workflow_history"))
    history_deleted = wh.rowcount

    # 2. Find every physical form_* table and truncate it
    tables_r = await db.execute(text(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'form_%' ORDER BY tablename"
    ))
    form_tables = [row[0] for row in tables_r.all()]

    cleared: dict[str, int] = {}
    for tbl in form_tables:
        r = await db.execute(text(f"DELETE FROM {tbl}"))
        cleared[tbl] = r.rowcount

    await db.commit()
    return {
        "ok": True,
        "workflow_history_deleted": history_deleted,
        "form_tables_cleared": cleared,
        "message": "All form records and workflow history wiped. Config and master data untouched.",
    }


# ─────────────────────────────────────────────────────────────────────────────
# MASTER DATA SEED
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/masters")
async def seed_master_data(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    WIPE + reseed all 4 master tables with fresh test data.
    Deletes ALL existing rows first, then inserts clean data.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    from datetime import date
    from app.models.org_models import FinancialYear, Department, Office, BudgetHead

    # ── Wipe existing data (order matters: offices ref departments) ───────────
    deleted = {}
    r = await db.execute(delete(Office));        deleted["offices"]         = r.rowcount
    r = await db.execute(delete(BudgetHead));    deleted["budget_heads"]    = r.rowcount
    r = await db.execute(delete(Department));    deleted["departments"]     = r.rowcount
    r = await db.execute(delete(FinancialYear)); deleted["financial_years"] = r.rowcount
    await db.commit()

    # ── Financial Years ───────────────────────────────────────────────────────
    for yr in [
        {"year_code": "2022-23", "year_name": "FY 2022-23", "start_date": date(2022, 4, 1), "end_date": date(2023, 3, 31), "is_current": False, "status": "CLOSED"},
        {"year_code": "2023-24", "year_name": "FY 2023-24", "start_date": date(2023, 4, 1), "end_date": date(2024, 3, 31), "is_current": False, "status": "CLOSED"},
        {"year_code": "2024-25", "year_name": "FY 2024-25", "start_date": date(2024, 4, 1), "end_date": date(2025, 3, 31), "is_current": True,  "status": "OPEN"},
        {"year_code": "2025-26", "year_name": "FY 2025-26", "start_date": date(2025, 4, 1), "end_date": date(2026, 3, 31), "is_current": False, "status": "OPEN"},
    ]:
        db.add(FinancialYear(**yr))

    # ── Departments ───────────────────────────────────────────────────────────
    dept_rows = [
        {"dept_code": "FIN",  "dept_name": "Finance Department",        "is_active": True},
        {"dept_code": "EDU",  "dept_name": "Education Department",       "is_active": True},
        {"dept_code": "HLT",  "dept_name": "Health Department",          "is_active": True},
        {"dept_code": "PWD",  "dept_name": "Public Works Department",    "is_active": True},
        {"dept_code": "AGR",  "dept_name": "Agriculture Department",     "is_active": True},
        {"dept_code": "REV",  "dept_name": "Revenue Department",         "is_active": True},
        {"dept_code": "HRD",  "dept_name": "Human Resources",            "is_active": True},
    ]
    dept_objs = {}
    for d in dept_rows:
        obj = Department(**d)
        db.add(obj)
        dept_objs[d["dept_code"]] = obj

    await db.flush()  # get department IDs before offices reference them
    dept_id = {code: obj.id for code, obj in dept_objs.items()}

    # ── Offices — HEAD level first (need IDs before districts reference them) ──
    hq_data = [
        {"office_code": "SEC-GEN", "office_name": "Secretariat General",        "office_type": "HEAD",    "department_id": None,             "is_active": True},
        {"office_code": "HQ-FIN",  "office_name": "Finance Headquarters",       "office_type": "HEAD",    "department_id": dept_id["FIN"],    "is_active": True},
        {"office_code": "HQ-EDU",  "office_name": "Education Headquarters",     "office_type": "HEAD",    "department_id": dept_id["EDU"],    "is_active": True},
        {"office_code": "HQ-HLT",  "office_name": "Health Headquarters",        "office_type": "HEAD",    "department_id": dept_id["HLT"],    "is_active": True},
        {"office_code": "HQ-PWD",  "office_name": "Public Works Headquarters",  "office_type": "HEAD",    "department_id": dept_id["PWD"],    "is_active": True},
        {"office_code": "HQ-AGR",  "office_name": "Agriculture Headquarters",   "office_type": "HEAD",    "department_id": dept_id["AGR"],    "is_active": True},
        {"office_code": "HQ-REV",  "office_name": "Revenue Headquarters",       "office_type": "HEAD",    "department_id": dept_id["REV"],    "is_active": True},
        {"office_code": "HQ-HRD",  "office_name": "Human Resources HQ",         "office_type": "HEAD",    "department_id": dept_id["HRD"],    "is_active": True},
    ]
    hq_objs = {}
    for o in hq_data:
        obj = Office(**o)
        db.add(obj)
        hq_objs[o["office_code"]] = obj

    await db.flush()  # get HQ office IDs before district offices reference them
    hq_id = {code: obj.id for code, obj in hq_objs.items()}

    # ── Offices — DISTRICT level (linked to parent HQ + department) ───────────
    district_data = [
        {"office_code": "DT-FIN-N",  "office_name": "North District Finance Office",    "office_type": "DISTRICT", "department_id": dept_id["FIN"], "parent_office_id": hq_id["HQ-FIN"],  "is_active": True},
        {"office_code": "DT-FIN-S",  "office_name": "South District Finance Office",    "office_type": "DISTRICT", "department_id": dept_id["FIN"], "parent_office_id": hq_id["HQ-FIN"],  "is_active": True},
        {"office_code": "DT-EDU-N",  "office_name": "North District Education Office",  "office_type": "DISTRICT", "department_id": dept_id["EDU"], "parent_office_id": hq_id["HQ-EDU"],  "is_active": True},
        {"office_code": "DT-EDU-S",  "office_name": "South District Education Office",  "office_type": "DISTRICT", "department_id": dept_id["EDU"], "parent_office_id": hq_id["HQ-EDU"],  "is_active": True},
        {"office_code": "DT-HLT-N",  "office_name": "North District Health Office",     "office_type": "DISTRICT", "department_id": dept_id["HLT"], "parent_office_id": hq_id["HQ-HLT"],  "is_active": True},
        {"office_code": "DT-HLT-S",  "office_name": "South District Health Office",     "office_type": "DISTRICT", "department_id": dept_id["HLT"], "parent_office_id": hq_id["HQ-HLT"],  "is_active": True},
        {"office_code": "DT-PWD-N",  "office_name": "North District PWD Office",        "office_type": "DISTRICT", "department_id": dept_id["PWD"], "parent_office_id": hq_id["HQ-PWD"],  "is_active": True},
        {"office_code": "DT-PWD-S",  "office_name": "South District PWD Office",        "office_type": "DISTRICT", "department_id": dept_id["PWD"], "parent_office_id": hq_id["HQ-PWD"],  "is_active": True},
        {"office_code": "DT-AGR-N",  "office_name": "North District Agriculture Office","office_type": "DISTRICT", "department_id": dept_id["AGR"], "parent_office_id": hq_id["HQ-AGR"],  "is_active": True},
        {"office_code": "DT-AGR-S",  "office_name": "South District Agriculture Office","office_type": "DISTRICT", "department_id": dept_id["AGR"], "parent_office_id": hq_id["HQ-AGR"],  "is_active": True},
        {"office_code": "DT-REV-N",  "office_name": "North District Revenue Office",    "office_type": "DISTRICT", "department_id": dept_id["REV"], "parent_office_id": hq_id["HQ-REV"],  "is_active": True},
        {"office_code": "DT-REV-S",  "office_name": "South District Revenue Office",    "office_type": "DISTRICT", "department_id": dept_id["REV"], "parent_office_id": hq_id["HQ-REV"],  "is_active": True},
    ]
    for o in district_data:
        db.add(Office(**o))

    # ── Budget Heads ──────────────────────────────────────────────────────────
    for h in [
        {"head_code": "2052", "head_name": "Secretariat General Services",  "head_type": "MINOR", "is_active": True},
        {"head_code": "2202", "head_name": "General Education",             "head_type": "MINOR", "is_active": True},
        {"head_code": "2203", "head_name": "Technical Education",           "head_type": "MINOR", "is_active": True},
        {"head_code": "2210", "head_name": "Medical & Public Health",       "head_type": "MINOR", "is_active": True},
        {"head_code": "2215", "head_name": "Water Supply & Sanitation",     "head_type": "MINOR", "is_active": True},
        {"head_code": "3054", "head_name": "Roads & Bridges",               "head_type": "MINOR", "is_active": True},
        {"head_code": "4202", "head_name": "Capital Outlay - Education",    "head_type": "MAJOR", "is_active": True},
        {"head_code": "4210", "head_name": "Capital Outlay - Health",       "head_type": "MAJOR", "is_active": True},
        {"head_code": "2415", "head_name": "Agricultural Research",         "head_type": "MINOR", "is_active": True},
        {"head_code": "2701", "head_name": "Medium Irrigation",             "head_type": "MINOR", "is_active": True},
    ]:
        db.add(BudgetHead(**h))

    await db.commit()
    return {
        "ok": True,
        "deleted": deleted,
        "inserted": {"financial_years": 4, "departments": 7, "offices": 20, "budget_heads": 10},
        "message": "All master tables wiped and reseeded with fresh data.",
    }


# ─────────────────────────────────────────────────────────────────────────────
# SAMPLE FORM DATA + REPORTS SEEDER
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/sample-data")
async def seed_sample_data(
    db: AsyncSession = Depends(get_db),
    user             = Depends(get_current_user),
):
    """
    Insert realistic demo records across all 8 budget forms + 5 sample reports.
    Requires master data (run POST /api/admin/seed/masters first).
    Clears existing form data before inserting.
    """
    from datetime import date

    # ── 1. Load master data IDs ────────────────────────────────────────────────
    fy_rows   = (await db.execute(text("SELECT id, year_code FROM financial_years ORDER BY id"))).all()
    dep_rows  = (await db.execute(text("SELECT id, dept_code FROM departments ORDER BY id"))).all()
    off_rows  = (await db.execute(text("SELECT id, office_code FROM offices ORDER BY id"))).all()
    head_rows = (await db.execute(text("SELECT id, head_code FROM budget_heads ORDER BY id"))).all()

    if not fy_rows or not dep_rows:
        raise HTTPException(400, "Master data missing — run POST /api/admin/seed/masters first.")

    FY   = {r.year_code: r.id   for r in fy_rows}
    DEPT = {r.dept_code: r.id   for r in dep_rows}
    OFF  = {r.office_code: r.id for r in off_rows}
    HEAD = {r.head_code: r.id   for r in head_rows}

    admin_row = (await db.execute(text("SELECT id FROM app_users WHERE login_id='admin' LIMIT 1"))).first()
    A = admin_row.id if admin_row else 1

    # ── 2. Clear existing form + history data ──────────────────────────────────
    FORM_TABLES = [
        "form_budget_distribution",   # must come before allocation (FK)
        "form_budget_allocation",
        "form_budget_estimate",
        "form_budget_control_rule",
        "form_budget_freeze",
        "form_budget_reappropriation",
        "form_budget_supplementary",
        "form_budget_surrender",
    ]
    for tbl in FORM_TABLES:
        try:
            await db.execute(text(f"DELETE FROM {tbl}"))
        except Exception:
            pass
    try:
        await db.execute(text("DELETE FROM gen_workflow_history"))
    except Exception:
        pass
    await db.commit()

    counts: dict = {}

    # ── 3. Budget Estimates ───────────────────────────────────────────────────
    estimates = [
        dict(record_number="BGT-EST-2025-001", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("FIN"),
             office_id=OFF.get("HQ-FIN"), budget_head_id=HEAD.get("2052"),
             transaction_date=date(2025, 1, 10), proposed_amount=5000000,
             program_category="Revenue", priority="High", is_recurring="Yes",
             current_year_sanctioned=4500000, prior_year_actual=4200000,
             demand_number="DM-FIN-001",
             basis_of_estimate="Based on last year actuals with 10% increment",
             narration="Budget estimate for Secretariat General Services FY 2024-25",
             status="APPROVED", created_by=A),
        dict(record_number="BGT-EST-2025-002", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("EDU"),
             office_id=OFF.get("HQ-EDU"), budget_head_id=HEAD.get("2202"),
             transaction_date=date(2025, 1, 15), proposed_amount=25000000,
             program_category="Revenue", priority="High", is_recurring="Yes",
             current_year_sanctioned=22000000, prior_year_actual=20000000,
             demand_number="DM-EDU-001",
             basis_of_estimate="Student enrollment growth 8% YoY requires proportional budget increase",
             narration="General Education budget estimate FY 2024-25",
             status="VERIFIED", created_by=A),
        dict(record_number="BGT-EST-2025-003", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("HLT"),
             office_id=OFF.get("HQ-HLT"), budget_head_id=HEAD.get("2210"),
             transaction_date=date(2025, 1, 20), proposed_amount=30000000,
             program_category="Capital", priority="High", is_recurring="No",
             current_year_sanctioned=28000000, prior_year_actual=26000000,
             demand_number="DM-HLT-001",
             basis_of_estimate="New district hospital construction and equipment procurement",
             narration="Medical & Public Health capital estimate FY 2024-25",
             status="SUBMITTED", created_by=A),
        dict(record_number="BGT-EST-2025-004", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("PWD"),
             office_id=OFF.get("HQ-PWD"), budget_head_id=HEAD.get("3054"),
             transaction_date=date(2025, 2, 1), proposed_amount=50000000,
             program_category="Capital", priority="Medium", is_recurring="No",
             current_year_sanctioned=45000000, prior_year_actual=40000000,
             demand_number="DM-PWD-001",
             basis_of_estimate="Road widening projects and bridge maintenance across 12 districts",
             narration="Roads & Bridges capital estimate FY 2024-25",
             status="DRAFT", created_by=A),
        dict(record_number="BGT-EST-2026-001", financial_year_id=FY.get("2025-26"), department_id=DEPT.get("AGR"),
             office_id=OFF.get("HQ-AGR"), budget_head_id=HEAD.get("2415"),
             transaction_date=date(2025, 10, 5), proposed_amount=15000000,
             program_category="Revenue", priority="Medium", is_recurring="Yes",
             current_year_sanctioned=None, prior_year_actual=None,
             demand_number="DM-AGR-001",
             basis_of_estimate="Agricultural research grants and lab upgrades for FY 2025-26",
             narration="Agricultural Research budget estimate FY 2025-26",
             status="DRAFT", created_by=A),
    ]
    for e in estimates:
        await db.execute(text("""
            INSERT INTO form_budget_estimate
            (record_number,financial_year_id,department_id,office_id,budget_head_id,
             transaction_date,proposed_amount,program_category,priority,is_recurring,
             current_year_sanctioned,prior_year_actual,demand_number,
             basis_of_estimate,narration,status,created_by)
            VALUES
            (:record_number,:financial_year_id,:department_id,:office_id,:budget_head_id,
             :transaction_date,:proposed_amount,:program_category,:priority,:is_recurring,
             :current_year_sanctioned,:prior_year_actual,:demand_number,
             :basis_of_estimate,:narration,:status,:created_by)
        """), e)
    counts["budget_estimate"] = len(estimates)

    # ── 4. Budget Allocations ─────────────────────────────────────────────────
    allocations = [
        dict(record_number="BGT-ALC-2025-001", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("FIN"),
             office_id=OFF.get("HQ-FIN"), budget_head_id=HEAD.get("2052"),
             source_authority="Ministry of Finance Circular MF/2025/01",
             allocation_date=date(2025, 4, 1), amount=5000000,
             release_tranche="Q1", effective_date=date(2025, 4, 1),
             utilization_rule="As per GFR 2017",
             narration="Annual budget allocation for Secretariat General Services FY 2024-25",
             freeze_flag=False, status="APPROVED", created_by=A),
        dict(record_number="BGT-ALC-2025-002", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("EDU"),
             office_id=OFF.get("HQ-EDU"), budget_head_id=HEAD.get("2202"),
             source_authority="Education Ministry Memo EDU/2025/15",
             allocation_date=date(2025, 4, 1), amount=25000000,
             release_tranche="Q1", effective_date=date(2025, 4, 1),
             utilization_rule="As per GFR 2017",
             narration="Annual budget allocation for General Education FY 2024-25",
             freeze_flag=False, status="APPROVED", created_by=A),
        dict(record_number="BGT-ALC-2025-003", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("HLT"),
             office_id=OFF.get("HQ-HLT"), budget_head_id=HEAD.get("2210"),
             source_authority="Health Ministry Order HLT/2025/07",
             allocation_date=date(2025, 4, 5), amount=30000000,
             release_tranche="Q1", effective_date=date(2025, 4, 5),
             utilization_rule="Utilise within financial year",
             narration="Medical & Public Health capital allocation FY 2024-25",
             freeze_flag=False, status="APPROVED", created_by=A),
        dict(record_number="BGT-ALC-2025-004", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("PWD"),
             office_id=OFF.get("HQ-PWD"), budget_head_id=HEAD.get("3054"),
             source_authority="PWD Circular PWD/2025/03",
             allocation_date=date(2025, 4, 10), amount=50000000,
             release_tranche="H1", effective_date=date(2025, 4, 10),
             utilization_rule="As per GFR 2017",
             narration="Roads & Bridges allocation FY 2024-25",
             freeze_flag=False, status="VERIFIED", created_by=A),
        dict(record_number="BGT-ALC-2025-005", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("AGR"),
             office_id=OFF.get("HQ-AGR"), budget_head_id=HEAD.get("2415"),
             source_authority="Agriculture Ministry Memo AGR/2025/02",
             allocation_date=date(2025, 4, 15), amount=12000000,
             release_tranche="Q1", effective_date=None, utilization_rule=None,
             narration="Agricultural Research allocation FY 2024-25",
             freeze_flag=False, status="SUBMITTED", created_by=A),
        dict(record_number="BGT-ALC-2025-006", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("EDU"),
             office_id=OFF.get("DT-EDU"), budget_head_id=HEAD.get("4202"),
             source_authority="Education Ministry Capital Order EDU/CAP/2025/01",
             allocation_date=date(2025, 5, 1), amount=15000000,
             release_tranche="H1", effective_date=None, utilization_rule=None,
             narration="Capital Outlay Education — District Education Office FY 2024-25",
             freeze_flag=False, status="DRAFT", created_by=A),
        dict(record_number="BGT-ALC-2025-007", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("HLT"),
             office_id=OFF.get("HQ-HLT"), budget_head_id=HEAD.get("4210"),
             source_authority="Health Ministry Capital HLT/CAP/2025/02",
             allocation_date=date(2025, 5, 10), amount=20000000,
             release_tranche="Q2", effective_date=None, utilization_rule=None,
             narration="Capital Outlay Health FY 2024-25",
             freeze_flag=False, status="APPROVED", created_by=A),
        dict(record_number="BGT-ALC-2025-008", financial_year_id=FY.get("2024-25"), department_id=DEPT.get("REV"),
             office_id=OFF.get("SEC-GEN"), budget_head_id=HEAD.get("2052"),
             source_authority="Finance Dept Allocation REV/2025/04",
             allocation_date=date(2025, 6, 1), amount=8000000,
             release_tranche="Q2", effective_date=None, utilization_rule=None,
             narration="Revenue Department Secretariat allocation FY 2024-25",
             freeze_flag=False, status="APPROVED", created_by=A),
    ]
    for a in allocations:
        await db.execute(text("""
            INSERT INTO form_budget_allocation
            (record_number,financial_year_id,department_id,office_id,budget_head_id,
             source_authority,allocation_date,amount,release_tranche,effective_date,
             utilization_rule,narration,freeze_flag,status,created_by)
            VALUES
            (:record_number,:financial_year_id,:department_id,:office_id,:budget_head_id,
             :source_authority,:allocation_date,:amount,:release_tranche,:effective_date,
             :utilization_rule,:narration,:freeze_flag,:status,:created_by)
        """), a)
    await db.commit()
    counts["budget_allocation"] = len(allocations)

    # Get IDs of the first 3 APPROVED allocations for distribution
    alloc_ids = (await db.execute(text(
        "SELECT id FROM form_budget_allocation WHERE status='APPROVED' ORDER BY id LIMIT 4"
    ))).scalars().all()

    # ── 5. Budget Distributions ───────────────────────────────────────────────
    if alloc_ids:
        distributions = [
            dict(record_number="BGT-DST-2025-001", financial_year_id=FY.get("2024-25"),
                 department_id=DEPT.get("FIN"), office_id=OFF.get("HQ-FIN"),
                 transaction_date=date(2025, 4, 5),
                 parent_allocation_id=alloc_ids[0], budget_head_id=HEAD.get("2052"),
                 distribution_amount=2000000, distribution_percentage=40,
                 budget_control_level="OFFICE",
                 valid_from=date(2025, 4, 1), valid_to=date(2025, 9, 30),
                 purpose="Q1-Q2 operating expenses distribution",
                 narration="Q1 distribution from BGT-ALC-2025-001",
                 status="APPROVED", created_by=A),
            dict(record_number="BGT-DST-2025-002", financial_year_id=FY.get("2024-25"),
                 department_id=DEPT.get("EDU"), office_id=OFF.get("HQ-EDU"),
                 transaction_date=date(2025, 4, 5),
                 parent_allocation_id=alloc_ids[1] if len(alloc_ids) > 1 else alloc_ids[0],
                 budget_head_id=HEAD.get("2202"),
                 distribution_amount=10000000, distribution_percentage=40,
                 budget_control_level="OFFICE",
                 valid_from=date(2025, 4, 1), valid_to=date(2025, 9, 30),
                 purpose="First half year general education distribution",
                 narration="H1 distribution from BGT-ALC-2025-002",
                 status="APPROVED", created_by=A),
            dict(record_number="BGT-DST-2025-003", financial_year_id=FY.get("2024-25"),
                 department_id=DEPT.get("HLT"), office_id=OFF.get("HQ-HLT"),
                 transaction_date=date(2025, 4, 8),
                 parent_allocation_id=alloc_ids[2] if len(alloc_ids) > 2 else alloc_ids[0],
                 budget_head_id=HEAD.get("2210"),
                 distribution_amount=15000000, distribution_percentage=50,
                 budget_control_level="DEPARTMENT",
                 valid_from=date(2025, 4, 1), valid_to=date(2025, 9, 30),
                 purpose="Hospital construction milestone 1",
                 narration="Phase 1 distribution from BGT-ALC-2025-003",
                 status="SUBMITTED", created_by=A),
            dict(record_number="BGT-DST-2025-004", financial_year_id=FY.get("2024-25"),
                 department_id=DEPT.get("HLT"), office_id=OFF.get("HQ-HLT"),
                 transaction_date=date(2025, 7, 1),
                 parent_allocation_id=alloc_ids[2] if len(alloc_ids) > 2 else alloc_ids[0],
                 budget_head_id=HEAD.get("2210"),
                 distribution_amount=10000000, distribution_percentage=33,
                 budget_control_level="DEPARTMENT",
                 valid_from=date(2025, 7, 1), valid_to=date(2025, 12, 31),
                 purpose="Hospital construction milestone 2",
                 narration="Phase 2 distribution from BGT-ALC-2025-003",
                 status="DRAFT", created_by=A),
        ]
        for d in distributions:
            await db.execute(text("""
                INSERT INTO form_budget_distribution
                (record_number,financial_year_id,department_id,office_id,transaction_date,
                 parent_allocation_id,budget_head_id,distribution_amount,distribution_percentage,
                 budget_control_level,valid_from,valid_to,purpose,narration,status,created_by)
                VALUES
                (:record_number,:financial_year_id,:department_id,:office_id,:transaction_date,
                 :parent_allocation_id,:budget_head_id,:distribution_amount,:distribution_percentage,
                 :budget_control_level,:valid_from,:valid_to,:purpose,:narration,:status,:created_by)
            """), d)
        counts["budget_distribution"] = len(distributions)
    await db.commit()

    # ── 6. Budget Reappropriations ────────────────────────────────────────────
    reappropriations = [
        dict(record_number="BGT-REA-2025-001", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("EDU"),
             transaction_date=date(2025, 8, 15),
             from_office_id=OFF.get("HQ-EDU"), from_head_id=HEAD.get("2202"),
             to_office_id=OFF.get("DT-EDU"),   to_head_id=HEAD.get("2203"),
             transfer_amount=3000000,
             narration="Transfer from General Education to Technical Education for STEM labs",
             status="APPROVED", created_by=A),
        dict(record_number="BGT-REA-2025-002", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("HLT"),
             transaction_date=date(2025, 9, 1),
             from_office_id=OFF.get("HQ-HLT"), from_head_id=HEAD.get("4210"),
             to_office_id=OFF.get("HQ-HLT"),   to_head_id=HEAD.get("2210"),
             transfer_amount=5000000,
             narration="Capital to Revenue transfer for medical supplies — urgent procurement",
             status="SUBMITTED", created_by=A),
    ]
    for r in reappropriations:
        await db.execute(text("""
            INSERT INTO form_budget_reappropriation
            (record_number,financial_year_id,department_id,transaction_date,
             from_office_id,from_head_id,to_office_id,to_head_id,
             transfer_amount,narration,status,created_by)
            VALUES
            (:record_number,:financial_year_id,:department_id,:transaction_date,
             :from_office_id,:from_head_id,:to_office_id,:to_head_id,
             :transfer_amount,:narration,:status,:created_by)
        """), r)
    counts["budget_reappropriation"] = len(reappropriations)

    # ── 7. Budget Supplementaries ─────────────────────────────────────────────
    supplementaries = [
        dict(record_number="BGT-SUP-2025-001", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("HLT"), office_id=OFF.get("HQ-HLT"),
             budget_head_id=HEAD.get("2210"),
             transaction_date=date(2025, 10, 1),
             existing_provision=28000000, additional_amount=7000000,
             urgency_category="Urgent",
             program_category="Capital",
             basis_of_estimate="Cost escalation in hospital construction material",
             expected_utilization="2026-02-28",
             narration="Supplementary demand for Medical & PH — cost overrun",
             justification="Material costs increased 25% post-tender due to market conditions",
             status="APPROVED", created_by=A),
        dict(record_number="BGT-SUP-2025-002", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("PWD"), office_id=OFF.get("HQ-PWD"),
             budget_head_id=HEAD.get("3054"),
             transaction_date=date(2025, 11, 1),
             existing_provision=45000000, additional_amount=10000000,
             urgency_category="Normal",
             program_category="Capital",
             basis_of_estimate="Additional road stretches approved under state highway plan",
             expected_utilization=None, justification=None,
             narration="Supplementary for Roads & Bridges — new highway projects",
             status="SUBMITTED", created_by=A),
    ]
    for s in supplementaries:
        await db.execute(text("""
            INSERT INTO form_budget_supplementary
            (record_number,financial_year_id,department_id,office_id,budget_head_id,
             transaction_date,existing_provision,additional_amount,urgency_category,
             program_category,basis_of_estimate,expected_utilization,
             narration,justification,status,created_by)
            VALUES
            (:record_number,:financial_year_id,:department_id,:office_id,:budget_head_id,
             :transaction_date,:existing_provision,:additional_amount,:urgency_category,
             :program_category,:basis_of_estimate,:expected_utilization,
             :narration,:justification,:status,:created_by)
        """), s)
    counts["budget_supplementary"] = len(supplementaries)

    # ── 8. Budget Surrenders ──────────────────────────────────────────────────
    surrenders = [
        dict(record_number="BGT-SRD-2025-001", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("FIN"), office_id=OFF.get("HQ-FIN"),
             budget_head_id=HEAD.get("2052"),
             transaction_date=date(2026, 2, 15),
             surrender_amount=500000,
             reason_category="Savings",
             narration="Unspent savings surrendered before year-end closure",
             status="APPROVED", created_by=A),
        dict(record_number="BGT-SRD-2025-002", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("AGR"), office_id=OFF.get("HQ-AGR"),
             budget_head_id=HEAD.get("2415"),
             transaction_date=date(2026, 2, 20),
             surrender_amount=2000000,
             reason_category="Project Cancelled",
             narration="Research grant surrendered — project deferred to next FY",
             status="DRAFT", created_by=A),
    ]
    for s in surrenders:
        await db.execute(text("""
            INSERT INTO form_budget_surrender
            (record_number,financial_year_id,department_id,office_id,budget_head_id,
             transaction_date,surrender_amount,reason_category,narration,status,created_by)
            VALUES
            (:record_number,:financial_year_id,:department_id,:office_id,:budget_head_id,
             :transaction_date,:surrender_amount,:reason_category,:narration,:status,:created_by)
        """), s)
    counts["budget_surrender"] = len(surrenders)

    # ── 9. Budget Freezes ─────────────────────────────────────────────────────
    freezes = [
        dict(record_number="BGT-FRZ-2025-001", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("FIN"),
             office_id=OFF.get("HQ-FIN"),
             period="Q4 2024-25 (Jan–Mar 2026)",
             freeze_type="Partial",
             transaction_date=date(2026, 1, 1),
             narration="Q4 partial freeze pending year-end audit",
             reason="Year-end expenditure control per Finance circular",
             status="SUBMITTED", created_by=A),
    ]
    for f in freezes:
        await db.execute(text("""
            INSERT INTO form_budget_freeze
            (record_number,financial_year_id,department_id,office_id,period,
             freeze_type,transaction_date,narration,reason,status,created_by)
            VALUES
            (:record_number,:financial_year_id,:department_id,:office_id,:period,
             :freeze_type,:transaction_date,:narration,:reason,:status,:created_by)
        """), f)
    counts["budget_freeze"] = len(freezes)

    # ── 10. Budget Control Rules ──────────────────────────────────────────────
    control_rules = [
        dict(record_number="BGT-CTL-2025-001", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("FIN"),
             rule_code="BCR-FIN-001",
             rule_name="Finance HQ — 80% Utilisation Warning",
             office_id=OFF.get("HQ-FIN"),
             control_type="Warning",
             warning_threshold=80, hard_stop_threshold=100,
             is_active=True, effective_date=date(2025, 4, 1),
             narration="Auto-warning when 80% of allocation is utilised",
             status="APPROVED", created_by=A),
        dict(record_number="BGT-CTL-2025-002", financial_year_id=FY.get("2024-25"),
             department_id=DEPT.get("EDU"),
             rule_code="BCR-EDU-001",
             rule_name="Education — Hard Stop at 100%",
             office_id=None,
             control_type="Hard Stop",
             warning_threshold=90, hard_stop_threshold=100,
             is_active=True, effective_date=date(2025, 4, 1),
             narration="Block new expenditures once allocation is fully utilised",
             status="APPROVED", created_by=A),
    ]
    for c in control_rules:
        await db.execute(text("""
            INSERT INTO form_budget_control_rule
            (record_number,financial_year_id,department_id,rule_code,rule_name,
             office_id,control_type,warning_threshold,hard_stop_threshold,
             is_active,effective_date,narration,status,created_by)
            VALUES
            (:record_number,:financial_year_id,:department_id,:rule_code,:rule_name,
             :office_id,:control_type,:warning_threshold,:hard_stop_threshold,
             :is_active,:effective_date,:narration,:status,:created_by)
        """), c)
    counts["budget_control_rule"] = len(control_rules)
    await db.commit()

    # ── 11. Sample Reports ────────────────────────────────────────────────────
    from app.models.config_models import CfgReport
    await db.execute(delete(CfgReport).where(CfgReport.report_code.like("RPT-%")))

    REPORTS = [
        dict(
            report_code="RPT-DEPT-ALLOC-SUMMARY",
            report_name="Department-wise Budget Allocation Summary",
            description="Total allocations, approved amounts, and record count grouped by department and financial year.",
            sql_query="""SELECT
  fy.year_code       AS "Financial Year",
  d.dept_name        AS "Department",
  COUNT(ba.id)       AS "Total Records",
  SUM(ba.amount)     AS "Total Allocated (Rs.)",
  SUM(CASE WHEN ba.status = 'APPROVED' THEN ba.amount ELSE 0 END) AS "Approved Amount (Rs.)",
  SUM(CASE WHEN ba.status = 'DRAFT'    THEN ba.amount ELSE 0 END) AS "Draft Amount (Rs.)"
FROM form_budget_allocation ba
JOIN departments    d  ON d.id  = ba.department_id
JOIN financial_years fy ON fy.id = ba.financial_year_id
GROUP BY fy.year_code, d.dept_name
ORDER BY fy.year_code DESC, "Total Allocated (Rs.)" DESC""",
            chart_type="TABLE", is_dashboard=True, export_allowed=True, created_by=A,
        ),
        dict(
            report_code="RPT-BUDGET-HEAD-ANALYSIS",
            report_name="Budget Head Analysis",
            description="Allocation totals per budget head with type breakdown and latest allocation date.",
            sql_query="""SELECT
  bh.head_code                    AS "Head Code",
  bh.head_name                    AS "Budget Head",
  bh.head_type                    AS "Type",
  COUNT(ba.id)                    AS "Allocations",
  SUM(ba.amount)                  AS "Total Allocated (Rs.)",
  MAX(ba.allocation_date)         AS "Latest Allocation"
FROM form_budget_allocation ba
JOIN budget_heads bh ON bh.id = ba.budget_head_id
GROUP BY bh.head_code, bh.head_name, bh.head_type
ORDER BY "Total Allocated (Rs.)" DESC""",
            chart_type="TABLE", is_dashboard=False, export_allowed=True, created_by=A,
        ),
        dict(
            report_code="RPT-BUDGET-FLOW-STATUS",
            report_name="Budget Flow Status Tracker",
            description="Record counts by status across all budget forms — shows pipeline health at a glance.",
            sql_query="""SELECT 'Budget Estimate'       AS "Form",  status AS "Status", COUNT(*) AS "Records" FROM form_budget_estimate       GROUP BY status
UNION ALL
SELECT 'Budget Allocation',       status, COUNT(*) FROM form_budget_allocation       GROUP BY status
UNION ALL
SELECT 'Budget Distribution',     status, COUNT(*) FROM form_budget_distribution     GROUP BY status
UNION ALL
SELECT 'Budget Reappropriation',  status, COUNT(*) FROM form_budget_reappropriation  GROUP BY status
UNION ALL
SELECT 'Budget Supplementary',    status, COUNT(*) FROM form_budget_supplementary    GROUP BY status
UNION ALL
SELECT 'Budget Surrender',        status, COUNT(*) FROM form_budget_surrender        GROUP BY status
UNION ALL
SELECT 'Budget Control Rule',     status, COUNT(*) FROM form_budget_control_rule     GROUP BY status
ORDER BY "Form", "Status\"""",
            chart_type="TABLE", is_dashboard=True, export_allowed=True, created_by=A,
        ),
        dict(
            report_code="RPT-ESTIMATE-VS-ALLOC",
            report_name="Estimate vs Allocation Comparison",
            description="Proposed estimates compared to actual allocations by department — shows budget gaps.",
            sql_query="""SELECT
  fy.year_code                             AS "Financial Year",
  d.dept_name                              AS "Department",
  COALESCE(SUM(be.proposed_amount), 0)     AS "Total Estimated (Rs.)",
  COALESCE(SUM(ba.amount), 0)              AS "Total Allocated (Rs.)",
  COALESCE(SUM(ba.amount), 0) - COALESCE(SUM(be.proposed_amount), 0) AS "Variance (Rs.)"
FROM departments d
CROSS JOIN financial_years fy
LEFT JOIN form_budget_estimate    be ON be.department_id = d.id AND be.financial_year_id = fy.id
LEFT JOIN form_budget_allocation  ba ON ba.department_id = d.id AND ba.financial_year_id = fy.id
WHERE fy.is_current = TRUE
  AND (be.id IS NOT NULL OR ba.id IS NOT NULL)
GROUP BY fy.year_code, d.dept_name
ORDER BY "Total Allocated (Rs.)" DESC""",
            chart_type="TABLE", is_dashboard=False, export_allowed=True, created_by=A,
        ),
        dict(
            report_code="RPT-SUPPLEMENTARY-TRACKER",
            report_name="Supplementary & Surrender Tracker",
            description="Tracks supplementary demands and surrenders — existing provision vs additional/surrendered amounts.",
            sql_query="""SELECT
  'Supplementary' AS "Type",
  fy.year_code    AS "Financial Year",
  d.dept_name     AS "Department",
  bh.head_name    AS "Budget Head",
  bs.existing_provision  AS "Existing Provision (Rs.)",
  bs.additional_amount   AS "Additional Amount (Rs.)",
  bs.status              AS "Status"
FROM form_budget_supplementary bs
JOIN financial_years fy ON fy.id = bs.financial_year_id
JOIN departments d       ON d.id  = bs.department_id
JOIN budget_heads bh     ON bh.id = bs.budget_head_id
UNION ALL
SELECT
  'Surrender',
  fy.year_code, d.dept_name, bh.head_name,
  NULL, bsr.surrender_amount * -1,
  bsr.status
FROM form_budget_surrender bsr
JOIN financial_years fy ON fy.id = bsr.financial_year_id
JOIN departments d       ON d.id  = bsr.department_id
JOIN budget_heads bh     ON bh.id = bsr.budget_head_id
ORDER BY "Financial Year" DESC, "Department\"""",
            chart_type="TABLE", is_dashboard=False, export_allowed=True, created_by=A,
        ),
    ]

    for rpt in REPORTS:
        db.add(CfgReport(**rpt))
    await db.commit()
    counts["reports"] = len(REPORTS)

    total_form_records = sum(v for k, v in counts.items() if k != "reports")
    return {
        "ok": True,
        "message": f"Seeded {total_form_records} budget records + {counts['reports']} reports successfully.",
        "counts": counts,
    }


# ─────────────────────────────────────────────────────────────────────────────
# GEO MASTER DATA SEED  (Country → State → City)
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/geo")
async def seed_geo_data(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Seed Countries, States, and Cities with India data.
    Safe to re-run — only inserts missing rows, never deletes existing ones.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    from app.models.org_models import Country, State, City
    from sqlalchemy import select

    # ── Country: find or create ───────────────────────────────────────────────
    res = await db.execute(select(Country).where(Country.country_code == "IN"))
    india = res.scalar_one_or_none()
    if not india:
        india = Country(country_code="IN", country_name="India", is_active=True)
        db.add(india)
        await db.flush()
    else:
        india.country_name = "India"

    # ── States / UTs ─────────────────────────────────────────────────────────
    _states_data = [
        # (state_code, state_name)
        # 28 States
        ("AP", "Andhra Pradesh"),
        ("AR", "Arunachal Pradesh"),
        ("AS", "Assam"),
        ("BR", "Bihar"),
        ("CG", "Chhattisgarh"),
        ("GA", "Goa"),
        ("GJ", "Gujarat"),
        ("HR", "Haryana"),
        ("HP", "Himachal Pradesh"),
        ("JH", "Jharkhand"),
        ("KA", "Karnataka"),
        ("KL", "Kerala"),
        ("MP", "Madhya Pradesh"),
        ("MH", "Maharashtra"),
        ("MN", "Manipur"),
        ("ML", "Meghalaya"),
        ("MZ", "Mizoram"),
        ("NL", "Nagaland"),
        ("OD", "Odisha"),
        ("PB", "Punjab"),
        ("RJ", "Rajasthan"),
        ("SK", "Sikkim"),
        ("TN", "Tamil Nadu"),
        ("TS", "Telangana"),
        ("TR", "Tripura"),
        ("UP", "Uttar Pradesh"),
        ("UK", "Uttarakhand"),
        ("WB", "West Bengal"),
        # 8 Union Territories
        ("AN", "Andaman and Nicobar Islands"),
        ("CH", "Chandigarh"),
        ("DD", "Dadra & Nagar Haveli and Daman & Diu"),
        ("DL", "Delhi"),
        ("JK", "Jammu & Kashmir"),
        ("LA", "Ladakh"),
        ("LD", "Lakshadweep"),
        ("PY", "Puducherry"),
    ]

    # Load all existing states in one query
    existing_states_res = await db.execute(select(State.state_code, State.id))
    state_map: dict[str, int] = {row.state_code: row.id for row in existing_states_res}

    for code, name in _states_data:
        if code in state_map:
            continue  # already exists, keep its id
        s = State(state_code=code, state_name=name, country_id=india.id, is_active=True)
        db.add(s)
        await db.flush()
        state_map[code] = s.id

    # ── Cities — state_code → [city_name, ...] ─────────────────────────────
    _cities_data: list[tuple[str, list[str]]] = [
        ("AP", ["Vijayawada", "Visakhapatnam", "Guntur", "Tirupati", "Kurnool", "Amaravati"]),
        ("AR", ["Itanagar", "Naharlagun", "Pasighat", "Tawang"]),
        ("AS", ["Guwahati", "Dispur", "Dibrugarh", "Jorhat", "Silchar", "Tezpur"]),
        ("BR", ["Patna", "Gaya", "Muzaffarpur", "Bhagalpur", "Purnia", "Darbhanga"]),
        ("CG", ["Raipur", "Bhilai", "Bilaspur", "Korba", "Durg", "Rajnandgaon"]),
        ("GA", ["Panaji", "Margao", "Vasco da Gama", "Mapusa", "Ponda"]),
        ("GJ", ["Ahmedabad", "Surat", "Vadodara", "Rajkot", "Gandhinagar", "Bhavnagar", "Jamnagar"]),
        ("HR", ["Chandigarh", "Faridabad", "Gurugram", "Panipat", "Ambala", "Karnal", "Hisar"]),
        ("HP", ["Shimla", "Solan", "Dharamsala", "Mandi", "Kullu", "Hamirpur"]),
        ("JH", ["Ranchi", "Jamshedpur", "Dhanbad", "Bokaro", "Deoghar", "Hazaribagh"]),
        ("KA", ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi", "Belagavi", "Davanagere", "Ballari"]),
        ("KL", ["Thiruvananthapuram", "Kochi", "Kozhikode", "Thrissur", "Kollam", "Palakkad"]),
        ("MP", ["Bhopal", "Indore", "Jabalpur", "Gwalior", "Ujjain", "Sagar", "Rewa"]),
        ("MH", ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane", "Aurangabad", "Solapur", "Kolhapur"]),
        ("MN", ["Imphal", "Thoubal", "Churachandpur", "Bishnupur"]),
        ("ML", ["Shillong", "Tura", "Jowai", "Nongstoin"]),
        ("MZ", ["Aizawl", "Lunglei", "Saiha", "Champhai"]),
        ("NL", ["Kohima", "Dimapur", "Mokokchung", "Wokha"]),
        ("OD", ["Bhubaneswar", "Cuttack", "Rourkela", "Berhampur", "Sambalpur", "Puri"]),
        ("PB", ["Chandigarh", "Ludhiana", "Amritsar", "Jalandhar", "Patiala", "Bathinda", "Mohali"]),
        ("RJ", ["Jaipur", "Jodhpur", "Kota", "Udaipur", "Ajmer", "Bikaner", "Alwar"]),
        ("SK", ["Gangtok", "Namchi", "Gyalshing", "Mangan"]),
        ("TN", ["Chennai", "Coimbatore", "Madurai", "Tiruchirappalli", "Salem", "Tirunelveli", "Vellore"]),
        ("TS", ["Hyderabad", "Warangal", "Nizamabad", "Karimnagar", "Khammam", "Ramagundam"]),
        ("TR", ["Agartala", "Udaipur", "Dharmanagar", "Kailashahar"]),
        ("UP", ["Lucknow", "Agra", "Kanpur", "Varanasi", "Allahabad", "Meerut", "Ghaziabad", "Noida", "Bareilly"]),
        ("UK", ["Dehradun", "Haridwar", "Roorkee", "Haldwani", "Rudrapur", "Rishikesh"]),
        ("WB", ["Kolkata", "Asansol", "Siliguri", "Durgapur", "Bardhaman", "Howrah", "Malda"]),
        ("AN", ["Port Blair"]),
        ("CH", ["Chandigarh"]),
        ("DD", ["Daman", "Silvassa", "Diu"]),
        ("DL", ["New Delhi", "Delhi", "Dwarka", "Rohini", "Noida Extension"]),
        ("JK", ["Srinagar", "Jammu", "Anantnag", "Baramulla", "Sopore"]),
        ("LA", ["Leh", "Kargil"]),
        ("LD", ["Kavaratti", "Agatti"]),
        ("PY", ["Puducherry", "Karaikal", "Yanam", "Mahe"]),
    ]

    # Load all existing cities in one query to avoid duplicates
    existing_cities_res = await db.execute(select(City.city_name, City.state_id))
    existing_cities: set[tuple[str, int]] = {(r.city_name, r.state_id) for r in existing_cities_res}

    city_count = 0
    new_cities = 0
    for state_code, city_names in _cities_data:
        sid = state_map.get(state_code)
        if not sid:
            continue
        for name in city_names:
            city_count += 1
            if (name, sid) not in existing_cities:
                db.add(City(city_name=name, state_id=sid, is_active=True))
                existing_cities.add((name, sid))
                new_cities += 1

    await db.commit()

    return {
        "ok": True,
        "inserted": {
            "countries": 1,
            "states":    len(_states_data),
            "cities":    new_cities,
        },
        "total_cities": city_count,
        "message": f"Geo data seeded: 1 country, {len(_states_data)} states/UTs, {new_cities} new cities added ({city_count} total).",
    }


# ─────────────────────────────────────────────────────────────────────────────
# LOS FIELD LIBRARY SEED
# ─────────────────────────────────────────────────────────────────────────────

@router.post("/field-library-los")
async def seed_los_field_library(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Wipe all LOS_* entries from cfg_field_library and reseed from the LOS
    schema dictionary.  No dropdowns / lookup refs — pure data-type fields only.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    from app.models.config_models import CfgFieldLibrary

    r = await db.execute(
        delete(CfgFieldLibrary).where(CfgFieldLibrary.field_code.like("LOS_%"))
    )
    deleted = r.rowcount
    await db.commit()

    def _fld(code, label, dtype, category, order, req=False, help_text=None):
        return CfgFieldLibrary(
            field_code=code, field_label=label, data_type=dtype,
            ref_type=None, ref_target=None, ref_filter=None,
            ref_display_fields=None, static_options=None,
            is_required=req, show_in_list=False, show_in_form=True,
            is_common_field=False, default_value=None,
            category=category, order_hint=order, help_text=help_text,
        )

    fields = [
        # ── Customer ──────────────────────────────────────────────────────────
        _fld("LOS_CUST_TYPE",         "Customer Type",              "VARCHAR", "Customer",  10),
        _fld("LOS_CUST_CODE",         "Customer Code",              "VARCHAR", "Customer",  20, req=True),
        _fld("LOS_CUST_FIRST_NAME",   "First Name",                 "VARCHAR", "Customer",  30),
        _fld("LOS_CUST_MIDDLE_NAME",  "Middle Name",                "VARCHAR", "Customer",  40),
        _fld("LOS_CUST_LAST_NAME",    "Last Name",                  "VARCHAR", "Customer",  50),
        _fld("LOS_CUST_FULL_NAME",    "Full Name",                  "VARCHAR", "Customer",  60, req=True),
        _fld("LOS_CUST_GENDER",       "Gender",                     "VARCHAR", "Customer",  70),
        _fld("LOS_CUST_DOB",          "Date of Birth",              "DATE",    "Customer",  80),
        _fld("LOS_CUST_MOBILE",       "Mobile Number",              "VARCHAR", "Customer",  90, req=True),
        _fld("LOS_CUST_EMAIL",        "Email Address",              "VARCHAR", "Customer", 100),
        _fld("LOS_CUST_PAN",          "PAN Number",                 "VARCHAR", "Customer", 110),
        _fld("LOS_CUST_AADHAAR",      "Aadhaar Number",             "VARCHAR", "Customer", 120),
        _fld("LOS_CUST_KYC_STATUS",   "KYC Status",                 "VARCHAR", "Customer", 130),
        _fld("LOS_CUST_MARITAL",      "Marital Status",             "VARCHAR", "Customer", 140),
        _fld("LOS_CUST_NATIONALITY",  "Nationality",                "VARCHAR", "Customer", 150),
        _fld("LOS_CUST_SINCE",        "Customer Since",             "DATE",    "Customer", 160),
        _fld("LOS_CUST_RISK_CAT",     "Risk Category",              "VARCHAR", "Customer", 170),

        # ── Address ───────────────────────────────────────────────────────────
        _fld("LOS_ADDR_TYPE",         "Address Type",               "VARCHAR", "Address",   10),
        _fld("LOS_ADDR_LINE1",        "Address Line 1",             "VARCHAR", "Address",   20, req=True),
        _fld("LOS_ADDR_LINE2",        "Address Line 2",             "VARCHAR", "Address",   30),
        _fld("LOS_ADDR_AREA",         "Area / Locality",            "VARCHAR", "Address",   40),
        _fld("LOS_ADDR_CITY",         "City",                       "VARCHAR", "Address",   50, req=True),
        _fld("LOS_ADDR_DISTRICT",     "District",                   "VARCHAR", "Address",   60),
        _fld("LOS_ADDR_STATE",        "State",                      "VARCHAR", "Address",   70, req=True),
        _fld("LOS_ADDR_COUNTRY",      "Country",                    "VARCHAR", "Address",   80, req=True),
        _fld("LOS_ADDR_PINCODE",      "Pincode",                    "VARCHAR", "Address",   90, req=True),
        _fld("LOS_ADDR_RES_TYPE",     "Residence Type",             "VARCHAR", "Address",  100),
        _fld("LOS_ADDR_STAY_MONTHS",  "Stay Duration (Months)",     "INTEGER", "Address",  110),

        # ── Employment ────────────────────────────────────────────────────────
        _fld("LOS_EMP_TYPE",          "Employment Type",            "VARCHAR", "Employment",  10, req=True),
        _fld("LOS_EMP_EMPLOYER",      "Employer Name",              "VARCHAR", "Employment",  20),
        _fld("LOS_EMP_DESIGNATION",   "Designation",                "VARCHAR", "Employment",  30),
        _fld("LOS_EMP_DEPARTMENT",    "Department",                 "VARCHAR", "Employment",  40),
        _fld("LOS_EMP_START_DATE",    "Employment Start Date",       "DATE",    "Employment",  50),
        _fld("LOS_EMP_MONTHLY_SAL",   "Monthly Salary",             "NUMERIC", "Employment",  60),
        _fld("LOS_EMP_NET_INCOME",    "Net Monthly Income",         "NUMERIC", "Employment",  70),
        _fld("LOS_EMP_SAL_MODE",      "Salary Mode",                "VARCHAR", "Employment",  80),
        _fld("LOS_EMP_OFF_PHONE",     "Office Phone",               "VARCHAR", "Employment",  90),
        _fld("LOS_EMP_BIZ_NAME",      "Business Name",              "VARCHAR", "Employment", 100),
        _fld("LOS_EMP_CONSTITUTION",  "Business Constitution",      "VARCHAR", "Employment", 110),
        _fld("LOS_EMP_VINTAGE_MONTHS","Business Vintage (Months)",  "INTEGER", "Employment", 120),
        _fld("LOS_EMP_TURNOVER",      "Annual Turnover",            "NUMERIC", "Employment", 130),
        _fld("LOS_EMP_PROFIT",        "Annual Profit",              "NUMERIC", "Employment", 140),
        _fld("LOS_EMP_GST",           "GST Number",                 "VARCHAR", "Employment", 150),

        # ── Financial ─────────────────────────────────────────────────────────
        _fld("LOS_FIN_MONTHLY_INC",   "Monthly Income",             "NUMERIC", "Financial",  10, req=True),
        _fld("LOS_FIN_OTHER_INC",     "Other Income",               "NUMERIC", "Financial",  20),
        _fld("LOS_FIN_EXPENSES",      "Monthly Expenses",           "NUMERIC", "Financial",  30),
        _fld("LOS_FIN_EXISTING_EMI",  "Existing EMI",               "NUMERIC", "Financial",  40),
        _fld("LOS_FIN_CC_OUTSTANDING","Credit Card Outstanding",    "NUMERIC", "Financial",  50),
        _fld("LOS_FIN_OTHER_LIAB",    "Other Liabilities",          "NUMERIC", "Financial",  60),
        _fld("LOS_FIN_BANK_NAME",     "Bank Name",                  "VARCHAR", "Financial",  70),
        _fld("LOS_FIN_ACC_TYPE",      "Account Type",               "VARCHAR", "Financial",  80),
        _fld("LOS_FIN_AVG_BALANCE",   "Average Bank Balance",       "NUMERIC", "Financial",  90),
        _fld("LOS_FIN_ITR_FILED",     "ITR Filed",                  "BOOLEAN", "Financial", 100),
        _fld("LOS_FIN_CIBIL",         "CIBIL Score",                "INTEGER", "Financial", 110),
        _fld("LOS_FIN_DTI",           "DTI Ratio",                  "NUMERIC", "Financial", 120),
        _fld("LOS_FIN_FOIR",          "FOIR Ratio",                 "NUMERIC", "Financial", 130),
        _fld("LOS_FIN_ELIGIBLE_EMI",  "Net Eligible EMI",           "NUMERIC", "Financial", 140),
        _fld("LOS_FIN_ASSESSED_ON",   "Assessed On",                "DATE",    "Financial", 150),

        # ── Loan Application ──────────────────────────────────────────────────
        _fld("LOS_APP_NO",            "Application Number",         "VARCHAR", "Loan Application",  10, req=True),
        _fld("LOS_APP_DATE",          "Application Date",           "DATE",    "Loan Application",  20, req=True),
        _fld("LOS_APP_CHANNEL",       "Application Channel",        "VARCHAR", "Loan Application",  30, req=True),
        _fld("LOS_APP_SOURCED_TYPE",  "Sourced By Type",            "VARCHAR", "Loan Application",  40),
        _fld("LOS_APP_REQ_AMOUNT",    "Requested Amount",           "NUMERIC", "Loan Application",  50, req=True),
        _fld("LOS_APP_REQ_TENURE",    "Requested Tenure (Months)",  "INTEGER", "Loan Application",  60, req=True),
        _fld("LOS_APP_REQ_ROI",       "Requested ROI (%)",          "NUMERIC", "Loan Application",  70),
        _fld("LOS_APP_EMI_EXPECTED",  "Expected EMI",               "NUMERIC", "Loan Application",  80),
        _fld("LOS_APP_CURRENCY",      "Currency Code",              "VARCHAR", "Loan Application",  90),
        _fld("LOS_APP_STATUS",        "Application Status",         "VARCHAR", "Loan Application", 100),
        _fld("LOS_APP_STAGE",         "Stage Code",                 "VARCHAR", "Loan Application", 110),
        _fld("LOS_APP_PRIORITY",      "Priority",                   "VARCHAR", "Loan Application", 120),
        _fld("LOS_APP_REMARKS",       "Remarks",                    "TEXT",    "Loan Application", 130),

        # ── Collateral ────────────────────────────────────────────────────────
        _fld("LOS_COL_TYPE",          "Collateral Type",            "VARCHAR", "Collateral",  10, req=True),
        _fld("LOS_COL_SUBTYPE",       "Collateral Sub-Type",        "VARCHAR", "Collateral",  20),
        _fld("LOS_COL_DESC",          "Description",                "TEXT",    "Collateral",  30),
        _fld("LOS_COL_EST_VALUE",     "Estimated Value",            "NUMERIC", "Collateral",  40),
        _fld("LOS_COL_DIST_VALUE",    "Distress Value",             "NUMERIC", "Collateral",  50),
        _fld("LOS_COL_VAL_DATE",      "Valuation Date",             "DATE",    "Collateral",  60),
        _fld("LOS_COL_LTV",           "LTV Percent",                "NUMERIC", "Collateral",  70),
        _fld("LOS_COL_ENCUMBRANCE",   "Encumbrance Flag",           "BOOLEAN", "Collateral",  80),
        _fld("LOS_COL_INSURANCE",     "Insurance Flag",             "BOOLEAN", "Collateral",  90),
        _fld("LOS_COL_STATUS",        "Collateral Status",          "VARCHAR", "Collateral", 100),

        # ── Property ──────────────────────────────────────────────────────────
        _fld("LOS_PROP_TYPE",         "Property Type",              "VARCHAR", "Property",   10, req=True),
        _fld("LOS_PROP_USAGE",        "Property Usage",             "VARCHAR", "Property",   20),
        _fld("LOS_PROP_STAGE",        "Purchase Stage",             "VARCHAR", "Property",   30),
        _fld("LOS_PROP_BUILDER",      "Builder / Seller Name",      "VARCHAR", "Property",   40),
        _fld("LOS_PROP_PROJECT",      "Project Name",               "VARCHAR", "Property",   50),
        _fld("LOS_PROP_PLOT_SQFT",    "Plot Area (sqft)",           "NUMERIC", "Property",   60),
        _fld("LOS_PROP_BUILT_SQFT",   "Built-up Area (sqft)",       "NUMERIC", "Property",   70),
        _fld("LOS_PROP_CARPET_SQFT",  "Carpet Area (sqft)",         "NUMERIC", "Property",   80),
        _fld("LOS_PROP_MKT_VALUE",    "Market Value",               "NUMERIC", "Property",   90),
        _fld("LOS_PROP_AGMT_VALUE",   "Agreement Value",            "NUMERIC", "Property",  100),
        _fld("LOS_PROP_REG_VALUE",    "Registration Value",         "NUMERIC", "Property",  110),
        _fld("LOS_PROP_AGE_YRS",      "Property Age (Years)",       "INTEGER", "Property",  120),
        _fld("LOS_PROP_TITLE_CLEAR",  "Title Clear",                "BOOLEAN", "Property",  130),
        _fld("LOS_PROP_LEGAL_CLEAR",  "Legal Clear",                "BOOLEAN", "Property",  140),
        _fld("LOS_PROP_TECH_CLEAR",   "Technical Clear",            "BOOLEAN", "Property",  150),

        # ── Vehicle ───────────────────────────────────────────────────────────
        _fld("LOS_VEH_TYPE",          "Vehicle Type",               "VARCHAR", "Vehicle",   10, req=True),
        _fld("LOS_VEH_CONDITION",     "Condition",                  "VARCHAR", "Vehicle",   20, req=True),
        _fld("LOS_VEH_MAKER",         "Manufacturer",               "VARCHAR", "Vehicle",   30, req=True),
        _fld("LOS_VEH_MODEL",         "Model",                      "VARCHAR", "Vehicle",   40, req=True),
        _fld("LOS_VEH_VARIANT",       "Variant",                    "VARCHAR", "Vehicle",   50),
        _fld("LOS_VEH_EX_PRICE",      "Ex-Showroom Price",          "NUMERIC", "Vehicle",   60),
        _fld("LOS_VEH_ON_ROAD",       "On-Road Price",              "NUMERIC", "Vehicle",   70),
        _fld("LOS_VEH_REG_NO",        "Registration Number",        "VARCHAR", "Vehicle",   80),
        _fld("LOS_VEH_ENGINE_NO",     "Engine Number",              "VARCHAR", "Vehicle",   90),
        _fld("LOS_VEH_CHASSIS_NO",    "Chassis Number",             "VARCHAR", "Vehicle",  100),
        _fld("LOS_VEH_MFG_YEAR",      "Manufacture Year",           "INTEGER", "Vehicle",  110),
        _fld("LOS_VEH_DEALER",        "Dealer Name",                "VARCHAR", "Vehicle",  120),
        _fld("LOS_VEH_INVOICE_NO",    "Invoice Number",             "VARCHAR", "Vehicle",  130),
        _fld("LOS_VEH_INVOICE_DATE",  "Invoice Date",               "DATE",    "Vehicle",  140),

        # ── Business ──────────────────────────────────────────────────────────
        _fld("LOS_BIZ_CONSTITUTION",  "Constitution Type",          "VARCHAR", "Business",  10, req=True),
        _fld("LOS_BIZ_INDUSTRY",      "Industry Type",              "VARCHAR", "Business",  20),
        _fld("LOS_BIZ_ACTIVITY",      "Business Activity",          "VARCHAR", "Business",  30),
        _fld("LOS_BIZ_START_DATE",    "Business Start Date",        "DATE",    "Business",  40),
        _fld("LOS_BIZ_UDYAM",         "Udyam Registration No.",     "VARCHAR", "Business",  50),
        _fld("LOS_BIZ_GST",           "GST Number",                 "VARCHAR", "Business",  60),
        _fld("LOS_BIZ_TURNOVER",      "Annual Turnover",            "NUMERIC", "Business",  70),
        _fld("LOS_BIZ_NET_PROFIT",    "Net Profit",                 "NUMERIC", "Business",  80),
        _fld("LOS_BIZ_EXISTING_LOANS","Existing Business Loans",    "NUMERIC", "Business",  90),
        _fld("LOS_BIZ_WC_CYCLE",      "Working Capital Cycle (Days)","INTEGER","Business", 100),
        _fld("LOS_BIZ_STOCK",         "Stock Value",                "NUMERIC", "Business", 110),
        _fld("LOS_BIZ_DEBTOR",        "Debtor Value",               "NUMERIC", "Business", 120),
        _fld("LOS_BIZ_CREDITOR",      "Creditor Value",             "NUMERIC", "Business", 130),
        _fld("LOS_BIZ_LOAN_END_USE",  "Loan End Use",               "TEXT",    "Business", 140),

        # ── Credit Assessment ─────────────────────────────────────────────────
        _fld("LOS_CRED_BUREAU",       "Bureau Name",                "VARCHAR", "Credit Assessment",  10),
        _fld("LOS_CRED_SCORE",        "Bureau Score",               "INTEGER", "Credit Assessment",  20),
        _fld("LOS_CRED_BAND",         "Score Band",                 "VARCHAR", "Credit Assessment",  30),
        _fld("LOS_CRED_REPAY_HIST",   "Repayment History",          "VARCHAR", "Credit Assessment",  40),
        _fld("LOS_CRED_OVERDUE",      "Overdue Amount",             "NUMERIC", "Credit Assessment",  50),
        _fld("LOS_CRED_WRITEOFF",     "Write-off Flag",             "BOOLEAN", "Credit Assessment",  60),
        _fld("LOS_CRED_SUIT",         "Suit Filed Flag",            "BOOLEAN", "Credit Assessment",  70),
        _fld("LOS_CRED_RPT_DATE",     "CIBIL Report Date",          "DATE",    "Credit Assessment",  80),
        _fld("LOS_CRED_INT_SCORE",    "Internal Score",             "NUMERIC", "Credit Assessment",  90),
        _fld("LOS_CRED_RISK_GRADE",   "Final Risk Grade",           "VARCHAR", "Credit Assessment", 100),
        _fld("LOS_CRED_RECOMMEND",    "Recommendation",             "VARCHAR", "Credit Assessment", 110),

        # ── Loan Sanction ─────────────────────────────────────────────────────
        _fld("LOS_SANC_NO",           "Sanction Number",            "VARCHAR", "Loan Sanction",  10, req=True),
        _fld("LOS_SANC_DATE",         "Sanction Date",              "DATE",    "Loan Sanction",  20, req=True),
        _fld("LOS_SANC_AMOUNT",       "Sanctioned Amount",          "NUMERIC", "Loan Sanction",  30, req=True),
        _fld("LOS_SANC_TENURE",       "Sanctioned Tenure (Months)", "INTEGER", "Loan Sanction",  40, req=True),
        _fld("LOS_SANC_ROI",          "Sanction ROI (%)",           "NUMERIC", "Loan Sanction",  50, req=True),
        _fld("LOS_SANC_FREQ",         "Repayment Frequency",        "VARCHAR", "Loan Sanction",  60, req=True),
        _fld("LOS_SANC_MORATORIUM",   "Moratorium (Months)",        "INTEGER", "Loan Sanction",  70),
        _fld("LOS_SANC_CONDITIONS",   "Sanction Conditions",        "TEXT",    "Loan Sanction",  80),
        _fld("LOS_SANC_STATUS",       "Sanction Status",            "VARCHAR", "Loan Sanction",  90, req=True),

        # ── Disbursement ──────────────────────────────────────────────────────
        _fld("LOS_DISB_DATE",         "Disbursement Date",          "DATE",    "Disbursement",  10, req=True),
        _fld("LOS_DISB_AMOUNT",       "Disbursement Amount",        "NUMERIC", "Disbursement",  20, req=True),
        _fld("LOS_DISB_MODE",         "Disbursement Mode",          "VARCHAR", "Disbursement",  30, req=True),
        _fld("LOS_DISB_BENEF_NAME",   "Beneficiary Name",           "VARCHAR", "Disbursement",  40),
        _fld("LOS_DISB_ACC_NO",       "Beneficiary Account No.",    "VARCHAR", "Disbursement",  50),
        _fld("LOS_DISB_BANK",         "Beneficiary Bank Name",      "VARCHAR", "Disbursement",  60),
        _fld("LOS_DISB_UTR",          "UTR Number",                 "VARCHAR", "Disbursement",  70),
        _fld("LOS_DISB_STATUS",       "Disbursement Status",        "VARCHAR", "Disbursement",  80, req=True),
    ]

    for f in fields:
        db.add(f)
    await db.commit()

    cats: dict[str, int] = {}
    for f in fields:
        cats[f.category] = cats.get(f.category, 0) + 1

    return {
        "ok": True,
        "deleted": deleted,
        "inserted": len(fields),
        "by_category": cats,
        "message": f"LOS field library seeded: {len(fields)} fields across {len(cats)} categories.",
    }
