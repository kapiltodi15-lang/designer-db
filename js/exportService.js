/**
 * Excel (.xlsx) Multi-Tab Area Reporting & CSV Export Service
 * Creates one Excel sheet tab per unique Area of the Firm.
 */

function normalizeAreaKey(area) {
    return String(area || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
}

function displayAreaLabel(area) {
    const cleaned = String(area || '')
        .trim()
        .replace(/\s+/g, ' ');
    return cleaned || 'Unspecified Area';
}

/**
 * Sanitizes an Area name to comply with Excel worksheet tab rules:
 * - Max 31 characters
 * - Cannot contain : \ / ? * [ ]
 * - Cannot start or end with single quote '
 * - Must be unique case-insensitively across the workbook
 */
export function sanitizeSheetName(rawArea, usedLowerSet) {
    let base = displayAreaLabel(rawArea)
        .replace(/[:\\/?*\[\]]/g, '-')
        .replace(/^'+|'+$/g, '')
        .trim();

    if (!base) {
        base = 'Area';
    }

    const MAX_LEN = 31;
    let candidate = base.slice(0, MAX_LEN).replace(/^'+|'+$/g, '').trim() || 'Area';

    if (!usedLowerSet.has(candidate.toLowerCase())) {
        usedLowerSet.add(candidate.toLowerCase());
        return candidate;
    }

    let counter = 2;
    while (counter < 1000) {
        const suffix = ` (${counter})`;
        const headMax = Math.max(1, MAX_LEN - suffix.length);
        const head = base.slice(0, headMax).replace(/^'+|'+$/g, '').trim() || 'Area';
        const nextName = `${head}${suffix}`;
        if (!usedLowerSet.has(nextName.toLowerCase())) {
            usedLowerSet.add(nextName.toLowerCase());
            return nextName;
        }
        counter += 1;
    }

    const fallback = `Area_${Date.now().toString().slice(-6)}`;
    usedLowerSet.add(fallback.toLowerCase());
    return fallback;
}

/**
 * Groups designers by Area (case-insensitive) and sorts areas alphabetically.
 */
export function groupDesignersByArea(designers) {
    const groupsMap = new Map();

    for (const item of designers || []) {
        const label = displayAreaLabel(item.area);
        const key = normalizeAreaKey(label) || 'unspecified area';

        if (!groupsMap.has(key)) {
            groupsMap.set(key, {
                key,
                areaName: label,
                items: [],
            });
        }
        groupsMap.get(key).items.push(item);
    }

    const groups = Array.from(groupsMap.values()).sort((a, b) =>
        a.areaName.localeCompare(b.areaName, undefined, { sensitivity: 'base' })
    );

    for (const group of groups) {
        group.items.sort((a, b) => {
            const firmCmp = (a.firm_name || '').localeCompare(b.firm_name || '', undefined, { sensitivity: 'base' });
            if (firmCmp !== 0) return firmCmp;
            return (a.person_name || '').localeCompare(b.person_name || '', undefined, { sensitivity: 'base' });
        });
    }

    return groups;
}

function mapRowsForSheet(items, { includeRegion = false, includeSalesPerson = false } = {}) {
    return items.map((item, idx) => {
        const row = {
            'S.No': idx + 1,
            'Name of the Person': item.person_name || '',
            'Name of the Firm': item.firm_name || '',
            'Area of the Firm': displayAreaLabel(item.area),
            'East or West': item.east_west || '',
        };
        if (includeRegion) {
            row['Location / Region'] = item.region || '';
        }
        row['Mobile Number'] = item.mobile_no || '';
        row['Address of the Firm'] = item.address || '';
        row['Remarks'] = item.remarks || '';
        if (includeSalesPerson) {
            row['Sales Person'] = item.sales_person || '';
        }
        return row;
    });
}

function getColumnWidths({ includeRegion = false, includeSalesPerson = false } = {}) {
    const cols = [
        { wch: 6 },   // S.No
        { wch: 24 },  // Name of the Person
        { wch: 28 },  // Name of the Firm
        { wch: 20 },  // Area of the Firm
        { wch: 13 },  // East or West
    ];
    if (includeRegion) {
        cols.push({ wch: 28 }); // Location / Region
    }
    cols.push(
        { wch: 16 },  // Mobile Number
        { wch: 38 },  // Address of the Firm
        { wch: 34 },  // Remarks
    );
    if (includeSalesPerson) {
        cols.push({ wch: 18 });
    }
    return cols;
}

/**
 * Downloads an Excel (.xlsx) workbook where each unique Area is created as its own sheet tab.
 */
export function exportDesignersByAreaToExcel(designers, { includeSummarySheet = false, filePrefix = 'Interior_Designers_Area_Wise' } = {}) {
    if (!Array.isArray(designers) || designers.length === 0) {
        throw new Error('No interior designer entries available to export.');
    }
    if (typeof window === 'undefined' || typeof window.XLSX === 'undefined') {
        throw new Error('Excel library (SheetJS) is still loading or unavailable offline.');
    }

    const XLSX = window.XLSX;
    const workbook = XLSX.utils.book_new();
    const usedSheetNames = new Set();

    const groups = groupDesignersByArea(designers);
    const includeRegion = designers.some((d) => String(d.region || '').trim().length > 0);
    const includeSalesPerson = designers.some((d) => String(d.sales_person || '').trim().length > 0);

    // Reserve summary sheet name first if requested
    const summaryTabName = includeSummarySheet ? sanitizeSheetName('Area Summary', usedSheetNames) : null;

    // Assign sheet tab names to each Area and build worksheets
    const areaSheets = groups.map((group) => {
        const sheetName = sanitizeSheetName(group.areaName, usedSheetNames);
        const rows = mapRowsForSheet(group.items, { includeRegion, includeSalesPerson });
        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!cols'] = getColumnWidths({ includeRegion, includeSalesPerson });
        return { group, sheetName, ws };
    });

    if (includeSummarySheet && summaryTabName) {
        const summaryRows = areaSheets.map(({ group, sheetName }, idx) => {
            const eastCount = group.items.filter((i) => i.east_west === 'East').length;
            const westCount = group.items.filter((i) => i.east_west === 'West').length;
            const otherCount = group.items.length - eastCount - westCount;
            return {
                'S.No': idx + 1,
                'Area of the Firm': group.areaName,
                'Excel Sheet Tab': sheetName,
                'Total Designers': group.items.length,
                'East': eastCount,
                'West': westCount,
                'Not Specified': otherCount,
            };
        });

        summaryRows.push({
            'S.No': '',
            'Area of the Firm': 'TOTAL',
            'Excel Sheet Tab': `${areaSheets.length} Area Tabs`,
            'Total Designers': designers.length,
            'East': designers.filter((i) => i.east_west === 'East').length,
            'West': designers.filter((i) => i.east_west === 'West').length,
            'Not Specified': designers.filter((i) => !i.east_west).length,
        });

        const summaryWs = XLSX.utils.json_to_sheet(summaryRows);
        summaryWs['!cols'] = [
            { wch: 6 },
            { wch: 24 },
            { wch: 24 },
            { wch: 16 },
            { wch: 10 },
            { wch: 10 },
            { wch: 15 },
        ];
        XLSX.utils.book_append_sheet(workbook, summaryWs, summaryTabName);
    }

    for (const { sheetName, ws } of areaSheets) {
        XLSX.utils.book_append_sheet(workbook, ws, sheetName);
    }

    const dateTag = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `${filePrefix}_${dateTag}.xlsx`);

    return {
        areaCount: areaSheets.length,
        totalRows: designers.length,
        sheetNames: areaSheets.map((s) => s.sheetName),
    };
}

export function exportDesignersToCsv(designers) {
    if (!Array.isArray(designers) || designers.length === 0) {
        throw new Error('No interior designer entries available to export.');
    }

    const includeRegion = designers.some((d) => String(d.region || '').trim().length > 0);
    const includeSalesPerson = designers.some((d) => String(d.sales_person || '').trim().length > 0);
    const sorted = [...designers].sort((a, b) => {
        const areaCmp = displayAreaLabel(a.area).localeCompare(displayAreaLabel(b.area), undefined, { sensitivity: 'base' });
        if (areaCmp !== 0) return areaCmp;
        return (a.firm_name || '').localeCompare(b.firm_name || '', undefined, { sensitivity: 'base' });
    });

    const rows = mapRowsForSheet(sorted, { includeRegion, includeSalesPerson });
    const headers = Object.keys(rows[0]);
    const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

    const csvLines = [
        headers.map(escapeCell).join(','),
        ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
    ];

    const blob = new Blob([csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateTag = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `Interior_Designers_${dateTag}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}
