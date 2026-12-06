/**
 * Sheet-Wise Excel (.xlsx / .xls) Import Parser & Mapper
 * Reads multi-tab Excel workbooks where each sheet tab represents a Location / Region,
 * auto-detects headers, maps each sheet to REGION_FILTER_OPTIONS, and prepares rows for bulk insert.
 */

import { REGION_FILTER_OPTIONS } from './config.js?v=7';
import { normalizeAreaText, normalizePhoneDigits } from './designerService.js?v=7';

const HEADER_ALIASES = {
    person_name: [
        'name of the person', 'person name', 'name of person', 'contact person',
        'designer name', 'interior designer', 'client name', 'person', 'contact name',
        'principal', 'architect', 'name',
    ],
    firm_name: [
        'name of the firm', 'firm name', 'name of firm', 'interior firm',
        'company name', 'company', 'firm', 'studio name', 'studio',
        'organization', 'organisation', 'business name',
    ],
    area: [
        'area of the firm', 'area of firm', 'area', 'locality', 'suburb',
        'location', 'place', 'vicinity',
    ],
    east_west: [
        'east or west', 'east / west', 'east/west', 'e/w', 'e or w',
        'zone', 'side', 'direction',
    ],
    region: [
        'location / region', 'location/region', 'region', 'corridor', 'zone group',
    ],
    mobile_no: [
        'mobile number', 'mobile no', 'mobile no.', 'mobile', 'phone number',
        'phone no', 'phone no.', 'phone', 'contact no', 'contact no.',
        'contact number', 'cell', 'whatsapp', 'whatsapp no', 'tel', 'telephone',
    ],
    address: [
        'address of the firm', 'address of firm', 'office address', 'full address',
        'address', 'addr', 'location address',
    ],
    remarks: [
        'remarks', 'remark', 'notes', 'note', 'comments', 'comment',
        'description', 'feedback', 'status',
    ],
};

function cleanHeaderToken(val) {
    return String(val || '')
        .trim()
        .toLowerCase()
        .replace(/[_-]+/g, ' ')
        .replace(/[.:*#()]/g, '')
        .replace(/\s+/g, ' ');
}

function cleanSlug(text) {
    return String(text || '')
        .trim()
        .toLowerCase()
        .replace(/&/g, 'and')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

/**
 * Maps an Excel sheet tab name to the closest option in REGION_FILTER_OPTIONS.
 */
export function matchSheetNameToRegion(sheetName) {
    const raw = String(sheetName || '').trim();
    if (!raw) return '';

    const slug = cleanSlug(raw);
    if (!slug) return '';

    // 1. Exact or normalized slug match
    for (const opt of REGION_FILTER_OPTIONS) {
        if (cleanSlug(opt) === slug) return opt;
    }

    // 2. Specific corridor / abbreviation rules
    if (slug.includes('no address') || slug === 'no add' || slug === 'missing address') {
        return 'No Addresses';
    }
    if (slug.includes('mahim') || slug.includes('town') || slug.includes('sobo') || slug.includes('south mumbai') || slug.includes('dadar') || slug.includes('worli') || slug.includes('lower parel')) {
        return 'Up To Mahim Town';
    }
    if (slug.includes('bandra') || slug.includes('khar') || slug.includes('santacruz') || slug.includes('santa cruz') || slug.includes('bkc')) {
        return 'Bandra / Khar / Santacruz';
    }
    if (slug.includes('juhu') || slug.includes('vile parle') || slug.includes('vileparle') || slug.includes('parle')) {
        return 'Juhu / Vile Parle East & West';
    }
    if (slug.includes('andheri') && (slug.includes('east') || slug.endsWith(' e') || slug.includes(' andheri e'))) {
        return 'Andheri East';
    }
    if (slug.includes('andheri') && (slug.includes('west') || slug.endsWith(' w') || slug.includes(' andheri w'))) {
        return 'Andheri West';
    }
    if (slug.includes('goregaon') || slug.includes('kandivali') || slug.includes('kandivli') || slug.includes('malad')) {
        return 'Goregaon / Kandivali / Malad';
    }
    if (slug.includes('borivali') || slug.includes('borivli')) {
        return 'Borivali';
    }
    if (slug.includes('bhayander') || slug.includes('bhayandar') || slug.includes('dahisar') || slug.includes('mira road') || slug.includes('miraroad')) {
        return 'Bhayander / Dahisar / Mira Road';
    }
    if (slug.includes('eastern') || slug.includes('ghatkopar') || slug.includes('powai') || slug.includes('mulund') || slug.includes('chembur') || slug.includes('kurla') || slug.includes('vikhroli') || slug.includes('bhandup')) {
        return 'Eastern Line';
    }
    if (slug.includes('navi mumbai') || slug.includes('new mumbai') || slug.includes('vashi') || slug.includes('nerul') || slug.includes('belapur') || slug.includes('kharghar') || slug.includes('panvel')) {
        return 'Navi Mumbai';
    }
    if (slug.includes('thane') || slug.includes('kalyan') || slug.includes('dombivli')) {
        return 'Thane';
    }
    if (slug.includes('pune')) {
        return 'Pune';
    }
    if (slug.includes('nashik') || slug.includes('nasik')) {
        return 'Nashik';
    }
    if (slug.includes('outstation')) {
        return 'Outstation';
    }

    // 3. Partial overlap with REGION_FILTER_OPTIONS tokens
    for (const opt of REGION_FILTER_OPTIONS) {
        const optSlug = cleanSlug(opt);
        if (optSlug.startsWith(slug) || slug.startsWith(optSlug)) {
            return opt;
        }
    }

    return '';
}

function normalizeEastWestValue(rawVal, mappedRegion = '') {
    const clean = String(rawVal || '').trim().toLowerCase();
    if (clean === 'east' || clean === 'e' || clean === '(e)' || clean.endsWith(' east')) return 'East';
    if (clean === 'west' || clean === 'w' || clean === '(w)' || clean.endsWith(' west')) return 'West';
    if (!clean && mappedRegion === 'Andheri East') return 'East';
    if (!clean && mappedRegion === 'Andheri West') return 'West';
    return '';
}

function matchColumnField(headerCell) {
    const token = cleanHeaderToken(headerCell);
    if (!token) return null;

    // Check more specific fields before generic 'name'
    const priorityOrder = [
        'firm_name',
        'person_name',
        'area',
        'east_west',
        'region',
        'mobile_no',
        'address',
        'remarks',
    ];

    for (const field of priorityOrder) {
        const aliases = HEADER_ALIASES[field];
        if (aliases.includes(token)) return field;
    }

    for (const field of priorityOrder) {
        const aliases = HEADER_ALIASES[field];
        if (aliases.some((alias) => alias.length >= 4 && token.includes(alias))) {
            return field;
        }
    }

    return null;
}

function detectHeaderRow(matrix) {
    const maxScan = Math.min(matrix.length, 10);
    let bestIndex = -1;
    let bestScore = 0;
    let bestMap = {};

    for (let r = 0; r < maxScan; r += 1) {
        const row = matrix[r] || [];
        const colMap = {};
        let score = 0;

        row.forEach((cell, cIdx) => {
            const field = matchColumnField(cell);
            if (field && colMap[field] === undefined) {
                colMap[field] = cIdx;
                score += field === 'firm_name' || field === 'person_name' ? 2 : 1;
            }
        });

        if (score > bestScore) {
            bestScore = score;
            bestIndex = r;
            bestMap = colMap;
        }
    }

    // Require at least 1 recognized column header
    if (bestScore === 0) {
        return { headerRowIndex: 0, colMap: {} };
    }
    return { headerRowIndex: bestIndex, colMap: bestMap };
}

function formatCellString(val) {
    if (val === null || val === undefined) return '';
    if (typeof val === 'number') {
        // Avoid scientific notation for phone numbers
        return Number.isInteger(val) ? String(val) : String(val);
    }
    return String(val).trim();
}

function isSummarySheetName(sheetName) {
    const slug = cleanSlug(sheetName);
    return slug === 'summary' || slug === 'area summary' || slug === 'index' || slug === 'overview';
}

/**
 * Parses an uploaded Excel/CSV file into sheet-wise preview structures.
 */
export async function parseExcelWorkbook(file) {
    if (!file) throw new Error('Please choose an Excel file.');
    if (typeof window === 'undefined' || typeof window.XLSX === 'undefined') {
        throw new Error('Excel library (SheetJS) is still loading or unavailable offline.');
    }

    const buffer = await file.arrayBuffer();
    const XLSX = window.XLSX;
    const workbook = XLSX.read(buffer, { type: 'array' });

    const sheets = workbook.SheetNames.map((sheetName) => {
        const ws = workbook.Sheets[sheetName];
        const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
        const { headerRowIndex, colMap } = detectHeaderRow(matrix);
        const suggestedRegion = matchSheetNameToRegion(sheetName);

        const rawRows = [];
        const hasRecognizedCols = Object.keys(colMap).length > 0;
        const startRow = hasRecognizedCols ? headerRowIndex + 1 : 0;

        for (let r = startRow; r < matrix.length; r += 1) {
            const row = matrix[r] || [];
            const nonEmpty = row.some((cell) => formatCellString(cell) !== '');
            if (!nonEmpty) continue;

            // Skip repeated header or total rows
            const firstCellSlug = cleanSlug(row[0]);
            if (firstCellSlug === 'total' || firstCellSlug === 's no' || firstCellSlug === 'sno' || firstCellSlug === 'sr no') {
                continue;
            }

            let personName = colMap.person_name !== undefined ? formatCellString(row[colMap.person_name]) : '';
            let firmName = colMap.firm_name !== undefined ? formatCellString(row[colMap.firm_name]) : '';
            const areaCell = colMap.area !== undefined ? formatCellString(row[colMap.area]) : '';
            const eastWestCell = colMap.east_west !== undefined ? formatCellString(row[colMap.east_west]) : '';
            const regionCell = colMap.region !== undefined ? formatCellString(row[colMap.region]) : '';
            const mobileCell = colMap.mobile_no !== undefined ? formatCellString(row[colMap.mobile_no]) : '';
            const addressCell = colMap.address !== undefined ? formatCellString(row[colMap.address]) : '';
            const remarksCell = colMap.remarks !== undefined ? formatCellString(row[colMap.remarks]) : '';

            // Fallback positional read if sheet had no recognizable headers
            if (!hasRecognizedCols) {
                const cells = row.map(formatCellString).filter(Boolean);
                if (cells.length === 0) continue;
                personName = cells[0] || '';
                firmName = cells[1] || cells[0] || '';
            }

            if (!personName && !firmName && !mobileCell && !addressCell) {
                continue;
            }

            rawRows.push({
                person_name: personName,
                firm_name: firmName,
                area: normalizeAreaText(areaCell),
                east_west_raw: eastWestCell,
                region_raw: regionCell,
                mobile_no: mobileCell,
                address: addressCell,
                remarks: remarksCell,
            });
        }

        const isSummary = isSummarySheetName(sheetName);
        return {
            sheetName,
            selected: !isSummary && rawRows.length > 0,
            isSummary,
            mappedRegion: suggestedRegion,
            detectedColumns: Object.keys(colMap),
            rawRows,
        };
    });

    return {
        fileName: file.name,
        sheets,
    };
}

/**
 * Converts selected parsed sheets into ready-to-insert designer records,
 * applying each sheet's mapped Location / Region and filtering duplicates if requested.
 */
export function buildImportBatch(parsedWorkbook, existingDesigners = [], { autoFillMissing = true, skipDuplicates = true } = {}) {
    const existingMobiles = new Set();
    const existingFirmPerson = new Set();

    for (const d of existingDesigners) {
        const digits = normalizePhoneDigits(d.mobile_no);
        if (digits.length >= 7) existingMobiles.add(digits);
        const fpKey = `${String(d.firm_name || '').trim().toLowerCase()}||${String(d.person_name || '').trim().toLowerCase()}`;
        if (fpKey !== '||') existingFirmPerson.add(fpKey);
    }

    const batchMobiles = new Set();
    const batchFirmPerson = new Set();

    const ready = [];
    let skippedEmpty = 0;
    let skippedDuplicate = 0;
    let skippedMissingRegion = 0;

    for (const sheet of parsedWorkbook?.sheets || []) {
        if (!sheet.selected) continue;
        const sheetRegion = String(sheet.mappedRegion || '').trim();

        for (const raw of sheet.rawRows) {
            let personName = raw.person_name;
            let firmName = raw.firm_name;
            let area = raw.area;
            const region = raw.region_raw || sheetRegion;

            if (autoFillMissing) {
                if (!personName && firmName) personName = '-';
                if (!firmName && personName) firmName = personName;
                if (!area) area = sheetRegion || sheet.sheetName;
            }

            if (!personName || !firmName || !area) {
                skippedEmpty += 1;
                continue;
            }

            if (!region) {
                skippedMissingRegion += 1;
                continue;
            }

            const digits = normalizePhoneDigits(raw.mobile_no);
            const fpKey = `${firmName.trim().toLowerCase()}||${personName.trim().toLowerCase()}`;

            if (skipDuplicates) {
                const dupMobile = digits.length >= 7 && (existingMobiles.has(digits) || batchMobiles.has(digits));
                const dupFp = existingFirmPerson.has(fpKey) || batchFirmPerson.has(fpKey);
                if (dupMobile || dupFp) {
                    skippedDuplicate += 1;
                    continue;
                }
            }

            if (digits.length >= 7) batchMobiles.add(digits);
            batchFirmPerson.add(fpKey);

            ready.push({
                person_name: personName,
                firm_name: firmName,
                area: normalizeAreaText(area),
                east_west: normalizeEastWestValue(raw.east_west_raw, region),
                region,
                mobile_no: raw.mobile_no,
                address: raw.address,
                remarks: raw.remarks,
                _sheetName: sheet.sheetName,
            });
        }
    }

    return {
        ready,
        skippedEmpty,
        skippedDuplicate,
        skippedMissingRegion,
    };
}
