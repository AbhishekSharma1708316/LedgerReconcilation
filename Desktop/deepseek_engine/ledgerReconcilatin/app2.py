import streamlit as st
import openpyxl
from openpyxl.styles import PatternFill, Font, Alignment, Border, Side
from openpyxl.utils import get_column_letter
import pandas as pd
import plotly.express as px
from datetime import datetime, timedelta, date
import re
from io import BytesIO
from copy import copy

# ─── CONSTANTS ─────────────────────────────────────────────────────────
VCHTYPE_MIRROR_MAP = {
    # Standard pairs
    "EXPENSES-JV": "INCOME-JV",
    "INCOME-JV": "EXPENSES-JV",
    "PAYMENT": "RECEIPT",
    "RECEIPT": "PAYMENT",
    "JOURNAL": "JOURNAL",
    "RESERVE BANK OF INDIA": "RESERVE BANK OF INDIA",
    # Purchase/Sales — core new pair found in actual data
    "PURCHASE": "SALES",
    "SALES": "PURCHASE",
    "PURCHASE - GST": "SALES- GST",
    "SALES- GST": "PURCHASE - GST",
    "CREDIT NOTE": "DEBIT NOTE",
    "DEBIT NOTE": "CREDIT NOTE",
    # Bank of India variants (correct spelling)
    "BANK OF INDIA SER TAX A/C PAYMENT":  "BANK OF INDIA SER TAX A/C RECEIPT",
    "BANK OF INDIA SER TAX A/C RECEIPT":  "BANK OF INDIA SER TAX A/C PAYMENT",
    "BANK OF INDIA CURR A/C PAYMENT":     "BANK OF INDIA CURR A/C RECEIPT",
    "BANK OF INDIA CURR A/C RECEIPT":     "BANK OF INDIA CURR A/C PAYMENT",
    "BANK OF INDIA CURR. A/C PAYMENT":    "BANK OF INDIA CURR. A/C RECEIPT",
    "BANK OF INDIA CURR. A/C RECEIPT":    "BANK OF INDIA CURR. A/C PAYMENT",
    "BANK OF INDIA 173 PAYMENT":          "BANK OF INDIA 173 RECEIPT",
    "BANK OF INDIA 173 RECEIPT":          "BANK OF INDIA 173 PAYMENT",
    # Typo variants — RECIEPT (missing I) found in actual data
    "BANK OF INDIA SER TAX A/C RECIEPT":  "BANK OF INDIA SER TAX A/C PAYMENT",
    "BANK OF INDIA CURR. A/C RECIEPT":    "BANK OF INDIA CURR. A/C PAYMENT",
    "BANK OF INDIA CURR A/C RECIEPT":     "BANK OF INDIA CURR A/C PAYMENT",
}

# ─── PARSING FUNCTIONS ────────────────────────────────────────────────
def parse_date(val):
    """Parse a date value from Excel. Returns date object, 'Educational', or None."""
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    if isinstance(val, str):
        val_stripped = val.strip()
        if val_stripped.upper() == "EDUCATIONAL":
            return "Educational"
        # Try DD-MMM-YY format
        try:
            return datetime.strptime(val_stripped, "%d-%b-%y").date()
        except ValueError:
            pass
        # Try other common formats
        for fmt in ["%d-%m-%Y", "%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y"]:
            try:
                return datetime.strptime(val_stripped, fmt).date()
            except ValueError:
                continue
    return None

def parse_amount(val):
    """Parse amount from various formats. Returns float or None."""
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    if isinstance(val, str):
        # Remove ₹, commas, spaces, Dr/Cr suffix
        cleaned = val.strip()
        cleaned = cleaned.replace("₹", "").replace(",", "").replace(" ", "")
        # Remove Dr/Cr suffix
        cleaned = re.sub(r'(Dr|Cr)$', '', cleaned, flags=re.IGNORECASE)
        try:
            return float(cleaned)
        except ValueError:
            return None
    return None

# ─── SHEET CLEANING ───────────────────────────────────────────────────
def find_header_row(ws):
    """Find the row where column A equals 'Date'."""
    for row in range(1, ws.max_row + 1):
        cell_val = ws.cell(row=row, column=1).value
        if cell_val is not None and str(cell_val).strip().upper() == "DATE":
            return row
    return None

def extract_clean_rows(ws):
    """Extract and clean all transaction rows from a worksheet."""
    header_row = find_header_row(ws)
    if header_row is None:
        return []
    
    # Normalise raw header names → standard keys (handles both L1 and L2 formats)
    RAW_HEADER_MAP = {
        "DATE": "DATE",
        "DR/CR": "DRCR", "DRCR": "DRCR", "DR CR": "DRCR",
        "PARTICULARS": "PARTICULARS", "PARTICULARS (NARRATION)": "PARTICULARS",
        "NARRATION": "PARTICULARS",
        "VCH TYPE": "VCHTYPE", "VCHTYPE": "VCHTYPE", "VOUCHER TYPE": "VCHTYPE",
        "VCH NO.": "VCHNO", "VCH NO": "VCHNO", "VCHNO": "VCHNO",
        "VOUCHER NO": "VCHNO", "VOUCHER NO.": "VCHNO",
        "DEBIT": "DEBIT", "DEBIT (\u20b9)": "DEBIT", "DEBIT (RS)": "DEBIT",
        "CREDIT": "CREDIT", "CREDIT (\u20b9)": "CREDIT", "CREDIT (RS)": "CREDIT",
        "BALANCE": "BALANCE", "BALANCE (\u20b9)": "BALANCE", "BALANCE (RS)": "BALANCE",
    }

    headers = {}
    for col in range(1, ws.max_column + 1):
        cell_val = ws.cell(row=header_row, column=col).value
        if cell_val is not None:
            raw = str(cell_val).strip().upper()
            std = RAW_HEADER_MAP.get(raw)
            if std:
                headers[std] = col

    # L1 has no DrCr column — mark as None so reads return empty string
    if "DRCR" not in headers:
        headers["DRCR"] = None

    required_cols = ["DATE", "PARTICULARS", "VCHTYPE", "VCHNO", "DEBIT", "CREDIT"]
    if not all(col in headers for col in required_cols):
        return []

    has_balance = "BALANCE" in headers
    
    rows = []
    for row in range(header_row + 1, ws.max_row + 1):
        try:
            date_val = ws.cell(row=row, column=headers["DATE"]).value
            drcr_val = ws.cell(row=row, column=headers["DRCR"]).value if headers["DRCR"] else None
            particulars_val = ws.cell(row=row, column=headers["PARTICULARS"]).value
            vchtype_val = ws.cell(row=row, column=headers["VCHTYPE"]).value
            vchno_val = ws.cell(row=row, column=headers["VCHNO"]).value
            debit_val = ws.cell(row=row, column=headers["DEBIT"]).value
            credit_val = ws.cell(row=row, column=headers["CREDIT"]).value
            balance_val = ws.cell(row=row, column=headers["BALANCE"]).value if has_balance else None
            
            # Parse values
            parsed_date = parse_date(date_val)
            debit = parse_amount(debit_val)
            credit = parse_amount(credit_val)
            balance = parse_amount(balance_val)
            
            # Skip if not a valid transaction
            if parsed_date is None:
                continue
            if particulars_val is None:
                continue
            
            particulars = str(particulars_val).strip().upper()
            vchtype = str(vchtype_val).strip().upper() if vchtype_val else ""
            vchno = str(vchno_val).strip() if vchno_val else ""
            drcr = str(drcr_val).strip().upper() if drcr_val else ""
            
            # Skip opening/closing balance
            if particulars in ["OPENING BALANCE", "CLOSING BALANCE"]:
                continue
            # Skip rows with no VchNo AND no VchType — these are stray balance rows
            if not vchno.strip() and not vchtype.strip():
                continue
            
            # Skip rows with no amount
            if (debit is None or debit == 0) and (credit is None or credit == 0):
                continue
            
            rows.append({
                "Date": parsed_date,
                "DrCr": drcr,
                "Particulars": particulars,
                "VchType": vchtype,
                "VchNo": vchno,
                "Debit": debit if debit else 0.0,
                "Credit": credit if credit else 0.0,
                "Balance": balance if balance else 0.0,
            })
        except Exception:
            continue
    
    return rows

# ─── VCHTYPE MIRROR CHECK ─────────────────────────────────────────────
def is_vchtype_mirror(t1, t2):
    """Check if two VchTypes are mirror pairs."""
    if t1 == t2:
        return True
    if t1 in VCHTYPE_MIRROR_MAP and VCHTYPE_MIRROR_MAP[t1] == t2:
        return True
    if t2 in VCHTYPE_MIRROR_MAP and VCHTYPE_MIRROR_MAP[t2] == t1:
        return True
    # Check PAYMENT/RECEIPT variants
    if "PAYMENT" in t1 and "RECEIPT" in t2:
        base1 = t1.replace("PAYMENT", "").strip()
        base2 = t2.replace("RECEIPT", "").strip()
        if base1 == base2:
            return True
    if "RECEIPT" in t1 and "PAYMENT" in t2:
        base1 = t1.replace("RECEIPT", "").strip()
        base2 = t2.replace("PAYMENT", "").strip()
        if base1 == base2:
            return True
    return False

# ─── MATCHING LAYERS ──────────────────────────────────────────────────
def match_date_amount(l1_rows, l2_rows, date_tol=0):
    """Layer 0: Match purely on Date (exact) + Amount mirror. No VchNo or VchType needed.
    This handles ledgers where each party uses their own VchNo numbering system."""
    matched = []
    used_l1 = set()
    used_l2 = set()

    for i, l1 in enumerate(l1_rows):
        if i in used_l1:
            continue
        best_j = None
        best_diff = float('inf')

        for j, l2 in enumerate(l2_rows):
            if j in used_l2:
                continue
            # Amount mirror: L1 Debit == L2 Credit  OR  L1 Credit == L2 Debit
            amount_ok = (
                (round(l1["Debit"], 2) == round(l2["Credit"], 2) and round(l1["Debit"], 2) != 0) or
                (round(l1["Credit"], 2) == round(l2["Debit"], 2) and round(l1["Credit"], 2) != 0)
            )
            if not amount_ok:
                continue
            # Date check
            d1 = l1["Date"]
            d2 = l2["Date"]
            if d1 == "Educational" or d2 == "Educational":
                diff = 0
            elif isinstance(d1, date) and isinstance(d2, date):
                diff = abs((d1 - d2).days)
            else:
                continue
            if diff <= date_tol and diff < best_diff:
                best_diff = diff
                best_j = j

        if best_j is not None:
            matched.append((l1_rows[i], l2_rows[best_j], "DATE_AMOUNT_MATCH"))
            used_l1.add(i)
            used_l2.add(best_j)

    unmatched_l1 = [r for i, r in enumerate(l1_rows) if i not in used_l1]
    unmatched_l2 = [r for j, r in enumerate(l2_rows) if j not in used_l2]
    return matched, unmatched_l1, unmatched_l2


def match_exact(l1_rows, l2_rows):
    """Layer 1: Exact match on VchNo + Amount + VchType."""
    matched = []
    used_l1 = set()
    used_l2 = set()
    
    for i, l1 in enumerate(l1_rows):
        if i in used_l1:
            continue
        for j, l2 in enumerate(l2_rows):
            if j in used_l2:
                continue
            if not l1["VchNo"] or not l2["VchNo"]:
                continue
            if l1["VchNo"].strip() != l2["VchNo"].strip():
                continue
            if not is_vchtype_mirror(l1["VchType"], l2["VchType"]):
                continue
            # Check amount mirror
            if (round(l1["Debit"], 2) == round(l2["Credit"], 2) and 
                round(l1["Credit"], 2) == round(l2["Debit"], 2)):
                matched.append((l1, l2, "EXACT_MATCH"))
                used_l1.add(i)
                used_l2.add(j)
                break
    
    unmatched_l1 = [r for i, r in enumerate(l1_rows) if i not in used_l1]
    unmatched_l2 = [r for j, r in enumerate(l2_rows) if j not in used_l2]
    return matched, unmatched_l1, unmatched_l2

def match_amount_date(l1_rows, l2_rows, date_tol=2):
    """Layer 2: Match on Amount + Date proximity + VchType."""
    matched = []
    used_l1 = set()
    used_l2 = set()
    
    for i, l1 in enumerate(l1_rows):
        if i in used_l1:
            continue
        best_j = None
        best_date_diff = float('inf')
        
        for j, l2 in enumerate(l2_rows):
            if j in used_l2:
                continue
            if not is_vchtype_mirror(l1["VchType"], l2["VchType"]):
                continue
            
            # Check amount mirror
            if not (round(l1["Debit"], 2) == round(l2["Credit"], 2) and 
                    round(l1["Credit"], 2) == round(l2["Debit"], 2)):
                continue
            
            # Check date proximity
            d1 = l1["Date"]
            d2 = l2["Date"]
            
            # Skip date check for Educational dates
            if d1 == "Educational" or d2 == "Educational":
                if best_j is None:
                    best_j = j
                continue
            
            if isinstance(d1, date) and isinstance(d2, date):
                diff = abs((d1 - d2).days)
                if diff <= date_tol and diff < best_date_diff:
                    best_date_diff = diff
                    best_j = j
        
        if best_j is not None:
            matched.append((l1_rows[i], l2_rows[best_j], "AMOUNT_DATE_MATCH"))
            used_l1.add(i)
            used_l2.add(best_j)
    
    unmatched_l1 = [r for i, r in enumerate(l1_rows) if i not in used_l1]
    unmatched_l2 = [r for j, r in enumerate(l2_rows) if j not in used_l2]
    return matched, unmatched_l1, unmatched_l2

def match_amount_only(l1_rows, l2_rows):
    """Layer 3: Match on Amount only + VchType, pick closest date."""
    matched = []
    used_l1 = set()
    used_l2 = set()
    
    for i, l1 in enumerate(l1_rows):
        if i in used_l1:
            continue
        candidates = []
        
        for j, l2 in enumerate(l2_rows):
            if j in used_l2:
                continue
            if not is_vchtype_mirror(l1["VchType"], l2["VchType"]):
                continue
            if not (round(l1["Debit"], 2) == round(l2["Credit"], 2) and 
                    round(l1["Credit"], 2) == round(l2["Debit"], 2)):
                continue
            candidates.append(j)
        
        if candidates:
            # Pick the one with closest date
            best_j = candidates[0]
            best_diff = float('inf')
            d1 = l1["Date"]
            
            for j in candidates:
                d2 = l2_rows[j]["Date"]
                if d1 == "Educational" or d2 == "Educational":
                    diff = 0
                elif isinstance(d1, date) and isinstance(d2, date):
                    diff = abs((d1 - d2).days)
                else:
                    diff = 0
                if diff < best_diff:
                    best_diff = diff
                    best_j = j
            
            matched.append((l1_rows[i], l2_rows[best_j], "AMOUNT_ONLY_MATCH"))
            used_l1.add(i)
            used_l2.add(best_j)
    
    unmatched_l1 = [r for i, r in enumerate(l1_rows) if i not in used_l1]
    unmatched_l2 = [r for j, r in enumerate(l2_rows) if j not in used_l2]
    return matched, unmatched_l1, unmatched_l2

# ─── RECONCILE SINGLE SHEET ───────────────────────────────────────────
def reconcile_sheet(l1_rows, l2_rows, date_tol=2):
    """Run all matching layers on one entity's data."""
    # Layer 0: Date + Amount (handles different VchNo systems between parties)
    matched0, l1_rem, l2_rem = match_date_amount(l1_rows, l2_rows, date_tol=0)

    # Layer 1: Exact VchNo + Amount + VchType (same-party VchNo systems)
    matched1, l1_rem, l2_rem = match_exact(l1_rem, l2_rem)

    # Layer 2: Amount + Date window (no VchNo)
    matched2, l1_rem, l2_rem = match_amount_date(l1_rem, l2_rem, date_tol)

    # Layer 3: Amount only (no date restriction)
    matched3, l1_rem, l2_rem = match_amount_only(l1_rem, l2_rem)

    # Combine results
    all_matched = matched0 + matched1 + matched2 + matched3
    
    # Mark unmatched
    for r in l1_rem:
        r["_match_type"] = "UNMATCHED"
        r["_side"] = "L1"
    for r in l2_rem:
        r["_match_type"] = "UNMATCHED"
        r["_side"] = "L2"
    
    return {
        "matched": all_matched,
        "only_l1": l1_rem,
        "only_l2": l2_rem,
    }

# ─── BUILD EXCEL REPORT ───────────────────────────────────────────────
def build_report(all_results):
    """Build the final Excel workbook with all sheets."""
    wb = openpyxl.Workbook()
    
    # Styles
    green_fill = PatternFill(start_color="C6EFCE", end_color="C6EFCE", fill_type="solid")
    yellow_fill = PatternFill(start_color="FFEB9C", end_color="FFEB9C", fill_type="solid")
    orange_fill = PatternFill(start_color="FCD5B4", end_color="FCD5B4", fill_type="solid")
    red_fill = PatternFill(start_color="FFC7CE", end_color="FFC7CE", fill_type="solid")
    header_fill = PatternFill(start_color="1F4E79", end_color="1F4E79", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF", size=11)
    header_alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    thin_border = Border(
        left=Side(style='thin'),
        right=Side(style='thin'),
        top=Side(style='thin'),
        bottom=Side(style='thin')
    )
    
    def style_header(ws, num_cols):
        for col in range(1, num_cols + 1):
            cell = ws.cell(row=1, column=col)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = header_alignment
            cell.border = thin_border
    
    def auto_width(ws, max_width=50):
        for col in ws.columns:
            max_len = 0
            col_letter = get_column_letter(col[0].column)
            for cell in col:
                if cell.value:
                    max_len = max(max_len, len(str(cell.value)))
            adjusted_width = min(max_len + 2, max_width)
            ws.column_dimensions[col_letter].width = max(adjusted_width, 10)
    
    # ── Sheet 1: Matched ──
    ws_matched = wb.active
    ws_matched.title = "Matched"
    headers_matched = [
        "Entity", "L1_Date", "L1_DrCr", "L1_Particulars", "L1_VchType",
        "L1_VchNo", "L1_Debit", "L1_Credit",
        "L2_Date", "L2_DrCr", "L2_Particulars", "L2_VchType",
        "L2_VchNo", "L2_Debit", "L2_Credit", "MatchType"
    ]
    ws_matched.append(headers_matched)
    style_header(ws_matched, len(headers_matched))
    
    row_num = 2
    for entity, result in all_results.items():
        for l1, l2, match_type in result["matched"]:
            row_data = [
                entity,
                str(l1["Date"]) if l1["Date"] != "Educational" else "Educational",
                l1["DrCr"], l1["Particulars"], l1["VchType"], l1["VchNo"],
                l1["Debit"], l1["Credit"],
                str(l2["Date"]) if l2["Date"] != "Educational" else "Educational",
                l2["DrCr"], l2["Particulars"], l2["VchType"], l2["VchNo"],
                l2["Debit"], l2["Credit"],
                match_type
            ]
            ws_matched.append(row_data)
            
            # Apply color
            fill_map = {
                "EXACT_MATCH": green_fill,
                "AMOUNT_DATE_MATCH": yellow_fill,
                "AMOUNT_ONLY_MATCH": orange_fill,
            }
            fill = fill_map.get(match_type, None)
            if fill:
                for col in range(1, len(row_data) + 1):
                    ws_matched.cell(row=row_num, column=col).fill = fill
                    ws_matched.cell(row=row_num, column=col).border = thin_border
            row_num += 1
    
    ws_matched.freeze_panes = "A2"
    auto_width(ws_matched)
    
    # ── Sheet 2: Only_In_L1 ──
    ws_l1 = wb.create_sheet("Only_In_L1")
    headers_l1 = ["Entity", "Date", "DrCr", "Particulars", "VchType", "VchNo", "Debit", "Credit", "Balance", "Reason"]
    ws_l1.append(headers_l1)
    style_header(ws_l1, len(headers_l1))
    
    row_num = 2
    for entity, result in all_results.items():
        for r in result["only_l1"]:
            row_data = [
                entity,
                str(r["Date"]) if r["Date"] != "Educational" else "Educational",
                r["DrCr"], r["Particulars"], r["VchType"], r["VchNo"],
                r["Debit"], r["Credit"], r["Balance"],
                "No matching transaction found in counterparty ledger"
            ]
            ws_l1.append(row_data)
            for col in range(1, len(row_data) + 1):
                ws_l1.cell(row=row_num, column=col).fill = red_fill
                ws_l1.cell(row=row_num, column=col).border = thin_border
            row_num += 1
    
    ws_l1.freeze_panes = "A2"
    auto_width(ws_l1)
    
    # ── Sheet 3: Only_In_L2 ──
    ws_l2 = wb.create_sheet("Only_In_L2")
    headers_l2 = ["Entity", "Date", "DrCr", "Particulars", "VchType", "VchNo", "Debit", "Credit", "Balance", "Reason"]
    ws_l2.append(headers_l2)
    style_header(ws_l2, len(headers_l2))
    
    row_num = 2
    for entity, result in all_results.items():
        for r in result["only_l2"]:
            row_data = [
                entity,
                str(r["Date"]) if r["Date"] != "Educational" else "Educational",
                r["DrCr"], r["Particulars"], r["VchType"], r["VchNo"],
                r["Debit"], r["Credit"], r["Balance"],
                "No matching transaction found in NFDC ledger"
            ]
            ws_l2.append(row_data)
            for col in range(1, len(row_data) + 1):
                ws_l2.cell(row=row_num, column=col).fill = red_fill
                ws_l2.cell(row=row_num, column=col).border = thin_border
            row_num += 1
    
    ws_l2.freeze_panes = "A2"
    auto_width(ws_l2)
    
    # ── Sheet 4: Summary ──
    ws_summary = wb.create_sheet("Summary")
    headers_summary = ["Entity", "L1_Total", "L2_Total", "Matched", "Only_L1", "Only_L2", "Match_Rate%"]
    ws_summary.append(headers_summary)
    style_header(ws_summary, len(headers_summary))
    
    row_num = 2
    for entity, result in all_results.items():
        l1_total = len(result["matched"]) + len(result["only_l1"])
        l2_total = len(result["matched"]) + len(result["only_l2"])
        matched_count = len(result["matched"])
        only_l1 = len(result["only_l1"])
        only_l2 = len(result["only_l2"])
        match_rate = round((matched_count / l1_total * 100), 2) if l1_total > 0 else 0
        
        row_data = [entity, l1_total, l2_total, matched_count, only_l1, only_l2, match_rate]
        ws_summary.append(row_data)
        for col in range(1, len(row_data) + 1):
            ws_summary.cell(row=row_num, column=col).border = thin_border
        row_num += 1
    
    ws_summary.freeze_panes = "A2"
    auto_width(ws_summary)
    
    return wb

# ─── STREAMLIT UI ─────────────────────────────────────────────────────
def main():
    st.set_page_config(page_title="Ledger Reconciliation Engine", layout="wide")
    
    st.title("📊 Ledger Reconciliation Engine")
    st.markdown("### Rule-based matching for NFDC ↔ Counterparty ledgers")
    
    # Sidebar
    with st.sidebar:
        st.header("⚙️ Matching Settings")
        date_tolerance = st.slider("Date Tolerance (days)", 0, 7, 2)
        amount_precision = st.slider("Amount Decimal Places", 0, 2, 2)
        show_unmatched_only = st.checkbox("Show Unmatched Only", value=False)
        
        st.markdown("---")
        st.markdown("**Instructions:**")
        st.markdown("""
        1. Upload both ledger files
        2. Click 'Run Reconciliation'
        3. Download the Excel report
        """)
    
    # File uploaders
    col1, col2 = st.columns(2)
    with col1:
        file1 = st.file_uploader("Upload Ledger 1 (NFDC)", type=["xlsx", "xls"], key="file1")
    with col2:
        file2 = st.file_uploader("Upload Ledger 2 (Counterparty)", type=["xlsx", "xls"], key="file2")
    
    # Run button
    run_disabled = file1 is None or file2 is None
    run_btn = st.button("🚀 Run Reconciliation", disabled=run_disabled, type="primary")
    
    if run_btn and file1 and file2:
        try:
            # Load workbooks
            wb1 = openpyxl.load_workbook(file1, data_only=True)
            wb2 = openpyxl.load_workbook(file2, data_only=True)
            
            sheets1 = set(wb1.sheetnames)
            sheets2 = set(wb2.sheetnames)
            common_sheets = sheets1.intersection(sheets2)
            
            if not common_sheets:
                st.error("No common sheet names found between the two files.")
                return
            
            # Warn about missing sheets
            missing_in_l2 = sheets1 - sheets2
            missing_in_l1 = sheets2 - sheets1
            if missing_in_l2:
                st.warning(f"Sheets in Ledger 1 but not in Ledger 2: {', '.join(missing_in_l2)}")
            if missing_in_l1:
                st.warning(f"Sheets in Ledger 2 but not in Ledger 1: {', '.join(missing_in_l1)}")
            
            # Progress bar
            progress_bar = st.progress(0)
            status_text = st.empty()
            
            all_results = {}
            total_sheets = len(common_sheets)
            
            for idx, sheet_name in enumerate(common_sheets):
                status_text.text(f"Processing: {sheet_name} ({idx + 1}/{total_sheets})")
                
                try:
                    ws1 = wb1[sheet_name]
                    ws2 = wb2[sheet_name]
                    
                    l1_rows = extract_clean_rows(ws1)
                    l2_rows = extract_clean_rows(ws2)
                    
                    if not l1_rows and not l2_rows:
                        st.info(f"Sheet '{sheet_name}' has no valid transactions after cleaning. Skipping.")
                        progress_bar.progress((idx + 1) / total_sheets)
                        continue
                    
                    if not l1_rows:
                        st.info(f"Sheet '{sheet_name}' has no valid transactions in Ledger 1. Skipping.")
                        progress_bar.progress((idx + 1) / total_sheets)
                        continue
                    
                    if not l2_rows:
                        st.info(f"Sheet '{sheet_name}' has no valid transactions in Ledger 2. Skipping.")
                        progress_bar.progress((idx + 1) / total_sheets)
                        continue
                    
                    result = reconcile_sheet(l1_rows, l2_rows, date_tolerance)
                    all_results[sheet_name] = result
                    
                except Exception as e:
                    st.error(f"Error processing sheet '{sheet_name}': {str(e)}")
                
                progress_bar.progress((idx + 1) / total_sheets)
            
            status_text.text("✅ Reconciliation complete!")
            
            if not all_results:
                st.warning("No sheets were successfully processed.")
                return
            
            # ── Display Summary ──
            st.markdown("---")
            st.header("📋 Summary Report")
            
            summary_data = []
            total_matched = 0
            total_only_l1 = 0
            total_only_l2 = 0
            
            for entity, result in all_results.items():
                l1_total = len(result["matched"]) + len(result["only_l1"])
                l2_total = len(result["matched"]) + len(result["only_l2"])
                matched_count = len(result["matched"])
                only_l1 = len(result["only_l1"])
                only_l2 = len(result["only_l2"])
                match_rate = round((matched_count / l1_total * 100), 2) if l1_total > 0 else 0
                
                summary_data.append({
                    "Entity": entity,
                    "L1 Total": l1_total,
                    "L2 Total": l2_total,
                    "Matched": matched_count,
                    "Only in L1": only_l1,
                    "Only in L2": only_l2,
                    "Match Rate %": match_rate
                })
                
                total_matched += matched_count
                total_only_l1 += only_l1
                total_only_l2 += only_l2
            
            df_summary = pd.DataFrame(summary_data)
            
            # Add totals row
            total_l1 = df_summary["L1 Total"].sum()
            total_l2 = df_summary["L2 Total"].sum()
            total_match_rate = round((total_matched / total_l1 * 100), 2) if total_l1 > 0 else 0
            totals_row = pd.DataFrame([{
                "Entity": "TOTAL",
                "L1 Total": total_l1,
                "L2 Total": total_l2,
                "Matched": total_matched,
                "Only in L1": total_only_l1,
                "Only in L2": total_only_l2,
                "Match Rate %": total_match_rate
            }])
            df_summary = pd.concat([df_summary, totals_row], ignore_index=True)
            
            st.dataframe(df_summary, use_container_width=True, hide_index=True)
            
            # ── Pie Chart ──
            st.markdown("---")
            st.header("📊 Overall Distribution")
            
            chart_data = pd.DataFrame({
                "Category": ["Matched", "Only in Ledger 1", "Only in Ledger 2"],
                "Count": [total_matched, total_only_l1, total_only_l2]
            })
            
            fig = px.pie(chart_data, values="Count", names="Category", 
                         title="Transaction Distribution",
                         color_discrete_sequence=["#2ECC71", "#E74C3C", "#F39C12"])
            fig.update_traces(textposition="inside", textinfo="percent+label")
            st.plotly_chart(fig, use_container_width=True)
            
            # ── Download Button ──
            st.markdown("---")
            output = BytesIO()
            wb_output = build_report(all_results)
            wb_output.save(output)
            output.seek(0)
            
            st.download_button(
                label="📥 Download Full Excel Report",
                data=output,
                file_name="reconciliation_report.xlsx",
                mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                type="primary"
            )
            
        except Exception as e:
            st.error(f"An error occurred: {str(e)}")
            st.exception(e)

if __name__ == "__main__":
    main()