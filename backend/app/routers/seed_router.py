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


# ─────────────────────────────────────────────────────────────────────────────
# Budget DB Designer Tables Seed
# ─────────────────────────────────────────────────────────────────────────────

# Column tuple: (field_code, sql_type, not_null, default_value_sql)
# Standard columns (id, tenant_id, entity_id, branch_id, is_active,
# created_at, updated_at, created_by, updated_by) are added automatically.

_BUDGET_DB_TABLES = [

    # ── 1. Budget Estimates ───────────────────────────────────────────────────
    {
        "name": "tb_budget_estimates",
        "cols": [
            ("estimate_number",         "VARCHAR(50)",              True,  None),
            ("financial_year_id",       "INTEGER",                  True,  None),
            ("department_id",           "INTEGER",                  True,  None),
            ("office_id",               "INTEGER",                  True,  None),
            ("account_head_id",         "INTEGER",                  True,  None),
            ("program_category_id",     "INTEGER",                  False, None),
            ("demand_number",           "VARCHAR(20)",              False, None),
            ("previous_year_actual",    "NUMERIC(18,2)",            False, "0"),
            ("current_year_sanctioned", "NUMERIC(18,2)",            False, "0"),
            ("proposed_estimate",       "NUMERIC(18,2)",            True,  None),
            ("justification",           "TEXT",                     False, None),
            ("supporting_doc_ref",      "VARCHAR(255)",             False, None),
            ("submission_status",       "VARCHAR(20)",              True,  "'DRAFT'"),
            ("submitted_at",            "TIMESTAMP WITH TIME ZONE", False, None),
            ("approved_at",             "TIMESTAMP WITH TIME ZONE", False, None),
            ("approved_by",             "INTEGER",                  False, None),
            ("workflow_remarks",        "TEXT",                     False, None),
            ("is_locked",               "BOOLEAN",                  True,  "FALSE"),
            ("version_number",          "INTEGER",                  True,  "1"),
        ],
        "fks": [
            ("financial_year_id",   "financial_years",    "id"),
            ("department_id",       "departments",         "id"),
            ("office_id",           "offices",             "id"),
            ("account_head_id",     "master_account_heads",       "id"),
            ("program_category_id", "master_program_categories",  "id"),
        ],
        "idx": ["financial_year_id", "department_id", "office_id", "account_head_id", "submission_status"],
        "unique": ["estimate_number"],
    },

    # ── 2. Budget Allocations ─────────────────────────────────────────────────
    {
        "name": "tb_budget_allocations",
        "cols": [
            ("allocation_number",       "VARCHAR(50)",              True,  None),
            ("financial_year_id",       "INTEGER",                  True,  None),
            ("source_authority",        "VARCHAR(100)",             True,  None),
            ("receiving_department_id", "INTEGER",                  True,  None),
            ("account_head_id",         "INTEGER",                  True,  None),
            ("total_allocation",        "NUMERIC(18,2)",            True,  None),
            ("allocation_date",         "DATE",                     False, "CURRENT_DATE"),
            ("release_tranche",         "VARCHAR(50)",              False, None),
            ("conditions",              "TEXT",                     False, None),
            ("utilization_rule",        "TEXT",                     False, None),
            ("freeze_flag",             "BOOLEAN",                  True,  "FALSE"),
            ("document_reference",      "VARCHAR(255)",             False, None),
            ("approval_status",         "VARCHAR(20)",              True,  "'DRAFT'"),
            ("approved_at",             "TIMESTAMP WITH TIME ZONE", False, None),
            ("approved_by",             "INTEGER",                  False, None),
            ("workflow_remarks",        "TEXT",                     False, None),
            ("is_locked",               "BOOLEAN",                  True,  "FALSE"),
            ("version_number",          "INTEGER",                  True,  "1"),
        ],
        "fks": [
            ("financial_year_id",       "financial_years", "id"),
            ("receiving_department_id", "departments",     "id"),
            ("account_head_id",         "master_account_heads",   "id"),
        ],
        "idx": ["financial_year_id", "receiving_department_id", "account_head_id", "approval_status"],
        "unique": ["allocation_number"],
    },

    # ── 3. Budget Distributions ───────────────────────────────────────────────
    {
        "name": "tb_budget_distributions",
        "cols": [
            ("distribution_number",      "VARCHAR(50)",              True,  None),
            ("parent_allocation_id",     "BIGINT",                   True,  None),
            ("receiving_office_id",      "INTEGER",                  True,  None),
            ("amount_distributed",       "NUMERIC(18,2)",            True,  None),
            ("distribution_percentage",  "NUMERIC(6,4)",             False, None),
            ("purpose",                  "TEXT",                     False, None),
            ("valid_from",               "DATE",                     False, None),
            ("valid_to",                 "DATE",                     False, None),
            ("budget_control_level",     "VARCHAR(50)",              False, None),
            ("remarks",                  "TEXT",                     False, None),
            ("approval_status",          "VARCHAR(20)",              True,  "'DRAFT'"),
            ("approved_at",              "TIMESTAMP WITH TIME ZONE", False, None),
            ("approved_by",              "INTEGER",                  False, None),
            ("workflow_remarks",         "TEXT",                     False, None),
            ("is_locked",                "BOOLEAN",                  True,  "FALSE"),
        ],
        "fks": [
            ("parent_allocation_id", "tb_budget_allocations", "id"),
            ("receiving_office_id",  "offices",               "id"),
        ],
        "idx": ["parent_allocation_id", "receiving_office_id", "approval_status"],
        "unique": ["distribution_number"],
    },

    # ── 4. Budget Re-appropriations ───────────────────────────────────────────
    {
        "name": "tb_budget_reappropriations",
        "cols": [
            ("proposal_number",      "VARCHAR(50)",              True,  None),
            ("financial_year_id",    "INTEGER",                  True,  None),
            ("from_account_head_id", "INTEGER",                  True,  None),
            ("to_account_head_id",   "INTEGER",                  True,  None),
            ("from_office_id",       "INTEGER",                  True,  None),
            ("to_office_id",         "INTEGER",                  True,  None),
            ("available_balance",    "NUMERIC(18,2)",            True,  None),
            ("amount_proposed",      "NUMERIC(18,2)",            True,  None),
            ("reason",               "TEXT",                     False, None),
            ("rule_reference",       "VARCHAR(100)",             False, None),
            ("impact_note",          "TEXT",                     False, None),
            ("approval_status",      "VARCHAR(20)",              True,  "'DRAFT'"),
            ("approved_at",          "TIMESTAMP WITH TIME ZONE", False, None),
            ("workflow_remarks",     "TEXT",                     False, None),
            ("is_locked",            "BOOLEAN",                  True,  "FALSE"),
        ],
        "fks": [
            ("financial_year_id",    "financial_years", "id"),
            ("from_account_head_id", "master_account_heads",   "id"),
            ("to_account_head_id",   "master_account_heads",   "id"),
            ("from_office_id",       "offices",         "id"),
            ("to_office_id",         "offices",         "id"),
        ],
        "idx": ["financial_year_id", "from_account_head_id", "to_account_head_id", "approval_status"],
        "unique": ["proposal_number"],
    },

    # ── 5. Budget Surrenders ──────────────────────────────────────────────────
    {
        "name": "tb_budget_surrenders",
        "cols": [
            ("surrender_number",  "VARCHAR(50)",              True,  None),
            ("financial_year_id", "INTEGER",                  True,  None),
            ("account_head_id",   "INTEGER",                  True,  None),
            ("office_id",         "INTEGER",                  True,  None),
            ("available_balance", "NUMERIC(18,2)",            True,  None),
            ("amount_surrendered","NUMERIC(18,2)",            True,  None),
            ("reason",            "TEXT",                     False, None),
            ("surrender_date",    "DATE",                     False, "CURRENT_DATE"),
            ("supporting_note",   "TEXT",                     False, None),
            ("approval_status",   "VARCHAR(20)",              True,  "'DRAFT'"),
            ("approved_at",       "TIMESTAMP WITH TIME ZONE", False, None),
            ("approved_by",       "INTEGER",                  False, None),
            ("workflow_remarks",  "TEXT",                     False, None),
            ("is_locked",         "BOOLEAN",                  True,  "FALSE"),
        ],
        "fks": [
            ("financial_year_id", "financial_years", "id"),
            ("account_head_id",   "master_account_heads",   "id"),
            ("office_id",         "offices",         "id"),
        ],
        "idx": ["financial_year_id", "account_head_id", "office_id", "approval_status"],
        "unique": ["surrender_number"],
    },

    # ── 6. Budget Supplementary Requests ──────────────────────────────────────
    {
        "name": "tb_budget_supplementary_requests",
        "cols": [
            ("proposal_number",        "VARCHAR(50)",              True,  None),
            ("financial_year_id",      "INTEGER",                  True,  None),
            ("account_head_id",        "INTEGER",                  True,  None),
            ("department_id",          "INTEGER",                  True,  None),
            ("existing_provision",     "NUMERIC(18,2)",            True,  "0"),
            ("additional_requirement", "NUMERIC(18,2)",            True,  None),
            ("urgency_category",       "VARCHAR(20)",              True,  "'NORMAL'"),
            ("justification",          "TEXT",                     False, None),
            ("expected_utilization",   "NUMERIC(18,2)",            False, None),
            ("supporting_doc_ref",     "VARCHAR(255)",             False, None),
            ("approval_status",        "VARCHAR(20)",              True,  "'DRAFT'"),
            ("approved_at",            "TIMESTAMP WITH TIME ZONE", False, None),
            ("approved_by",            "INTEGER",                  False, None),
            ("workflow_remarks",       "TEXT",                     False, None),
            ("is_locked",              "BOOLEAN",                  True,  "FALSE"),
        ],
        "fks": [
            ("financial_year_id", "financial_years", "id"),
            ("account_head_id",   "master_account_heads",   "id"),
            ("department_id",     "departments",     "id"),
        ],
        "idx": ["financial_year_id", "account_head_id", "department_id", "approval_status"],
        "unique": ["proposal_number"],
    },

    # ── 7. Budget Control Rules ───────────────────────────────────────────────
    {
        "name": "tb_budget_control_rules",
        "cols": [
            ("rule_code",               "VARCHAR(30)",   True,  None),
            ("rule_name",               "VARCHAR(150)",  True,  None),
            ("applicable_module",       "VARCHAR(50)",   True,  None),
            ("account_head_scope_id",   "INTEGER",       False, None),
            ("office_scope_id",         "INTEGER",       False, None),
            ("transaction_type",        "VARCHAR(50)",   False, None),
            ("control_type",            "VARCHAR(20)",   True,  "'HARD_STOP'"),
            ("warning_threshold_pct",   "NUMERIC(5,2)",  False, None),
            ("hard_stop_threshold_pct", "NUMERIC(5,2)",  False, "100.00"),
            ("effective_date",          "DATE",          True,  "CURRENT_DATE"),
            ("expiry_date",             "DATE",          False, None),
            ("override_role",           "VARCHAR(100)",  False, None),
        ],
        "fks": [
            ("account_head_scope_id", "master_account_heads", "id"),
            ("office_scope_id",       "offices",       "id"),
        ],
        "idx": ["applicable_module", "account_head_scope_id"],
        "unique": ["rule_code"],
    },

    # ── 8. Budget Freeze Periods ──────────────────────────────────────────────
    {
        "name": "tb_budget_freeze_periods",
        "cols": [
            ("freeze_request_number", "VARCHAR(50)",              True,  None),
            ("financial_year_id",     "INTEGER",                  True,  None),
            ("period_label",          "VARCHAR(30)",              True,  None),
            ("period_start",          "DATE",                     True,  None),
            ("period_end",            "DATE",                     True,  None),
            ("module_scope",          "VARCHAR(50)",              True,  "'ALL'"),
            ("office_scope_id",       "INTEGER",                  False, None),
            ("freeze_type",           "VARCHAR(30)",              True,  "'FULL_FREEZE'"),
            ("freeze_reason",         "TEXT",                     False, None),
            ("allowed_exceptions",    "TEXT",                     False, None),
            ("approved_by_id",        "INTEGER",                  False, None),
            ("effective_timestamp",   "TIMESTAMP WITH TIME ZONE", False, None),
            ("unfreeze_rule",         "TEXT",                     False, None),
        ],
        "fks": [
            ("financial_year_id", "financial_years", "id"),
            ("office_scope_id",   "offices",         "id"),
        ],
        "idx": ["financial_year_id", "module_scope"],
        "unique": ["freeze_request_number"],
    },

    # ── 9. Budget Balance Snapshots (live ledger) ─────────────────────────────
    {
        "name": "tb_budget_balance_snapshots",
        "cols": [
            ("financial_year_id",     "INTEGER",       True,  None),
            ("account_head_id",       "INTEGER",       True,  None),
            ("office_id",             "INTEGER",       True,  None),
            ("department_id",         "INTEGER",       True,  None),
            ("opening_provision",     "NUMERIC(18,2)", True,  "0"),
            ("total_allocation",      "NUMERIC(18,2)", True,  "0"),
            ("total_distribution",    "NUMERIC(18,2)", True,  "0"),
            ("supplementary_addition","NUMERIC(18,2)", True,  "0"),
            ("reappropriation_in",    "NUMERIC(18,2)", True,  "0"),
            ("reappropriation_out",   "NUMERIC(18,2)", True,  "0"),
            ("surrendered_amount",    "NUMERIC(18,2)", True,  "0"),
            ("committed_amount",      "NUMERIC(18,2)", True,  "0"),
            ("expenditure_amount",    "NUMERIC(18,2)", True,  "0"),
            ("last_updated_at",       "TIMESTAMP WITH TIME ZONE", True, "NOW()"),
            ("snapshot_timestamp",    "TIMESTAMP WITH TIME ZONE", True, "NOW()"),
        ],
        "computed": [
            (
                "available_balance",
                "NUMERIC(18,2)",
                "total_allocation + supplementary_addition + reappropriation_in"
                " - reappropriation_out - surrendered_amount - committed_amount - expenditure_amount",
            ),
        ],
        "fks": [
            ("financial_year_id", "financial_years", "id"),
            ("account_head_id",   "master_account_heads",   "id"),
            ("office_id",         "offices",         "id"),
            ("department_id",     "departments",     "id"),
        ],
        "idx": [],
        "unique_together": ["financial_year_id", "account_head_id", "office_id"],
        "include_is_active": False,
    },
]


# ─────────────────────────────────────────────────────────────────────────────
# Budget Custom Masters Seed  (account heads + program categories)
# These were formerly built-in master tables; they are now standard custom
# masters (master_<code>) so they live under the Custom Masters block and are
# managed like any other custom master.
# ─────────────────────────────────────────────────────────────────────────────

# head_type is a Code Master dropdown sourced from code sub-group id 1.
_HEAD_TYPE_CODE_GROUP_ID = 1
_BUDGET_CUSTOM_MASTERS = [
    {
        "master_code": "account_heads",
        "master_name": "Account Heads",
        "table_name":  "master_account_heads",
        "description": "Major, minor, sub, and object heads of account for budget classification.",
        "module_code": "BUDGET",
        "columns": [
            # (column_code, label, type, is_required, code_group_id, is_fk)
            #   code_group_id → for CODE_MASTER columns, the /code-master/by-group/<id> sub-group
            ("head_type",      "Head Type",      "CODE_MASTER", False, _HEAD_TYPE_CODE_GROUP_ID, False),
            ("demand_number",  "Demand Number",  "TEXT",        False, None,                     False),
            ("parent_head_id", "Parent Head",    "INTEGER",     False, None,                     True),
        ],
    },
    {
        "master_code": "program_categories",
        "master_name": "Program Categories",
        "table_name":  "master_program_categories",
        "description": "Revenue, capital, development and other budget program categories.",
        "module_code": "BUDGET",
        "columns": [],
    },
    # ── Additional budget custom masters (plan §0 / §0.2) ──────────────────────
    {
        "master_code": "object_heads",
        "master_name": "Object Heads",
        "table_name":  "master_object_heads",
        "description": "Object of expenditure / economic classification (Salaries, Wages, Travel, Grants…).",
        "module_code": "BUDGET",
        "columns": [("object_class", "Object Class (REVENUE/CAPITAL)", "TEXT", False, None, False)],
    },
    {
        "master_code": "fund_sources",
        "master_name": "Fund Sources",
        "table_name":  "master_fund_sources",
        "description": "Source authority / funding source for allocations (State Fund, Central Share…).",
        "module_code": "BUDGET",
        "columns": [],
    },
    {
        "master_code": "authority_levels",
        "master_name": "Authority Levels",
        "table_name":  "master_authority_levels",
        "description": "Financial delegation amount slabs → drives approval matrix routing.",
        "module_code": "BUDGET",
        "columns": [
            ("min_amount",    "Min Amount",    "DECIMAL", False, None, False),
            ("max_amount",    "Max Amount",    "DECIMAL", False, None, False),
            ("approver_role", "Approver Role", "TEXT",    False, None, False),
            ("rank",          "Rank",          "INTEGER", False, None, False),
        ],
    },
    {
        "master_code": "periods",
        "master_name": "Periods",
        "table_name":  "master_periods",
        "description": "Months/quarters for freeze, period-close and phased release.",
        "module_code": "BUDGET",
        "columns": [
            ("period_type",       "Period Type",   "TEXT",    False, None, False),
            ("financial_year_id", "Financial Year","INTEGER", False, None, False),
            ("period_start",      "Period Start",  "DATE",    False, None, False),
            ("period_end",        "Period End",    "DATE",    False, None, False),
        ],
    },
    {
        "master_code": "release_types",
        "master_name": "Release / Allotment Types",
        "table_name":  "master_release_types",
        "description": "Initial / additional / revised / withdrawal — drives allotment accounting treatment.",
        "module_code": "BUDGET",
        "columns": [],
    },
    {
        "master_code": "reasons",
        "master_name": "Reasons",
        "table_name":  "master_reasons",
        "description": "Standardized reasons for re-appropriation / surrender / override (audit).",
        "module_code": "BUDGET",
        "columns": [("reason_context", "Applies To", "TEXT", False, None, False)],
    },
    {
        "master_code": "override_types",
        "master_name": "Override Types",
        "table_name":  "master_override_types",
        "description": "Warning-override / temporary-release / emergency-route for budget control override.",
        "module_code": "BUDGET",
        "columns": [],
    },
]


async def _ensure_budget_custom_masters(db: AsyncSession) -> list[str]:
    """Idempotently create the account-head / program-category custom masters
    (cfg_custom_masters + cfg_custom_master_columns + master_<code> table).
    Returns the list of master_codes that were newly created."""
    import json

    created: list[str] = []
    for spec in _BUDGET_CUSTOM_MASTERS:
        code       = spec["master_code"]
        table_name = spec["table_name"]

        already = (await db.execute(text(
            "SELECT 1 FROM cfg_custom_masters WHERE master_code = :c"
        ), {"c": code})).scalar()
        if already:
            continue

        # 1. Physical table — mirrors custom_master_router.create_master DDL
        await db.execute(text(f"""
            CREATE TABLE IF NOT EXISTS {table_name} (
                id          SERIAL PRIMARY KEY,
                code        VARCHAR(50)  UNIQUE NOT NULL,
                name        VARCHAR(200) NOT NULL,
                description TEXT,
                is_active   BOOLEAN DEFAULT TRUE,
                created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                tenant_id   INTEGER,
                entity_id   INTEGER,
                branch_id   INTEGER,
                created_by  INTEGER,
                updated_by  INTEGER,
                updated_at  TIMESTAMP WITH TIME ZONE
            )
        """))

        # 2. Registry row
        await db.execute(text("""
            INSERT INTO cfg_custom_masters (master_code, master_name, table_name, description, module_code, is_active)
            VALUES (:code, :name, :table, :desc, :mod, TRUE)
        """), {"code": code, "name": spec["master_name"], "table": table_name,
               "desc": spec["description"], "mod": spec["module_code"]})

        # 3. Extra columns
        for idx, (col_code, label, ctype, req, code_group_id, is_fk) in enumerate(spec["columns"]):
            base = {"SELECT": "VARCHAR(100)", "TEXT": "VARCHAR(500)",
                    "INTEGER": "INTEGER", "CODE_MASTER": "VARCHAR(100)",
                    "DECIMAL": "NUMERIC(18,2)", "DATE": "DATE", "BOOLEAN": "BOOLEAN"}[ctype]
            await db.execute(text(
                f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS {col_code} {base}"
            ))
            if is_fk:
                fk_name = f"fk_{table_name}_{col_code}"
                try:
                    await db.execute(text(
                        f"ALTER TABLE {table_name} ADD CONSTRAINT {fk_name} "
                        f"FOREIGN KEY ({col_code}) REFERENCES {table_name}(id) ON DELETE SET NULL"
                    ))
                except Exception:
                    pass  # constraint may already exist
            # For CODE_MASTER columns, select_options stores the code sub-group id
            # consumed by /code-master/by-group/<id> in the record form.
            select_options = str(code_group_id) if ctype == "CODE_MASTER" and code_group_id else None
            await db.execute(text("""
                INSERT INTO cfg_custom_master_columns
                    (master_code, column_code, column_label, column_type, is_required,
                     select_options, order_index, is_foreign_key, fk_ref_table, fk_ref_column)
                VALUES (:mc, :cc, :cl, :ct, :req, :opts, :idx, :fk, :fkt, :fkc)
            """), {"mc": code, "cc": col_code, "cl": label, "ct": ctype, "req": req,
                   "opts": select_options, "idx": idx, "fk": is_fk,
                   "fkt": table_name if is_fk else None, "fkc": "id" if is_fk else None})

        created.append(code)

    await db.commit()
    return created


@router.post("/budget-masters")
async def seed_budget_masters(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Create the Account Heads + Program Categories custom masters (idempotent).
    Run this before /budget-db-tables so the FK targets exist."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    created = await _ensure_budget_custom_masters(db)
    return {
        "ok": True,
        "created": created,
        "message": (
            f"{len(created)} budget master(s) created: {', '.join(created)}"
            if created else "Budget masters already exist — nothing to do."
        ),
    }


# ── Item Master (custom-master norm) — item_category, uom, item_master ────────
# Maps the requested item_master DDL onto the platform's custom-master convention:
#   item_id → id, item_code → code, item_name → name, item_description → description,
#   is_active → is_active (all built into every custom master); the rest become extra columns.
_ITEM_CUSTOM_MASTERS = [
    {"master_code": "item_category", "master_name": "Item Category", "table_name": "master_item_category",
     "description": "Procurement / inventory item categories.", "module_code": "PROCUREMENT", "columns": []},
    {"master_code": "uom", "master_name": "Unit of Measure", "table_name": "master_uom",
     "description": "Units of measure (Nos, Kg, Litre, Metre…).", "module_code": "PROCUREMENT", "columns": []},
    {"master_code": "item_master", "master_name": "Item Master", "table_name": "master_item_master",
     "description": "Master list of goods/services with category, UoM, HSN/SAC and specifications.",
     "module_code": "PROCUREMENT",
     "columns": [
         # (column_code, label, type, is_required, default_value, fk_ref_table)
         ("category_id",             "Category",                "INTEGER", False, None,   "master_item_category"),
         ("uom_id",                  "Unit of Measure",         "INTEGER", False, None,   "master_uom"),
         ("item_type",               "Item Type",               "TEXT",    True,  "ITEM", None),
         ("hsn_sac_code",            "HSN / SAC Code",          "TEXT",    False, None,   None),
         ("technical_specification", "Technical Specification",  "TEXT",    False, None,   None),
         ("brand_name",              "Brand Name",              "TEXT",    False, None,   None),
         ("model_no",                "Model No",                "TEXT",    False, None,   None),
         ("inspection_required",     "Inspection Required",     "BOOLEAN", False, "true", None),
         ("is_inventory_item",       "Inventory Item",          "BOOLEAN", False, "true", None),
     ]},
]

_ITEM_DDL_TYPE = {"TEXT": "TEXT", "VARCHAR": "VARCHAR(200)", "INTEGER": "INTEGER",
                  "DECIMAL": "NUMERIC(18,2)", "DATE": "DATE", "BOOLEAN": "BOOLEAN",
                  "CODE_MASTER": "VARCHAR(100)", "SELECT": "VARCHAR(100)"}


def _item_default_sql(ctype: str, default) -> str:
    if default is None:
        return ""
    if ctype == "BOOLEAN":
        return " DEFAULT " + ("TRUE" if str(default).lower() in ("true", "1", "t", "yes") else "FALSE")
    return " DEFAULT '" + str(default).replace("'", "''") + "'"


async def _ensure_item_master_custom_masters(db: AsyncSession) -> list[str]:
    """Idempotently create item_category, uom, and item_master custom masters
    (cfg_custom_masters + cfg_custom_master_columns + master_<code> table), with
    cross-master FK columns (category_id → master_item_category, uom_id → master_uom).
    Returns the master_codes newly created. item_category/uom are created first so
    item_master's FK targets exist."""
    created: list[str] = []
    for spec in _ITEM_CUSTOM_MASTERS:
        code       = spec["master_code"]
        table_name = spec["table_name"]

        already = (await db.execute(text(
            "SELECT 1 FROM cfg_custom_masters WHERE master_code = :c"
        ), {"c": code})).scalar()
        if already:
            continue

        # 1. Physical table — standard custom-master shape (id/code/name/description/is_active + sys cols)
        await db.execute(text(f"""
            CREATE TABLE IF NOT EXISTS {table_name} (
                id          SERIAL PRIMARY KEY,
                code        VARCHAR(50)  UNIQUE NOT NULL,
                name        VARCHAR(200) NOT NULL,
                description TEXT,
                is_active   BOOLEAN DEFAULT TRUE,
                created_at  TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
                tenant_id   INTEGER,
                entity_id   INTEGER,
                branch_id   INTEGER,
                created_by  INTEGER,
                updated_by  INTEGER,
                updated_at  TIMESTAMP WITH TIME ZONE
            )
        """))

        # 2. Registry row
        await db.execute(text("""
            INSERT INTO cfg_custom_masters (master_code, master_name, table_name, description, module_code, is_active)
            VALUES (:code, :name, :table, :desc, :mod, TRUE)
        """), {"code": code, "name": spec["master_name"], "table": table_name,
               "desc": spec["description"], "mod": spec["module_code"]})

        # 3. Extra columns
        for idx, (col_code, label, ctype, req, default, fk_ref_table) in enumerate(spec["columns"]):
            ddl = _ITEM_DDL_TYPE[ctype]
            await db.execute(text(
                f"ALTER TABLE {table_name} ADD COLUMN IF NOT EXISTS {col_code} {ddl}{_item_default_sql(ctype, default)}"
            ))
            if fk_ref_table:
                fk_name = f"fk_{table_name}_{col_code}"
                try:
                    await db.execute(text(
                        f"ALTER TABLE {table_name} ADD CONSTRAINT {fk_name} "
                        f"FOREIGN KEY ({col_code}) REFERENCES {fk_ref_table}(id) ON DELETE SET NULL"
                    ))
                except Exception:
                    pass  # constraint may already exist
            await db.execute(text("""
                INSERT INTO cfg_custom_master_columns
                    (master_code, column_code, column_label, column_type, is_required,
                     default_value, select_options, order_index, is_foreign_key, fk_ref_table, fk_ref_column)
                VALUES (:mc, :cc, :cl, :ct, :req, :dv, :opts, :idx, :fk, :fkt, :fkc)
            """), {"mc": code, "cc": col_code, "cl": label, "ct": ctype, "req": req,
                   "dv": (str(default) if default is not None else None), "opts": None, "idx": idx,
                   "fk": bool(fk_ref_table), "fkt": fk_ref_table, "fkc": "id" if fk_ref_table else None})

        created.append(code)

    await db.commit()
    return created


@router.post("/item-master")
async def seed_item_master(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """Create the Item Master (+ Item Category, UoM) custom masters, following the
    custom-master norm. Idempotent — safe to re-run."""
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")
    created = await _ensure_item_master_custom_masters(db)
    return {
        "ok": True,
        "created": created,
        "message": (
            f"{len(created)} master(s) created: {', '.join(created)}"
            if created else "Item Master (and Item Category / UoM) already exist — nothing to do."
        ),
    }


@router.post("/budget-db-tables")
async def seed_budget_db_tables(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Create all 9 Budget module transaction tables in DB Designer format (tb_ prefix).
    Idempotent — existing tables are skipped.
    The account-head / program-category masters are custom masters
    (master_account_heads, master_program_categories) — seed them first via
    POST /admin/seed/budget-masters so the FK targets exist.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    # Ensure the account-head / program-category custom masters exist first —
    # the budget tables FK to master_account_heads / master_program_categories.
    masters_created = await _ensure_budget_custom_masters(db)

    created = []
    skipped = []
    failed  = []

    COMMON_COLS_BEFORE = [
        "id BIGSERIAL PRIMARY KEY",
        "tenant_id INTEGER",
        "entity_id INTEGER",
        "branch_id INTEGER",
    ]
    COMMON_COLS_AFTER = [
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
        "updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
        "created_by INTEGER",
        "updated_by INTEGER",
    ]

    for tdef in _BUDGET_DB_TABLES:
        tname = tdef["name"]

        # idempotency check
        exists = (await db.execute(text(
            "SELECT 1 FROM information_schema.tables "
            "WHERE table_schema='public' AND table_name=:t"
        ), {"t": tname})).scalar()
        if exists:
            skipped.append(tname)
            continue

        col_defs = list(COMMON_COLS_BEFORE)

        if tdef.get("include_is_active", True):
            col_defs.append("is_active BOOLEAN DEFAULT TRUE")

        for (fname, ftype, not_null, default) in tdef.get("cols", []):
            null_clause    = " NOT NULL" if not_null else ""
            default_clause = f" DEFAULT {default}" if default else ""
            col_defs.append(f'  "{fname}" {ftype}{null_clause}{default_clause}')

        # computed (GENERATED ALWAYS AS … STORED)
        for (cname, ctype, expr) in tdef.get("computed", []):
            col_defs.append(
                f'  "{cname}" {ctype} GENERATED ALWAYS AS ({expr}) STORED'
            )

        col_defs.extend(COMMON_COLS_AFTER)

        # unique constraints
        for ucol in tdef.get("unique", []):
            col_defs.append(f'  CONSTRAINT "uq_{tname}_{ucol}" UNIQUE ("{ucol}")')

        # unique-together constraint
        if "unique_together" in tdef:
            uc_cols = ", ".join(f'"{c}"' for c in tdef["unique_together"])
            col_defs.append(f'  CONSTRAINT "uq_{tname}_combo" UNIQUE ({uc_cols})')

        # foreign keys
        for (col, ref_table, ref_col) in tdef.get("fks", []):
            cname = f"fk_{tname}_{col}"
            col_defs.append(
                f'  CONSTRAINT "{cname}" FOREIGN KEY ("{col}") '
                f'REFERENCES "{ref_table}"("{ref_col}") ON DELETE RESTRICT'
            )

        ddl = f'CREATE TABLE "{tname}" (\n  ' + ',\n  '.join(col_defs) + '\n)'
        try:
            await db.execute(text(ddl))
            await db.commit()
            created.append(tname)
        except Exception as e:
            await db.rollback()
            failed.append({"table": tname, "error": str(e)[:300]})
            continue

        # indexes
        for icol in tdef.get("idx", []):
            iname = f"idx_{tname}_{icol}"
            try:
                await db.execute(text(
                    f'CREATE INDEX IF NOT EXISTS "{iname}" ON "{tname}" ("{icol}")'
                ))
                await db.commit()
            except Exception:
                await db.rollback()

    return {
        "ok":      len(failed) == 0,
        "created": created,
        "skipped": skipped,
        "failed":  failed,
        "masters_created": masters_created,
        "message": (
            (f"Custom masters created: {', '.join(masters_created)}. " if masters_created else "")
            + f"{len(created)} table(s) created, {len(skipped)} already existed"
            + (f", {len(failed)} failed" if failed else "") + "."
        ),
    }


# ─────────────────────────────────────────────────────────────────────────────
# Budget Field Library Seed
# ─────────────────────────────────────────────────────────────────────────────

_BGT_OPTS: dict[str, list] = {
    "head_type": [
        {"value": "MAJOR",  "label": "Major Head"},
        {"value": "MINOR",  "label": "Minor Head"},
        {"value": "SUB",    "label": "Sub Head"},
        {"value": "OBJECT", "label": "Object Head"},
    ],
    "release_tranche": [
        {"value": "FIRST",   "label": "First Tranche"},
        {"value": "SECOND",  "label": "Second Tranche"},
        {"value": "THIRD",   "label": "Third Tranche"},
        {"value": "FOURTH",  "label": "Fourth Tranche"},
        {"value": "SPECIAL", "label": "Special / Supplementary"},
    ],
    "utilization_rule": [
        {"value": "GENERAL",  "label": "General Use"},
        {"value": "SPECIFIC", "label": "Specific Use Only"},
        {"value": "CAPITAL",  "label": "Capital Expenditure Only"},
        {"value": "REVENUE",  "label": "Revenue Expenditure Only"},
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
}


@router.post("/budget-field-library")
async def seed_budget_field_library(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Wipe all BGT_* entries from cfg_field_library and reseed with the
    Budget module field dictionary (9 categories, ~50 fields).
    Also ensures the Account Heads / Program Categories custom masters exist
    (master_account_heads / master_program_categories) so the master lookups resolve.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    # Ensure the account-head / program-category custom masters exist so the
    # BGT_ACCOUNT_HEAD_ID / BGT_PROGRAM_CATEGORY_ID master lookups resolve.
    masters_created = await _ensure_budget_custom_masters(db)

    from app.models.config_models import CfgFieldLibrary

    r = await db.execute(
        delete(CfgFieldLibrary).where(CfgFieldLibrary.field_code.like("BGT_%"))
    )
    deleted = r.rowcount
    await db.commit()

    def _fld(
        code, label, dtype, category, order, *,
        req=False, ref_type=None, ref_target=None, opts_key=None, help_text=None,
    ):
        return CfgFieldLibrary(
            field_code=code, field_label=label, data_type=dtype,
            ref_type=ref_type,
            ref_target=ref_target,
            ref_filter=None,
            ref_display_fields=None,
            static_options=_BGT_OPTS.get(opts_key) if opts_key else None,
            is_required=req, show_in_list=False, show_in_form=True,
            is_common_field=False, default_value=None,
            category=category, order_hint=order, help_text=help_text,
        )

    fields = [
        # ── Budget (common / shared) ──────────────────────────────────────────
        _fld("BGT_FINANCIAL_YEAR_ID",  "Financial Year",          "INTEGER",  "Budget",                  10, req=True,  ref_type="MASTER", ref_target="financial_years"),
        _fld("BGT_DEPARTMENT_ID",      "Department",              "INTEGER",  "Budget",                  20, req=True,  ref_type="MASTER", ref_target="departments"),
        _fld("BGT_OFFICE_ID",          "Office",                  "INTEGER",  "Budget",                  30, req=True,  ref_type="MASTER", ref_target="offices"),
        _fld("BGT_ACCOUNT_HEAD_ID",    "Account Head",            "INTEGER",  "Budget",                  40, req=True,  ref_type="MASTER", ref_target="master_account_heads", help_text="Budget account head / object head"),
        _fld("BGT_PROGRAM_CATEGORY_ID","Program Category",        "INTEGER",  "Budget",                  50,            ref_type="MASTER", ref_target="master_program_categories"),
        _fld("BGT_DEMAND_NUMBER",      "Demand Number",           "VARCHAR",  "Budget",                  60),
        _fld("BGT_NARRATION",          "Narration / Purpose",     "TEXT",     "Budget",                  70, req=True),
        _fld("BGT_REMARKS",            "Remarks",                 "TEXT",     "Budget",                  80),

        # ── Budget Estimate ───────────────────────────────────────────────────
        _fld("BGT_EST_NUMBER",         "Estimate Number",         "VARCHAR",  "Budget Estimate",         10, req=True,  help_text="Auto-generated from numbering rule"),
        _fld("BGT_EST_PREV_ACTUAL",    "Previous Year Actual (Rs.)","NUMERIC","Budget Estimate",         20,            help_text="Read-only reference from ledger"),
        _fld("BGT_EST_CURR_SANCTIONED","Current Year Sanctioned (Rs.)","NUMERIC","Budget Estimate",      30,            help_text="Read-only reference from budget"),
        _fld("BGT_EST_PROPOSED",       "Proposed Estimate (Rs.)", "NUMERIC",  "Budget Estimate",         40, req=True),
        _fld("BGT_EST_JUSTIFICATION",  "Justification",           "TEXT",     "Budget Estimate",         50),
        _fld("BGT_EST_DOC_REF",        "Supporting Document Ref", "VARCHAR",  "Budget Estimate",         60),

        # ── Budget Allocation ─────────────────────────────────────────────────
        _fld("BGT_ALC_NUMBER",         "Allocation Number",       "VARCHAR",  "Budget Allocation",       10, req=True,  help_text="Auto-generated from numbering rule"),
        _fld("BGT_ALC_SOURCE_AUTH",    "Source Authority",        "VARCHAR",  "Budget Allocation",       20, req=True,  help_text="Sanctioning / allotting authority name"),
        _fld("BGT_ALC_AMOUNT",         "Allocation Amount (Rs.)", "NUMERIC",  "Budget Allocation",       30, req=True),
        _fld("BGT_ALC_DATE",           "Allocation Date",         "DATE",     "Budget Allocation",       40),
        _fld("BGT_ALC_TRANCHE",        "Release Tranche",         "VARCHAR",  "Budget Allocation",       50,            ref_type="STATIC", opts_key="release_tranche"),
        _fld("BGT_ALC_UTIL_RULE",      "Utilization Rule",        "VARCHAR",  "Budget Allocation",       60,            ref_type="STATIC", opts_key="utilization_rule"),
        _fld("BGT_ALC_CONDITIONS",     "Conditions / Restrictions","TEXT",    "Budget Allocation",       70),
        _fld("BGT_ALC_FREEZE_ON_APR",  "Freeze on Approval",      "BOOLEAN",  "Budget Allocation",       80,            help_text="Lock from modification after approval"),
        _fld("BGT_ALC_DOC_REF",        "Document Reference No.",  "VARCHAR",  "Budget Allocation",       90),

        # ── Budget Distribution ───────────────────────────────────────────────
        _fld("BGT_DIST_NUMBER",        "Distribution Number",     "VARCHAR",  "Budget Distribution",     10, req=True),
        _fld("BGT_DIST_AMOUNT",        "Amount Distributed (Rs.)","NUMERIC",  "Budget Distribution",     20, req=True),
        _fld("BGT_DIST_PERCENTAGE",    "Distribution Percentage", "NUMERIC",  "Budget Distribution",     30,            help_text="e.g. 25.50 for 25.5%"),
        _fld("BGT_DIST_PURPOSE",       "Purpose",                 "TEXT",     "Budget Distribution",     40),
        _fld("BGT_DIST_VALID_FROM",    "Valid From",              "DATE",     "Budget Distribution",     50),
        _fld("BGT_DIST_VALID_TO",      "Valid To",                "DATE",     "Budget Distribution",     60),

        # ── Budget Re-appropriation ───────────────────────────────────────────
        _fld("BGT_REAP_NUMBER",        "Proposal Number",         "VARCHAR",  "Budget Re-appropriation", 10, req=True),
        _fld("BGT_REAP_FROM_HEAD_ID",  "From Account Head",       "INTEGER",  "Budget Re-appropriation", 20, req=True,  ref_type="MASTER", ref_target="master_account_heads"),
        _fld("BGT_REAP_TO_HEAD_ID",    "To Account Head",         "INTEGER",  "Budget Re-appropriation", 30, req=True,  ref_type="MASTER", ref_target="master_account_heads"),
        _fld("BGT_REAP_FROM_OFFICE_ID","From Office",             "INTEGER",  "Budget Re-appropriation", 40, req=True,  ref_type="MASTER", ref_target="offices"),
        _fld("BGT_REAP_TO_OFFICE_ID",  "To Office",               "INTEGER",  "Budget Re-appropriation", 50, req=True,  ref_type="MASTER", ref_target="offices"),
        _fld("BGT_REAP_AVAIL_BAL",     "Available Balance (Rs.)", "NUMERIC",  "Budget Re-appropriation", 60, req=True),
        _fld("BGT_REAP_AMOUNT",        "Amount Proposed (Rs.)",   "NUMERIC",  "Budget Re-appropriation", 70, req=True),
        _fld("BGT_REAP_REASON",        "Reason",                  "TEXT",     "Budget Re-appropriation", 80),
        _fld("BGT_REAP_RULE_REF",      "Rule / Order Reference",  "VARCHAR",  "Budget Re-appropriation", 90,            help_text="Government rule or order number"),

        # ── Budget Surrender ──────────────────────────────────────────────────
        _fld("BGT_SUR_NUMBER",         "Surrender Number",        "VARCHAR",  "Budget Surrender",        10, req=True),
        _fld("BGT_SUR_AVAIL_BAL",      "Available Balance (Rs.)", "NUMERIC",  "Budget Surrender",        20, req=True),
        _fld("BGT_SUR_AMOUNT",         "Amount Surrendered (Rs.)","NUMERIC",  "Budget Surrender",        30, req=True),
        _fld("BGT_SUR_DATE",           "Surrender Date",          "DATE",     "Budget Surrender",        40),
        _fld("BGT_SUR_REASON",         "Reason",                  "TEXT",     "Budget Surrender",        50),

        # ── Budget Supplementary ──────────────────────────────────────────────
        _fld("BGT_SUP_NUMBER",         "Proposal Number",         "VARCHAR",  "Budget Supplementary",    10, req=True),
        _fld("BGT_SUP_EXISTING",       "Existing Provision (Rs.)","NUMERIC",  "Budget Supplementary",    20, req=True),
        _fld("BGT_SUP_ADDITIONAL",     "Additional Requirement (Rs.)","NUMERIC","Budget Supplementary",  30, req=True),
        _fld("BGT_SUP_URGENCY",        "Urgency Category",        "VARCHAR",  "Budget Supplementary",    40,            ref_type="STATIC", opts_key="urgency_category"),
        _fld("BGT_SUP_JUSTIFICATION",  "Justification",           "TEXT",     "Budget Supplementary",    50),

        # ── Budget Control Rule ───────────────────────────────────────────────
        _fld("BGT_CTRL_CODE",          "Rule Code",               "VARCHAR",  "Budget Control Rule",     10, req=True),
        _fld("BGT_CTRL_NAME",          "Rule Name",               "VARCHAR",  "Budget Control Rule",     20, req=True),
        _fld("BGT_CTRL_TYPE",          "Control Type",            "VARCHAR",  "Budget Control Rule",     30, req=True, ref_type="STATIC", opts_key="control_type"),
        _fld("BGT_CTRL_WARN_PCT",      "Warning Threshold (%)",   "NUMERIC",  "Budget Control Rule",     40,           help_text="e.g. 80 = warn at 80% utilised"),
        _fld("BGT_CTRL_STOP_PCT",      "Hard Stop Threshold (%)", "NUMERIC",  "Budget Control Rule",     50,           help_text="Block at this utilisation %"),
        _fld("BGT_CTRL_EFF_DATE",      "Effective Date",          "DATE",     "Budget Control Rule",     60, req=True),
        _fld("BGT_CTRL_EXPIRY_DATE",   "Expiry Date",             "DATE",     "Budget Control Rule",     70),

        # ── Budget Freeze ─────────────────────────────────────────────────────
        _fld("BGT_FRZ_NUMBER",         "Freeze Request Number",   "VARCHAR",  "Budget Freeze",           10, req=True),
        _fld("BGT_FRZ_PERIOD_LABEL",   "Period Label",            "VARCHAR",  "Budget Freeze",           20, req=True,  help_text="e.g. Q3, MARCH_FINAL"),
        _fld("BGT_FRZ_START",          "Period Start",            "DATE",     "Budget Freeze",           30, req=True),
        _fld("BGT_FRZ_END",            "Period End",              "DATE",     "Budget Freeze",           40, req=True),
        _fld("BGT_FRZ_TYPE",           "Freeze Type",             "VARCHAR",  "Budget Freeze",           50, req=True, ref_type="STATIC", opts_key="freeze_type"),
        _fld("BGT_FRZ_REASON",         "Freeze Reason",           "TEXT",     "Budget Freeze",           60),
        _fld("BGT_FRZ_EXCEPTIONS",     "Allowed Exceptions",      "TEXT",     "Budget Freeze",           70),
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
        "masters_created": masters_created,
        "message": (
            (f"Custom masters created: {', '.join(masters_created)}. " if masters_created else "")
            + f"Budget field library seeded: {len(fields)} fields across {len(cats)} categories."
        ),
    }


# ═════════════════════════════════════════════════════════════════════════════
# SANCTION MODULE SEEDERS
# ═════════════════════════════════════════════════════════════════════════════
# Mirrors the Budget seeders:
#   • POST /admin/seed/sanction-db-tables      → physical tb_sanction_* tables (DB Designer format)
#   • POST /admin/seed/sanction-field-library  → cfg_field_library SNC_* fields
#
# Adaptations from the raw table spec to platform norms:
#   • department / office / account_head  → *_id INTEGER FK columns
#     (departments, offices, master_account_heads) + MASTER ref fields.
#   • inter-form links (linked_request, original_sanction, sanction_order)
#     → *_id BIGINT FK columns to the tb_sanction_* tables. These relationship
#     columns are NOT exposed as field-library fields (set programmatically),
#     matching the Budget convention (e.g. parent_allocation_id).
#   • INTERVAL validity fields → VARCHAR(50) labels (field library has no INTERVAL type).
# ─────────────────────────────────────────────────────────────────────────────

_SANCTION_DB_TABLES = [

    # ── 1. Sanction Workflow (config / step catalogue) ────────────────────────
    {
        "name": "tb_sanction_workflow",
        "cols": [
            ("workflow_activity",               "VARCHAR(200)", True,  None),
            ("configuration_audit_requirement", "TEXT",         False, None),
        ],
        "fks": [],
        "idx": [],
    },

    # ── 2. Sanction Request ───────────────────────────────────────────────────
    {
        "name": "tb_sanction_request",
        "cols": [
            ("request_number",               "VARCHAR(50)",   True,  None),
            ("sanction_type",                "VARCHAR(100)",  True,  None),
            ("department_id",                "INTEGER",       True,  None),
            ("office_id",                    "INTEGER",       True,  None),
            ("account_head_id",              "INTEGER",       True,  None),
            ("purpose",                      "TEXT",          True,  None),
            ("proposed_amount",              "NUMERIC(18,2)", False, None),
            ("budget_availability",          "NUMERIC(18,2)", False, None),
            ("beneficiary_vendor_work_link", "VARCHAR(200)",  False, None),
            ("expected_outcome",             "TEXT",          False, None),
            ("draft_order_template",         "TEXT",          False, None),
            ("supporting_documents",         "TEXT",          False, None),
        ],
        "fks": [
            ("department_id",   "departments",          "id"),
            ("office_id",       "offices",              "id"),
            ("account_head_id", "master_account_heads", "id"),
        ],
        "idx": ["department_id", "office_id", "account_head_id"],
        "unique": ["request_number"],
    },

    # ── 3. Sanction Order ─────────────────────────────────────────────────────
    {
        "name": "tb_sanction_order",
        "cols": [
            ("sanction_order_number", "VARCHAR(50)",   True,  None),
            ("sanction_date",         "DATE",          True,  None),
            ("authority_name",        "VARCHAR(100)",  True,  None),
            ("authority_designation", "VARCHAR(100)",  True,  None),
            ("sanction_amount",       "NUMERIC(18,2)", True,  None),
            ("account_head_id",       "INTEGER",       True,  None),
            ("conditions",            "TEXT",          False, None),
            ("validity_period",       "VARCHAR(50)",   False, None),
            ("release_schedule",      "TEXT",          False, None),
            ("digital_signature",     "TEXT",          False, None),
            ("order_pdf",             "TEXT",          False, None),
            ("dispatch_status",       "VARCHAR(30)",   False, None),
        ],
        "fks": [
            ("account_head_id", "master_account_heads", "id"),
        ],
        "idx": ["account_head_id", "sanction_date"],
        "unique": ["sanction_order_number"],
    },

    # ── 4. Sanction Approval Note ─────────────────────────────────────────────
    {
        "name": "tb_sanction_approval_note",
        "cols": [
            ("note_number",                    "VARCHAR(50)",              True,  None),
            ("linked_request_id",              "BIGINT",                   True,  None),
            ("financial_concurrence_required", "BOOLEAN",                  True,  "FALSE"),
            ("legal_vetting_required",         "BOOLEAN",                  True,  "FALSE"),
            ("budget_certificate",             "TEXT",                     True,  None),
            ("file_movement_history",          "TEXT",                     False, None),
            ("recommendation",                 "TEXT",                     False, None),
            ("approver_remarks",               "TEXT",                     False, None),
            ("approval_decision",              "VARCHAR(30)",              False, None),
            ("approval_timestamp",             "TIMESTAMP WITH TIME ZONE", False, None),
        ],
        "fks": [
            ("linked_request_id", "tb_sanction_request", "id"),
        ],
        "idx": ["linked_request_id", "approval_decision"],
        "unique": ["note_number"],
    },

    # ── 5. Sanction Revision ──────────────────────────────────────────────────
    {
        "name": "tb_sanction_revision",
        "cols": [
            ("revision_number",     "VARCHAR(50)",   True,  None),
            ("original_sanction_id","BIGINT",        True,  None),
            ("revision_type",       "VARCHAR(30)",   True,  None),
            ("old_amount",          "NUMERIC(18,2)", True,  None),
            ("revised_amount",      "NUMERIC(18,2)", True,  None),
            ("old_validity",        "VARCHAR(50)",   False, None),
            ("revised_validity",    "VARCHAR(50)",   False, None),
            ("reason",              "TEXT",          False, None),
            ("financial_impact",    "TEXT",          False, None),
            ("document_upload",     "TEXT",          False, None),
            ("approval_status",     "VARCHAR(30)",   True,  "'DRAFT'"),
        ],
        "fks": [
            ("original_sanction_id", "tb_sanction_order", "id"),
        ],
        "idx": ["original_sanction_id", "approval_status"],
        "unique": ["revision_number"],
    },

    # ── 6. Sanction Cancellation ──────────────────────────────────────────────
    {
        "name": "tb_sanction_cancellation",
        "cols": [
            ("cancellation_number",        "VARCHAR(50)",   True,  None),
            ("original_sanction_id",       "BIGINT",        True,  None),
            ("unutilized_amount",          "NUMERIC(18,2)", True,  None),
            ("reason",                     "TEXT",          True,  None),
            ("recovery_required",          "BOOLEAN",       False, "FALSE"),
            ("voucher_payment_linkage",    "TEXT",          False, None),
            ("cancellation_date",          "DATE",          False, "CURRENT_DATE"),
            ("authority_approval",         "VARCHAR(100)",  False, None),
            ("accounting_reversal_status", "VARCHAR(30)",   False, None),
        ],
        "fks": [
            ("original_sanction_id", "tb_sanction_order", "id"),
        ],
        "idx": ["original_sanction_id", "accounting_reversal_status"],
        "unique": ["cancellation_number"],
    },

    # ── 7. Sanction Release Schedule ──────────────────────────────────────────
    {
        "name": "tb_sanction_release_schedule",
        "cols": [
            ("schedule_number",                 "VARCHAR(50)",   True,  None),
            ("sanction_order_id",               "BIGINT",        True,  None),
            ("tranche_number",                  "VARCHAR(50)",   True,  None),
            ("tranche_amount",                  "NUMERIC(18,2)", True,  None),
            ("release_condition",               "TEXT",          False, None),
            ("due_date",                        "DATE",          False, None),
            ("utilization_certificate_required","BOOLEAN",       False, "FALSE"),
            ("linked_payment_request",          "VARCHAR(50)",   False, None),
            ("release_status",                  "VARCHAR(30)",   True,  "'PENDING'"),
        ],
        "fks": [
            ("sanction_order_id", "tb_sanction_order", "id"),
        ],
        "idx": ["sanction_order_id", "release_status"],
        "unique": ["schedule_number"],
    },
]


@router.post("/sanction-db-tables")
async def seed_sanction_db_tables(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Create all 7 Sanction module tables in DB Designer format (tb_ prefix).
    Idempotent — existing tables are skipped. Standard columns (id, tenant_id,
    entity_id, branch_id, is_active, created_at, updated_at, created_by,
    updated_by) are added automatically, matching the DB Designer norm.
    Seed /sanction-field-library separately for the field dictionary.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    created, skipped, failed = [], [], []

    COMMON_COLS_BEFORE = [
        "id BIGSERIAL PRIMARY KEY",
        "tenant_id INTEGER",
        "entity_id INTEGER",
        "branch_id INTEGER",
    ]
    COMMON_COLS_AFTER = [
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
        "updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
        "created_by INTEGER",
        "updated_by INTEGER",
    ]

    for tdef in _SANCTION_DB_TABLES:
        tname = tdef["name"]

        exists = (await db.execute(text(
            "SELECT 1 FROM information_schema.tables "
            "WHERE table_schema='public' AND table_name=:t"
        ), {"t": tname})).scalar()
        if exists:
            skipped.append(tname)
            continue

        col_defs = list(COMMON_COLS_BEFORE)
        if tdef.get("include_is_active", True):
            col_defs.append("is_active BOOLEAN DEFAULT TRUE")

        for (fname, ftype, not_null, default) in tdef.get("cols", []):
            null_clause    = " NOT NULL" if not_null else ""
            default_clause = f" DEFAULT {default}" if default else ""
            col_defs.append(f'  "{fname}" {ftype}{null_clause}{default_clause}')

        col_defs.extend(COMMON_COLS_AFTER)

        for ucol in tdef.get("unique", []):
            col_defs.append(f'  CONSTRAINT "uq_{tname}_{ucol}" UNIQUE ("{ucol}")')

        for (col, ref_table, ref_col) in tdef.get("fks", []):
            cname = f"fk_{tname}_{col}"
            col_defs.append(
                f'  CONSTRAINT "{cname}" FOREIGN KEY ("{col}") '
                f'REFERENCES "{ref_table}"("{ref_col}") ON DELETE RESTRICT'
            )

        ddl = f'CREATE TABLE "{tname}" (\n  ' + ',\n  '.join(col_defs) + '\n)'
        try:
            await db.execute(text(ddl))
            await db.commit()
            created.append(tname)
        except Exception as e:
            await db.rollback()
            failed.append({"table": tname, "error": str(e)[:300]})
            continue

        for icol in tdef.get("idx", []):
            iname = f"idx_{tname}_{icol}"
            try:
                await db.execute(text(
                    f'CREATE INDEX IF NOT EXISTS "{iname}" ON "{tname}" ("{icol}")'
                ))
                await db.commit()
            except Exception:
                await db.rollback()

    return {
        "ok":      len(failed) == 0,
        "created": created,
        "skipped": skipped,
        "failed":  failed,
        "message": (
            f"{len(created)} table(s) created, {len(skipped)} already existed"
            + (f", {len(failed)} failed" if failed else "") + "."
        ),
    }


# ─────────────────────────────────────────────────────────────────────────────
# Sanction Field Library Seed
# ─────────────────────────────────────────────────────────────────────────────

_SNC_OPTS: dict[str, list] = {
    "sanction_type": [
        {"value": "ADMINISTRATIVE_APPROVAL", "label": "Administrative Approval"},
        {"value": "EXPENDITURE_SANCTION",    "label": "Expenditure Sanction"},
        {"value": "TECHNICAL_SANCTION",      "label": "Technical Sanction"},
        {"value": "FINANCIAL_SANCTION",      "label": "Financial Sanction"},
    ],
    "dispatch_status": [
        {"value": "PENDING",    "label": "Pending"},
        {"value": "DISPATCHED", "label": "Dispatched"},
        {"value": "DELIVERED",  "label": "Delivered"},
        {"value": "RETURNED",   "label": "Returned"},
    ],
    "approval_decision": [
        {"value": "APPROVED", "label": "Approved"},
        {"value": "REJECTED", "label": "Rejected"},
        {"value": "RETURNED", "label": "Returned for Clarification"},
        {"value": "DEFERRED", "label": "Deferred"},
    ],
    "revision_type": [
        {"value": "AMOUNT",     "label": "Amount Revision"},
        {"value": "VALIDITY",   "label": "Validity Revision"},
        {"value": "CONDITIONS", "label": "Conditions Revision"},
        {"value": "MULTIPLE",   "label": "Multiple Changes"},
    ],
    "approval_status": [
        {"value": "DRAFT",    "label": "Draft"},
        {"value": "PENDING",  "label": "Pending Approval"},
        {"value": "APPROVED", "label": "Approved"},
        {"value": "REJECTED", "label": "Rejected"},
    ],
    "reversal_status": [
        {"value": "PENDING",      "label": "Pending"},
        {"value": "REVERSED",     "label": "Reversed"},
        {"value": "PARTIAL",      "label": "Partially Reversed"},
        {"value": "NOT_REQUIRED", "label": "Not Required"},
    ],
    "release_status": [
        {"value": "PENDING",   "label": "Pending"},
        {"value": "RELEASED",  "label": "Released"},
        {"value": "ON_HOLD",   "label": "On Hold"},
        {"value": "CANCELLED", "label": "Cancelled"},
    ],
}


@router.post("/sanction-field-library")
async def seed_sanction_field_library(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Wipe all SNC_* entries from cfg_field_library and reseed with the
    Sanction module field dictionary (7 categories, one per form).
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    from app.models.config_models import CfgFieldLibrary

    r = await db.execute(
        delete(CfgFieldLibrary).where(CfgFieldLibrary.field_code.like("SNC_%"))
    )
    deleted = r.rowcount
    await db.commit()

    def _fld(
        code, label, dtype, category, order, *,
        req=False, ref_type=None, ref_target=None, opts_key=None, help_text=None,
    ):
        return CfgFieldLibrary(
            field_code=code, field_label=label, data_type=dtype,
            ref_type=ref_type,
            ref_target=ref_target,
            ref_filter=None,
            ref_display_fields=None,
            static_options=_SNC_OPTS.get(opts_key) if opts_key else None,
            is_required=req, show_in_list=False, show_in_form=True,
            is_common_field=False, default_value=None,
            category=category, order_hint=order, help_text=help_text,
        )

    fields = [
        # ── Sanction Workflow ─────────────────────────────────────────────────
        _fld("SNC_WF_ACTIVITY",     "Workflow Activity",                "TEXT", "Sanction Workflow", 10, req=True),
        _fld("SNC_WF_AUDIT_REQ",    "Configuration / Audit Requirement","TEXT", "Sanction Workflow", 20),

        # ── Sanction Request ──────────────────────────────────────────────────
        _fld("SNC_REQ_NUMBER",       "Request Number",           "VARCHAR", "Sanction Request", 10, req=True, help_text="Auto-generated from numbering rule"),
        _fld("SNC_REQ_TYPE",         "Sanction Type",            "VARCHAR", "Sanction Request", 20, req=True, ref_type="STATIC", opts_key="sanction_type"),
        _fld("SNC_REQ_DEPARTMENT_ID","Department",               "INTEGER", "Sanction Request", 30, req=True, ref_type="MASTER", ref_target="departments"),
        _fld("SNC_REQ_OFFICE_ID",    "Office",                   "INTEGER", "Sanction Request", 40, req=True, ref_type="MASTER", ref_target="offices"),
        _fld("SNC_REQ_ACCOUNT_HEAD_ID","Account Head",           "INTEGER", "Sanction Request", 50, req=True, ref_type="MASTER", ref_target="master_account_heads"),
        _fld("SNC_REQ_PURPOSE",      "Purpose",                  "TEXT",    "Sanction Request", 60, req=True),
        _fld("SNC_REQ_PROPOSED_AMT", "Proposed Amount (Rs.)",    "NUMERIC", "Sanction Request", 70),
        _fld("SNC_REQ_BUDGET_AVAIL", "Budget Availability (Rs.)","NUMERIC", "Sanction Request", 80, help_text="Read-only reference from budget"),
        _fld("SNC_REQ_BENEFICIARY",  "Beneficiary / Vendor / Work Link","VARCHAR","Sanction Request", 90),
        _fld("SNC_REQ_OUTCOME",      "Expected Outcome",         "TEXT",    "Sanction Request", 100),
        _fld("SNC_REQ_DRAFT_ORDER",  "Draft Order Template",     "TEXT",    "Sanction Request", 110),
        _fld("SNC_REQ_DOCS",         "Supporting Documents",     "TEXT",    "Sanction Request", 120),

        # ── Sanction Order ────────────────────────────────────────────────────
        _fld("SNC_ORD_NUMBER",       "Sanction Order Number",    "VARCHAR", "Sanction Order", 10, req=True, help_text="Auto-generated from numbering rule"),
        _fld("SNC_ORD_DATE",         "Sanction Date",            "DATE",    "Sanction Order", 20, req=True),
        _fld("SNC_ORD_AUTH_NAME",    "Authority Name",           "VARCHAR", "Sanction Order", 30, req=True),
        _fld("SNC_ORD_AUTH_DESIG",   "Authority Designation",    "VARCHAR", "Sanction Order", 40, req=True),
        _fld("SNC_ORD_AMOUNT",       "Sanction Amount (Rs.)",    "NUMERIC", "Sanction Order", 50, req=True),
        _fld("SNC_ORD_ACCOUNT_HEAD_ID","Account Head",           "INTEGER", "Sanction Order", 60, req=True, ref_type="MASTER", ref_target="master_account_heads"),
        _fld("SNC_ORD_CONDITIONS",   "Conditions",               "TEXT",    "Sanction Order", 70),
        _fld("SNC_ORD_VALIDITY",     "Validity Period",          "VARCHAR", "Sanction Order", 80, help_text="e.g. 6 months / 90 days"),
        _fld("SNC_ORD_RELEASE_SCHED","Release Schedule",         "TEXT",    "Sanction Order", 90),
        _fld("SNC_ORD_DIGITAL_SIG",  "Digital Signature",        "TEXT",    "Sanction Order", 100),
        _fld("SNC_ORD_PDF",          "Order PDF",                "TEXT",    "Sanction Order", 110),
        _fld("SNC_ORD_DISPATCH",     "Dispatch Status",          "VARCHAR", "Sanction Order", 120, ref_type="STATIC", opts_key="dispatch_status"),

        # ── Sanction Approval Note ────────────────────────────────────────────
        _fld("SNC_NOTE_NUMBER",      "Note Number",              "VARCHAR", "Sanction Approval Note", 10, req=True),
        _fld("SNC_NOTE_FIN_CONC",    "Financial Concurrence Required","BOOLEAN","Sanction Approval Note", 20, req=True),
        _fld("SNC_NOTE_LEGAL_VET",   "Legal Vetting Required",   "BOOLEAN", "Sanction Approval Note", 30, req=True),
        _fld("SNC_NOTE_BUDGET_CERT", "Budget Certificate",       "TEXT",    "Sanction Approval Note", 40, req=True),
        _fld("SNC_NOTE_FILE_HIST",   "File Movement History",    "TEXT",    "Sanction Approval Note", 50),
        _fld("SNC_NOTE_RECOMMEND",   "Recommendation",           "TEXT",    "Sanction Approval Note", 60),
        _fld("SNC_NOTE_REMARKS",     "Approver Remarks",         "TEXT",    "Sanction Approval Note", 70),
        _fld("SNC_NOTE_DECISION",    "Approval Decision",        "VARCHAR", "Sanction Approval Note", 80, ref_type="STATIC", opts_key="approval_decision"),

        # ── Sanction Revision ─────────────────────────────────────────────────
        _fld("SNC_REV_NUMBER",       "Revision Number",          "VARCHAR", "Sanction Revision", 10, req=True),
        _fld("SNC_REV_TYPE",         "Revision Type",            "VARCHAR", "Sanction Revision", 20, req=True, ref_type="STATIC", opts_key="revision_type"),
        _fld("SNC_REV_OLD_AMT",      "Old Amount (Rs.)",         "NUMERIC", "Sanction Revision", 30, req=True),
        _fld("SNC_REV_NEW_AMT",      "Revised Amount (Rs.)",     "NUMERIC", "Sanction Revision", 40, req=True),
        _fld("SNC_REV_OLD_VALIDITY", "Old Validity",             "VARCHAR", "Sanction Revision", 50),
        _fld("SNC_REV_NEW_VALIDITY", "Revised Validity",         "VARCHAR", "Sanction Revision", 60),
        _fld("SNC_REV_REASON",       "Reason",                   "TEXT",    "Sanction Revision", 70),
        _fld("SNC_REV_FIN_IMPACT",   "Financial Impact",         "TEXT",    "Sanction Revision", 80),
        _fld("SNC_REV_DOC",          "Document Upload",          "TEXT",    "Sanction Revision", 90),
        _fld("SNC_REV_STATUS",       "Approval Status",          "VARCHAR", "Sanction Revision", 100, ref_type="STATIC", opts_key="approval_status"),

        # ── Sanction Cancellation ─────────────────────────────────────────────
        _fld("SNC_CAN_NUMBER",       "Cancellation Number",      "VARCHAR", "Sanction Cancellation", 10, req=True),
        _fld("SNC_CAN_UNUTILIZED",   "Unutilized Amount (Rs.)",  "NUMERIC", "Sanction Cancellation", 20, req=True),
        _fld("SNC_CAN_REASON",       "Reason",                   "TEXT",    "Sanction Cancellation", 30, req=True),
        _fld("SNC_CAN_RECOVERY",     "Recovery Required",        "BOOLEAN", "Sanction Cancellation", 40),
        _fld("SNC_CAN_VOUCHER_LINK", "Voucher / Payment Linkage","TEXT",    "Sanction Cancellation", 50),
        _fld("SNC_CAN_DATE",         "Cancellation Date",        "DATE",    "Sanction Cancellation", 60),
        _fld("SNC_CAN_AUTHORITY",    "Authority Approval",       "VARCHAR", "Sanction Cancellation", 70),
        _fld("SNC_CAN_REVERSAL",     "Accounting Reversal Status","VARCHAR","Sanction Cancellation", 80, ref_type="STATIC", opts_key="reversal_status"),

        # ── Sanction Release Schedule ─────────────────────────────────────────
        _fld("SNC_REL_NUMBER",       "Schedule Number",          "VARCHAR", "Sanction Release Schedule", 10, req=True),
        _fld("SNC_REL_TRANCHE_NO",   "Tranche Number",           "VARCHAR", "Sanction Release Schedule", 20, req=True),
        _fld("SNC_REL_TRANCHE_AMT",  "Tranche Amount (Rs.)",     "NUMERIC", "Sanction Release Schedule", 30, req=True),
        _fld("SNC_REL_CONDITION",    "Release Condition",        "TEXT",    "Sanction Release Schedule", 40),
        _fld("SNC_REL_DUE_DATE",     "Due Date",                 "DATE",    "Sanction Release Schedule", 50),
        _fld("SNC_REL_UC_REQUIRED",  "Utilization Certificate Required","BOOLEAN","Sanction Release Schedule", 60),
        _fld("SNC_REL_PAYMENT_LINK", "Linked Payment Request",   "VARCHAR", "Sanction Release Schedule", 70),
        _fld("SNC_REL_STATUS",       "Release Status",           "VARCHAR", "Sanction Release Schedule", 80, ref_type="STATIC", opts_key="release_status"),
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
        "message": f"Sanction field library seeded: {len(fields)} fields across {len(cats)} categories.",
    }


# ═════════════════════════════════════════════════════════════════════════════
# PROCUREMENT MODULE
# ─────────────────────────────────────────────────────────────────────────────
# DB Designer norms applied to the source schema:
#   • The source BIGSERIAL primary keys are dropped — the designer adds `id`.
#   • Standard columns are auto-added: id, tenant_id, entity_id, branch_id,
#     is_active, created_at, updated_at, created_by, updated_by.
#   • Source audit columns (created_by/at, updated_by/at, is_active) are dropped.
#   • NO foreign keys are emitted — references are added manually later.
#   • Enum types → VARCHAR(30); all *_id references → INTEGER (no BIGINT/BIGSERIAL).
#   • CHECK constraints are dropped (add later via validation rules).
#   • GENERATED columns, UNIQUE constraints and indexes are preserved.
# Column tuple: (field_code, sql_type, not_null, default_value_sql)
# ═════════════════════════════════════════════════════════════════════════════

_PROC_DB_TABLES = [
    {
        "name": "tb_procurement_plan", "label": "Procurement Plan", "abbr": "PLAN",
        "cols": [
            ("plan_id",               "VARCHAR(50)",   True,  None),
            ("department_id",         "INTEGER",       True,  None),
            ("financial_year",        "VARCHAR(9)",    True,  None),
            ("category_id",           "INTEGER",       True,  None),
            ("estimated_requirement", "TEXT",          True,  None),
            ("estimated_value",       "NUMERIC(18,2)", False, None),
            ("method_id",             "INTEGER",       False, None),
            ("timeline_text",         "VARCHAR(200)",  False, None),
            ("budget_head_id",        "INTEGER",       False, None),
            ("approval_status_id",    "INTEGER",       False, None),
            ("office_id",             "INTEGER",       False, None),
            ("plan_date",             "DATE",          False, None),
            ("external_id",           "VARCHAR(100)",  False, None),
            ("account_head_code",     "VARCHAR(50)",   False, None),
            ("workflow_stage_code",   "VARCHAR(50)",   False, None),
            ("remarks",               "TEXT",          False, None),
        ],
        "idx": ["department_id", "office_id"],
    },
    {
        "name": "tb_purchase_requisition", "label": "Purchase Requisition", "abbr": "PR",
        "cols": [
            ("requisition_no",           "VARCHAR(30)",   True,  None),
            ("requisition_date",         "DATE",          True,  "CURRENT_DATE"),
            ("company_id",               "INTEGER",       True,  None),
            ("requesting_office_id",     "INTEGER",       True,  None),
            ("requesting_department_id", "INTEGER",       False, None),
            ("requester_user_id",        "INTEGER",       True,  None),
            ("budget_head_id",           "INTEGER",       False, None),
            ("required_by_date",         "DATE",          False, None),
            ("justification",            "TEXT",          False, None),
            ("procurement_method",       "VARCHAR(30)",   False, None),
            ("budget_available_flag",    "BOOLEAN",       False, "FALSE"),
            ("estimated_amount",         "NUMERIC(18,2)", False, "0"),
            ("approver_user_id",         "INTEGER",       False, None),
            ("status",                   "VARCHAR(30)",   True,  "'DRAFT'"),
            ("remarks",                  "TEXT",          False, None),
        ],
        "unique": ["requisition_no"],
        "idx": ["requesting_office_id", "status"],
    },
    {
        "name": "tb_purchase_requisition_line", "label": "Purchase Requisition Line", "abbr": "PRL",
        "cols": [
            ("requisition_id",          "INTEGER",       True,  None),
            ("line_no",                 "INTEGER",       True,  None),
            ("line_type",               "VARCHAR(30)",   True,  "'ITEM'"),
            ("item_id",                 "INTEGER",       False, None),
            ("item_description",        "TEXT",          True,  None),
            ("technical_specification", "TEXT",          False, None),
            ("quantity",                "NUMERIC(18,3)", True,  None),
            ("uom_id",                  "INTEGER",       False, None),
            ("estimated_unit_rate",     "NUMERIC(18,2)", False, None),
            ("delivery_location",       "VARCHAR(200)",  False, None),
            ("remarks",                 "TEXT",          False, None),
        ],
        "computed": [("estimated_amount", "NUMERIC(18,2)", "quantity * COALESCE(estimated_unit_rate,0)")],
        "unique_together": ["requisition_id", "line_no"],
    },
    {
        "name": "tb_tender_header", "label": "Tender Header", "abbr": "TND",
        "cols": [
            ("tender_no",           "VARCHAR(30)",              True,  None),
            ("tender_date",         "DATE",                     True,  "CURRENT_DATE"),
            ("procurement_method",  "VARCHAR(30)",              True,  None),
            ("bid_start_datetime",  "TIMESTAMP WITH TIME ZONE", False, None),
            ("bid_end_datetime",    "TIMESTAMP WITH TIME ZONE", False, None),
            ("bid_open_datetime",   "TIMESTAMP WITH TIME ZONE", False, None),
            ("eligibility_criteria","TEXT",                     False, None),
            ("evaluation_method",   "VARCHAR(100)",             False, None),
            ("document_fee",        "NUMERIC(18,2)",            False, "0"),
            ("emd_amount",          "NUMERIC(18,2)",            False, "0"),
            ("published_status",    "BOOLEAN",                  True,  "FALSE"),
            ("status",              "VARCHAR(30)",              True,  "'DRAFT'"),
        ],
        "unique": ["tender_no"],
        "idx": ["status"],
    },
    {
        "name": "tb_tender_requisition_map", "label": "Tender ↔ Requisition Map", "abbr": "TRM",
        "cols": [
            ("tender_id",      "INTEGER", True, None),
            ("requisition_id", "INTEGER", True, None),
        ],
        "unique_together": ["tender_id", "requisition_id"],
    },
    {
        "name": "tb_tender_line", "label": "Tender Line", "abbr": "TNDL",
        "cols": [
            ("tender_id",               "INTEGER",       True,  None),
            ("line_no",                 "INTEGER",       True,  None),
            ("requisition_line_id",     "INTEGER",       False, None),
            ("item_id",                 "INTEGER",       False, None),
            ("item_description",        "TEXT",          True,  None),
            ("quantity",                "NUMERIC(18,3)", True,  None),
            ("uom_id",                  "INTEGER",       False, None),
            ("technical_specification", "TEXT",          False, None),
            ("delivery_schedule",       "TEXT",          False, None),
        ],
        "unique_together": ["tender_id", "line_no"],
    },
    {
        "name": "tb_bid_header", "label": "Bid Header", "abbr": "BID",
        "cols": [
            ("bid_no",                   "VARCHAR(30)",              True,  None),
            ("tender_id",                "INTEGER",                  True,  None),
            ("vendor_id",                "INTEGER",                  True,  None),
            ("submission_timestamp",     "TIMESTAMP WITH TIME ZONE", True,  "CURRENT_TIMESTAMP"),
            ("technical_documents_path", "TEXT",                     False, None),
            ("financial_quote_path",     "TEXT",                     False, None),
            ("declaration_text",         "TEXT",                     False, None),
            ("bid_security_reference",   "VARCHAR(100)",             False, None),
            ("encryption_lock_status",   "VARCHAR(30)",              False, None),
            ("status",                   "VARCHAR(30)",              True,  "'SUBMITTED'"),
        ],
        "unique": ["bid_no"],
        "unique_together": ["tender_id", "vendor_id"],
        "idx": ["tender_id"],
    },
    {
        "name": "tb_bid_line", "label": "Bid Line", "abbr": "BIDL",
        "cols": [
            ("bid_id",           "INTEGER",       True,  None),
            ("tender_line_id",   "INTEGER",       True,  None),
            ("quoted_quantity",  "NUMERIC(18,3)", False, None),
            ("quoted_unit_rate", "NUMERIC(18,2)", False, None),
            ("discount_amount",  "NUMERIC(18,2)", False, "0"),
            ("tax_id",           "INTEGER",       False, None),
            ("tax_amount",       "NUMERIC(18,2)", False, "0"),
            ("other_charges",    "NUMERIC(18,2)", False, "0"),
            ("evaluated_amount", "NUMERIC(18,2)", False, None),
            ("remarks",          "TEXT",          False, None),
        ],
        "unique_together": ["bid_id", "tender_line_id"],
    },
    {
        "name": "tb_technical_evaluation_header", "label": "Technical Evaluation", "abbr": "TEVAL",
        "cols": [
            ("tender_id",         "INTEGER",       True,  None),
            ("bid_id",            "INTEGER",       True,  None),
            ("evaluator_user_id", "INTEGER",       True,  None),
            ("evaluation_date",   "DATE",          True,  "CURRENT_DATE"),
            ("total_score",       "NUMERIC(10,2)", False, None),
            ("decision",          "VARCHAR(30)",   False, None),
            ("remarks",           "TEXT",          False, None),
        ],
    },
    {
        "name": "tb_technical_evaluation_line", "label": "Technical Evaluation Line", "abbr": "TEVALL",
        "cols": [
            ("tech_eval_id",       "INTEGER",       True,  None),
            ("checklist_parameter","VARCHAR(250)",  True,  None),
            ("complied_flag",      "BOOLEAN",       False, None),
            ("score",              "NUMERIC(10,2)", False, None),
            ("remarks",            "TEXT",          False, None),
            ("document_reference", "TEXT",          False, None),
        ],
    },
    {
        "name": "tb_financial_evaluation_header", "label": "Financial Evaluation", "abbr": "FEVAL",
        "cols": [
            ("tender_id",          "INTEGER",       True,  None),
            ("bid_id",             "INTEGER",       True,  None),
            ("evaluator_user_id",  "INTEGER",       False, None),
            ("evaluation_date",    "DATE",          True,  "CURRENT_DATE"),
            ("quoted_amount",      "NUMERIC(18,2)", False, None),
            ("taxes_charges",      "NUMERIC(18,2)", False, None),
            ("evaluated_amount",   "NUMERIC(18,2)", False, None),
            ("rank_no",            "INTEGER",       False, None),
            ("arithmetic_check_ok","BOOLEAN",       False, None),
            ("decision",           "VARCHAR(30)",   False, None),
            ("remarks",            "TEXT",          False, None),
        ],
    },
    {
        "name": "tb_comparative_statement", "label": "Comparative Statement", "abbr": "CS",
        "cols": [
            ("cs_no",                  "VARCHAR(30)", True,  None),
            ("tender_id",              "INTEGER",     True,  None),
            ("eligible_bidders_count", "INTEGER",     False, None),
            ("recommendation",         "TEXT",        False, None),
            ("committee_decision",     "TEXT",        False, None),
            ("approval_status",        "VARCHAR(30)", True,  "'DRAFT'"),
            ("generated_pdf_path",     "TEXT",        False, None),
        ],
        "unique": ["cs_no"],
    },
    {
        "name": "tb_comparative_statement_line", "label": "Comparative Statement Line", "abbr": "CSL",
        "cols": [
            ("cs_id",            "INTEGER",       True,  None),
            ("bid_id",           "INTEGER",       True,  None),
            ("vendor_id",        "INTEGER",       True,  None),
            ("evaluated_amount", "NUMERIC(18,2)", True,  None),
            ("rank_no",          "INTEGER",       False, None),
            ("recommended_flag", "BOOLEAN",       False, "FALSE"),
            ("remarks",          "TEXT",          False, None),
        ],
    },
    {
        "name": "tb_purchase_award", "label": "Purchase Award", "abbr": "AWD",
        "cols": [
            ("award_no",        "VARCHAR(30)",   True,  None),
            ("tender_id",       "INTEGER",       False, None),
            ("vendor_id",       "INTEGER",       True,  None),
            ("award_amount",    "NUMERIC(18,2)", True,  None),
            ("award_date",      "DATE",          True,  None),
            ("approval_status", "VARCHAR(30)",   True,  "'APPROVED'"),
            ("remarks",         "TEXT",          False, None),
        ],
        "unique": ["award_no"],
    },
    {
        "name": "tb_contract_header", "label": "Contract", "abbr": "CON",
        "cols": [
            ("contract_no",                 "VARCHAR(30)",   True,  None),
            ("award_id",                    "INTEGER",       False, None),
            ("vendor_id",                   "INTEGER",       True,  None),
            ("contract_value",              "NUMERIC(18,2)", True,  None),
            ("start_date",                  "DATE",          True,  None),
            ("end_date",                    "DATE",          False, None),
            ("performance_security_amount", "NUMERIC(18,2)", False, None),
            ("performance_security_ref",    "VARCHAR(100)",  False, None),
            ("termination_status",          "VARCHAR(30)",   False, None),
            ("status",                      "VARCHAR(30)",   True,  "'DRAFT'"),
            ("remarks",                     "TEXT",          False, None),
        ],
        "unique": ["contract_no"],
    },
    {
        "name": "tb_purchase_order", "label": "Purchase Order", "abbr": "PO",
        "cols": [
            ("po_no",                 "VARCHAR(30)",   True,  None),
            ("po_date",               "DATE",          True,  "CURRENT_DATE"),
            ("company_id",            "INTEGER",       True,  None),
            ("office_id",             "INTEGER",       False, None),
            ("vendor_id",             "INTEGER",       True,  None),
            ("requisition_id",        "INTEGER",       False, None),
            ("tender_id",             "INTEGER",       False, None),
            ("award_id",              "INTEGER",       False, None),
            ("contract_id",           "INTEGER",       False, None),
            ("procurement_method",    "VARCHAR(30)",   True,  None),
            ("payment_terms_id",      "INTEGER",       False, None),
            ("quotation_reference",   "VARCHAR(100)",  False, None),
            ("delivery_schedule",     "TEXT",          False, None),
            ("terms_conditions",      "TEXT",          False, None),
            ("digital_signature_ref", "TEXT",          False, None),
            ("dispatch_status",       "VARCHAR(30)",   False, None),
            ("gross_amount",          "NUMERIC(18,2)", False, "0"),
            ("tax_amount",            "NUMERIC(18,2)", False, "0"),
            ("other_charges",         "NUMERIC(18,2)", False, "0"),
            ("net_amount",            "NUMERIC(18,2)", False, "0"),
            ("status",                "VARCHAR(30)",   True,  "'DRAFT'"),
        ],
        "unique": ["po_no"],
        "idx": ["vendor_id", "status"],
    },
    {
        "name": "tb_purchase_order_line", "label": "Purchase Order Line", "abbr": "POL",
        "cols": [
            ("po_id",                   "INTEGER",       True,  None),
            ("line_no",                 "INTEGER",       True,  None),
            ("requisition_line_id",     "INTEGER",       False, None),
            ("tender_line_id",          "INTEGER",       False, None),
            ("item_id",                 "INTEGER",       False, None),
            ("item_description",        "TEXT",          True,  None),
            ("technical_specification", "TEXT",          False, None),
            ("ordered_qty",             "NUMERIC(18,3)", True,  None),
            ("uom_id",                  "INTEGER",       False, None),
            ("unit_rate",               "NUMERIC(18,2)", True,  None),
            ("discount_amount",         "NUMERIC(18,2)", False, "0"),
            ("tax_id",                  "INTEGER",       False, None),
            ("tax_amount",              "NUMERIC(18,2)", False, "0"),
            ("line_amount",             "NUMERIC(18,2)", True,  None),
            ("delivery_date",           "DATE",          False, None),
            ("delivery_location",       "VARCHAR(200)",  False, None),
            ("inspection_required",     "BOOLEAN",       False, "TRUE"),
            ("line_status",             "VARCHAR(30)",   False, "'OPEN'"),
        ],
        "unique_together": ["po_id", "line_no"],
    },
    {
        "name": "tb_grn_header", "label": "GRN Header", "abbr": "GRN",
        "cols": [
            ("grn_no",                "VARCHAR(30)",  True,  None),
            ("grn_date",              "DATE",         True,  "CURRENT_DATE"),
            ("po_id",                 "INTEGER",      False, None),
            ("contract_id",           "INTEGER",      False, None),
            ("vendor_id",             "INTEGER",      True,  None),
            ("delivery_challan_no",   "VARCHAR(100)", False, None),
            ("delivery_challan_date", "DATE",         False, None),
            ("gate_entry_no",         "VARCHAR(50)",  False, None),
            ("received_at_office_id", "INTEGER",      False, None),
            ("warehouse_id",          "INTEGER",      False, None),
            ("received_by",           "INTEGER",      False, None),
            ("delivery_date",         "DATE",         False, None),
            ("stock_posting_status",  "VARCHAR(30)",  False, "'PENDING'"),
            ("remarks",               "TEXT",         False, None),
            ("status",                "VARCHAR(30)",  True,  "'DRAFT'"),
        ],
        "unique": ["grn_no"],
        "idx": ["po_id", "vendor_id"],
    },
    {
        "name": "tb_grn_line", "label": "GRN Line", "abbr": "GRNL",
        "cols": [
            ("grn_id",                "INTEGER",       True,  None),
            ("po_line_id",            "INTEGER",       True,  None),
            ("line_no",               "INTEGER",       True,  None),
            ("item_id",               "INTEGER",       False, None),
            ("ordered_qty",           "NUMERIC(18,3)", True,  None),
            ("previous_received_qty", "NUMERIC(18,3)", False, "0"),
            ("received_qty",          "NUMERIC(18,3)", True,  None),
            ("accepted_qty",          "NUMERIC(18,3)", False, "0"),
            ("rejected_qty",          "NUMERIC(18,3)", False, "0"),
            ("excess_qty",            "NUMERIC(18,3)", False, "0"),
            ("uom_id",                "INTEGER",       False, None),
            ("batch_no",              "VARCHAR(100)",  False, None),
            ("serial_no",             "VARCHAR(200)",  False, None),
            ("warehouse_location",    "VARCHAR(100)",  False, None),
            ("line_status",           "VARCHAR(30)",   False, "'RECEIVED'"),
            ("remarks",               "TEXT",          False, None),
        ],
        "unique_together": ["grn_id", "line_no"],
    },
    {
        "name": "tb_inspection_header", "label": "Inspection Header", "abbr": "INS",
        "cols": [
            ("inspection_no",     "VARCHAR(30)", True,  None),
            ("grn_id",            "INTEGER",     True,  None),
            ("po_id",             "INTEGER",     False, None),
            ("inspection_date",   "DATE",        True,  "CURRENT_DATE"),
            ("inspector_user_id", "INTEGER",     False, None),
            ("overall_result",    "VARCHAR(30)", True,  "'PENDING'"),
            ("rejection_reason",  "TEXT",        False, None),
            ("remarks",           "TEXT",        False, None),
            ("status",            "VARCHAR(30)", True,  "'DRAFT'"),
        ],
        "unique": ["inspection_no"],
    },
    {
        "name": "tb_inspection_line", "label": "Inspection Line", "abbr": "INSL",
        "cols": [
            ("inspection_id",    "INTEGER",       True,  None),
            ("grn_line_id",      "INTEGER",       True,  None),
            ("line_no",          "INTEGER",       True,  None),
            ("item_id",          "INTEGER",       False, None),
            ("inspected_qty",    "NUMERIC(18,3)", True,  None),
            ("accepted_qty",     "NUMERIC(18,3)", True,  "0"),
            ("rejected_qty",     "NUMERIC(18,3)", True,  "0"),
            ("rework_qty",       "NUMERIC(18,3)", True,  "0"),
            ("result",           "VARCHAR(30)",   True,  "'PENDING'"),
            ("parameter_checked","TEXT",          False, None),
            ("observations",     "TEXT",          False, None),
            ("rejection_reason", "TEXT",          False, None),
        ],
        "unique_together": ["inspection_id", "line_no"],
    },
    {
        "name": "tb_vendor_invoice_header", "label": "Vendor Invoice", "abbr": "VINV",
        "cols": [
            ("invoice_id_text",   "VARCHAR(30)",   True,  None),
            ("vendor_id",         "INTEGER",       True,  None),
            ("po_id",             "INTEGER",       False, None),
            ("contract_id",       "INTEGER",       False, None),
            ("invoice_number",    "VARCHAR(100)",  True,  None),
            ("invoice_date",      "DATE",          True,  None),
            ("gross_amount",      "NUMERIC(18,2)", True,  None),
            ("tax_amount",        "NUMERIC(18,2)", False, "0"),
            ("deduction_amount",  "NUMERIC(18,2)", False, "0"),
            ("status",            "VARCHAR(30)",   True,  "'DRAFT'"),
            ("remarks",           "TEXT",          False, None),
        ],
        "computed": [("net_payable_amount", "NUMERIC(18,2)", "gross_amount + tax_amount - deduction_amount")],
        "unique": ["invoice_id_text"],
        "unique_together": ["vendor_id", "invoice_number"],
        "idx": ["vendor_id"],
    },
    {
        "name": "tb_vendor_invoice_line", "label": "Vendor Invoice Line", "abbr": "VINVL",
        "cols": [
            ("vendor_invoice_id", "INTEGER",       True,  None),
            ("line_no",           "INTEGER",       True,  None),
            ("po_line_id",        "INTEGER",       False, None),
            ("grn_line_id",       "INTEGER",       False, None),
            ("item_id",           "INTEGER",       False, None),
            ("billed_qty",        "NUMERIC(18,3)", True,  None),
            ("accepted_qty",      "NUMERIC(18,3)", False, None),
            ("unit_rate",         "NUMERIC(18,2)", True,  None),
            ("taxable_amount",    "NUMERIC(18,2)", True,  None),
            ("tax_id",            "INTEGER",       False, None),
            ("tax_amount",        "NUMERIC(18,2)", False, "0"),
            ("line_total",        "NUMERIC(18,2)", True,  None),
            ("remarks",           "TEXT",          False, None),
        ],
        "unique_together": ["vendor_invoice_id", "line_no"],
    },
    {
        "name": "tb_invoice_match_result", "label": "Invoice Match Result", "abbr": "IMR",
        "cols": [
            ("vendor_invoice_id", "INTEGER",                  True,  None),
            ("po_id",             "INTEGER",                  False, None),
            ("grn_id",            "INTEGER",                  False, None),
            ("match_status",      "VARCHAR(30)",              True,  None),
            ("price_match_flag",  "BOOLEAN",                  False, "FALSE"),
            ("qty_match_flag",    "BOOLEAN",                  False, "FALSE"),
            ("tax_match_flag",    "BOOLEAN",                  False, "FALSE"),
            ("variance_amount",   "NUMERIC(18,2)",            False, "0"),
            ("remarks",           "TEXT",                     False, None),
            ("verified_by",       "INTEGER",                  False, None),
            ("verified_at",       "TIMESTAMP WITH TIME ZONE", False, None),
        ],
    },
    {
        "name": "tb_vendor_performance", "label": "Vendor Performance", "abbr": "VPERF",
        "cols": [
            ("vendor_id",              "INTEGER",                  True,  None),
            ("po_id",                  "INTEGER",                  False, None),
            ("contract_id",            "INTEGER",                  False, None),
            ("evaluation_period_from", "DATE",                     False, None),
            ("evaluation_period_to",   "DATE",                     False, None),
            ("delivery_score",         "NUMERIC(5,2)",             False, None),
            ("quality_score",          "NUMERIC(5,2)",             False, None),
            ("compliance_score",       "NUMERIC(5,2)",             False, None),
            ("delay_days",             "INTEGER",                  False, "0"),
            ("penalty_amount",         "NUMERIC(18,2)",            False, "0"),
            ("final_rating",           "NUMERIC(5,2)",             False, None),
            ("remarks",                "TEXT",                     False, None),
            ("action_recommendation",  "TEXT",                     False, None),
            ("evaluated_by",           "INTEGER",                  False, None),
            ("evaluated_at",           "TIMESTAMP WITH TIME ZONE", True,  "CURRENT_TIMESTAMP"),
        ],
    },
]


@router.post("/procurement-db-tables")
async def seed_procurement_db_tables(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Create all Procurement module tables in DB Designer format (tb_ prefix).
    NO foreign keys are created — add references manually later.
    Idempotent — existing tables are skipped.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    created, skipped, failed = [], [], []

    COMMON_COLS_BEFORE = [
        "id BIGSERIAL PRIMARY KEY",
        "tenant_id INTEGER",
        "entity_id INTEGER",
        "branch_id INTEGER",
    ]
    COMMON_COLS_AFTER = [
        "created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
        "updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()",
        "created_by INTEGER",
        "updated_by INTEGER",
    ]

    for tdef in _PROC_DB_TABLES:
        tname = tdef["name"]
        exists = (await db.execute(text(
            "SELECT 1 FROM information_schema.tables "
            "WHERE table_schema='public' AND table_name=:t"
        ), {"t": tname})).scalar()
        if exists:
            skipped.append(tname)
            continue

        col_defs = list(COMMON_COLS_BEFORE)
        if tdef.get("include_is_active", True):
            col_defs.append("is_active BOOLEAN DEFAULT TRUE")

        for (fname, ftype, not_null, default) in tdef.get("cols", []):
            null_clause    = " NOT NULL" if not_null else ""
            default_clause = f" DEFAULT {default}" if default else ""
            col_defs.append(f'  "{fname}" {ftype}{null_clause}{default_clause}')

        for (cname, ctype, expr) in tdef.get("computed", []):
            col_defs.append(f'  "{cname}" {ctype} GENERATED ALWAYS AS ({expr}) STORED')

        col_defs.extend(COMMON_COLS_AFTER)

        for ucol in tdef.get("unique", []):
            col_defs.append(f'  CONSTRAINT "uq_{tname}_{ucol}" UNIQUE ("{ucol}")')
        if "unique_together" in tdef:
            uc_cols = ", ".join(f'"{c}"' for c in tdef["unique_together"])
            col_defs.append(f'  CONSTRAINT "uq_{tname}_combo" UNIQUE ({uc_cols})')

        ddl = f'CREATE TABLE "{tname}" (\n  ' + ',\n  '.join(col_defs) + '\n)'
        try:
            await db.execute(text(ddl))
            await db.commit()
            created.append(tname)
        except Exception as e:
            await db.rollback()
            failed.append({"table": tname, "error": str(e)[:300]})
            continue

        for icol in tdef.get("idx", []):
            try:
                await db.execute(text(
                    f'CREATE INDEX IF NOT EXISTS "idx_{tname}_{icol}" ON "{tname}" ("{icol}")'
                ))
                await db.commit()
            except Exception:
                await db.rollback()

    return {
        "ok":      len(failed) == 0,
        "created": created,
        "skipped": skipped,
        "failed":  failed,
        "message": (
            f"{len(created)} table(s) created, {len(skipped)} already existed"
            + (f", {len(failed)} failed" if failed else "") + "."
        ),
    }


@router.post("/procurement-field-library")
async def seed_procurement_field_library(
    db: AsyncSession = Depends(get_db),
    user=Depends(get_current_user),
):
    """
    Seed the Field Library with all Procurement fields (PROC_* codes), one per
    business column across every procurement table, categorised by table.
    Derived from the same definitions used for the DB tables.
    """
    if not user.is_superuser:
        raise HTTPException(403, "Admin only")

    from app.models.config_models import CfgFieldLibrary

    r = await db.execute(
        delete(CfgFieldLibrary).where(CfgFieldLibrary.field_code.like("PROC_%"))
    )
    deleted = r.rowcount
    await db.commit()

    def _base_type(sql_type: str) -> str:
        t = sql_type.upper()
        if t.startswith("VARCHAR"):   return "VARCHAR"
        if t.startswith("NUMERIC"):   return "NUMERIC"
        if t.startswith("TIMESTAMP"): return "TIMESTAMP"
        if t.startswith("INTEGER"):   return "INTEGER"
        if t.startswith("BOOLEAN"):   return "BOOLEAN"
        if t.startswith("DATE"):      return "DATE"
        if t.startswith("TEXT"):      return "TEXT"
        return "VARCHAR"

    def _label(col: str) -> str:
        words = col.replace("_id", " id").replace("_", " ").split()
        return " ".join(w.upper() if w.lower() in ("id", "po", "grn", "uom", "emd", "pdf") else w.capitalize() for w in words)

    fields, seen = [], set()
    for order_tbl, tdef in enumerate(_PROC_DB_TABLES, start=1):
        abbr, cat = tdef["abbr"], tdef["label"]
        order = 0
        allcols = list(tdef.get("cols", [])) + [(c[0], c[1], False, None) for c in tdef.get("computed", [])]
        for (fname, ftype, not_null, _default) in allcols:
            order += 10
            code = f"PROC_{abbr}_{fname.upper()}"
            if code in seen:
                continue
            seen.add(code)
            fields.append(CfgFieldLibrary(
                field_code=code, field_label=_label(fname), data_type=_base_type(ftype),
                ref_type=None, ref_target=None, ref_filter=None,
                ref_display_fields=None, static_options=None,
                is_required=bool(not_null), show_in_list=False, show_in_form=True,
                is_common_field=False, default_value=None,
                category=cat, order_hint=order_tbl * 1000 + order, help_text=None,
            ))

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
        "message": f"Procurement field library seeded: {len(fields)} fields across {len(cats)} categories.",
    }
