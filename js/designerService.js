/**
 * Interior Designers CRUD Service
 * Uses Supabase PostgreSQL when configured, with automatic localStorage fallback.
 */

import { STORAGE_KEYS, isSupabaseConfigured } from './config.js?v=7';
import { getSupabaseClient } from './supabaseClient.js?v=7';

function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `id_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function readLocalDesigners() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_DESIGNERS);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeLocalDesigners(list) {
    localStorage.setItem(STORAGE_KEYS.LOCAL_DESIGNERS, JSON.stringify(list));
}

export function normalizeAreaText(area) {
    return String(area || '')
        .trim()
        .replace(/\s+/g, ' ');
}

export function normalizePhoneDigits(mobile) {
    return String(mobile || '').replace(/\D+/g, '');
}

const REGION_KEYWORDS = {
    'Up To Mahim Town': [
        'mahim', 'dadar', 'matunga', 'sion', 'wadala', 'parel', 'lower parel',
        'prabhadevi', 'worli', 'mahalaxmi', 'tardeo', 'mumbai central', 'grant road',
        'charni road', 'marine lines', 'churchgate', 'colaba', 'cuffe parade',
        'nariman point', 'fort', 'ballard estate', 'kalbadevi', 'bhuleshwar',
        'byculla', 'mazgaon', 'chinchpokli', 'curry road', 'elphinstone', 'sewri',
        'girgaon', 'chowpatty', 'malabar hill', 'walkeshwar', 'peddar road',
        'kemps corner', 'breach candy', 'altamount', 'cumballa hill', 'opera house',
        'nana chowk', 'haji ali', 'nagpada', 'shivaji park', 'kings circle',
        'king circle', 'south mumbai', 'sobo', 'town',
        '400001', '400002', '400003', '400004', '400005', '400006', '400007',
        '400008', '400009', '400010', '400011', '400012', '400013', '400014',
        '400015', '400016', '400018', '400019', '400020', '400021', '400022',
        '400023', '400025', '400026', '400027', '400028', '400030', '400031',
        '400032', '400033', '400034', '400035',
    ],
    'Bandra / Khar / Santacruz': [
        'bandra', 'khar', 'santacruz', 'santa cruz', 'bkc', 'bandra kurla',
        'kalina', 'pali hill', 'carter road', 'bandstand', 'vakola', 'chuim',
        '400050', '400051', '400052', '400054', '400055',
    ],
    'Juhu / Vile Parle East & West': [
        'juhu', 'vile parle', 'vileparle', 'parle', 'irla', 'jvpd', 'gulmohar',
        '400049', '400056', '400057', '400099',
    ],
    'Goregaon / Kandivali / Malad': [
        'goregaon', 'malad', 'kandivali', 'kandivli', 'aarey', 'gokuldham',
        'bangur nagar', 'evershine', 'orlem', 'mindspace', 'charkop',
        'thakur village', 'thakur complex', 'mahavir nagar', 'dindoshi', 'film city',
        '400062', '400063', '400064', '400065', '400067', '400095', '400097',
        '400101', '400104',
    ],
    'Borivali': [
        'borivali', 'borivli', 'ic colony', 'i c colony', 'shimpoli', 'gorai',
        'magathane', 'eksar', 'chikuwadi', 'vazira', 'poisar', 'nancy colony',
        '400066', '400091', '400092', '400103',
    ],
    'Bhayander / Dahisar / Mira Road': [
        'dahisar', 'mira road', 'mira-road', 'miraroad', 'mira bhayander',
        'bhayander', 'bhayandar', 'kashimira', 'kanakia', 'uttan',
        '400068', '401101', '401105', '401107',
    ],
    'Eastern Line': [
        'eastern line', 'kurla', 'vidyavihar', 'ghatkopar', 'vikhroli',
        'kanjurmarg', 'bhandup', 'mulund', 'nahur', 'chembur', 'govandi',
        'mankhurd', 'trombay', 'powai', 'chandivali', 'tilak nagar',
        'chunabhatti', 'anushakti', 'lbs marg', 'eastern express',
        '400024', '400070', '400071', '400072', '400074', '400075', '400076',
        '400077', '400078', '400079', '400080', '400081', '400082', '400083',
        '400084', '400086', '400087', '400088', '400089',
    ],
    'Navi Mumbai': [
        'navi mumbai', 'new mumbai', 'vashi', 'sanpada', 'juinagar', 'nerul',
        'seawoods', 'belapur', 'cbd belapur', 'kharghar', 'kamothe', 'kalamboli',
        'panvel', 'ulwe', 'taloja', 'airoli', 'ghansoli', 'kopar khairane',
        'koparkhairane', 'turbhe', 'rabale', 'mahape', 'palm beach',
        '400701', '400703', '400705', '400706', '400708', '400709', '400710',
        '410206', '410208', '410209', '410210', '410218',
    ],
    'Thane': [
        'thane', 'ghodbunder', 'majiwada', 'kapurbawdi', 'manpada',
        'kasarvadavali', 'hiranandani estate', 'hiranandani meadows', 'naupada',
        'panchpakhadi', 'kalwa', 'mumbra', 'diva', 'wagle estate', 'bhiwandi',
        'kalyan', 'dombivli', 'dombivali', 'ulhasnagar', 'ambernath', 'badlapur',
        '400601', '400602', '400603', '400604', '400605', '400606', '400607',
        '400608', '400610', '400612', '400615',
    ],
    'Pune': [
        'pune', 'pimpri', 'chinchwad', 'pcmc', 'baner', 'balewadi', 'aundh',
        'wakad', 'hinjewadi', 'koregaon park', 'kalyani nagar', 'viman nagar',
        'kharadi', 'magarpatta', 'hadapsar', 'kothrud', 'shivajinagar', 'deccan',
        'bavdhan', 'pashan', 'warje', 'sinhgad', 'katraj', 'kondhwa', 'nibm',
        'undri', 'wagholi', 'lohegaon', 'vishrantwadi', 'chakan', 'talegaon',
        'lonavala', '4110',
    ],
    'Nashik': [
        'nashik', 'nasik', 'gangapur road', 'satpur', 'ambad', 'panchavati',
        'deolali', '4220',
    ],
};

const ANDHERI_EAST_KEYWORDS = [
    'andheri east', 'andheri (e)', 'andheri-e', 'andheri e',
    'marol', 'saki naka', 'sakinaka', 'chakala', 'seepz', 'jb nagar',
    'j b nagar', 'sher-e-punjab', 'mahakali', 'majas', 'gundavali',
    'teli gali', 'andheri kurla', 'midc andheri', '400059', '400069', '400093',
];

const ANDHERI_WEST_KEYWORDS = [
    'andheri west', 'andheri (w)', 'andheri-w', 'andheri w',
    'lokhandwala', 'versova', 'oshiwara', 'four bungalows', '4 bungalows',
    'seven bungalows', '7 bungalows', 'yari road', 'dn nagar', 'd n nagar',
    'veera desai', 'azad nagar', 'amboli', '400053', '400058', '400061',
];

function containsAny(haystack, keywords) {
    return keywords.some((kw) => haystack.includes(kw));
}

function isBlankAddress(address) {
    const clean = String(address || '').trim().toLowerCase();
    return !clean || clean === '-' || clean === 'na' || clean === 'n/a' || clean === 'nil' || clean === 'none' || clean === 'no address';
}

/**
 * Evaluates whether a designer record matches one of the 15 Directory region filter buckets.
 */
export function matchesRegionFilter(item, regionOption) {
    if (!regionOption) return true;

    const explicitRegion = String(item?.region || '').trim();
    if (explicitRegion) {
        if (explicitRegion === regionOption) return true;
        if (regionOption !== 'No Addresses') return false;
    }

    const areaText = String(item?.area || '').trim().toLowerCase();
    const addrText = String(item?.address || '').trim().toLowerCase();
    const zone = String(item?.east_west || '').trim();
    const combined = `${areaText} ${addrText}`.trim();

    if (regionOption === 'No Addresses') {
        return isBlankAddress(item?.address) || areaText === 'no address' || areaText === 'no addresses';
    }

    if (regionOption === 'Andheri East') {
        if (containsAny(combined, ANDHERI_EAST_KEYWORDS)) return true;
        return combined.includes('andheri') && zone === 'East' && !containsAny(combined, ANDHERI_WEST_KEYWORDS);
    }

    if (regionOption === 'Andheri West') {
        if (containsAny(combined, ANDHERI_WEST_KEYWORDS)) return true;
        return combined.includes('andheri') && zone === 'West' && !containsAny(combined, ANDHERI_EAST_KEYWORDS);
    }

    const keywords = REGION_KEYWORDS[regionOption];
    if (keywords) {
        return containsAny(combined, keywords);
    }

    if (regionOption === 'Outstation') {
        if (combined.includes('outstation')) return true;
        if (!areaText && isBlankAddress(item?.address)) return false;

        // Exclude anything matching Mumbai/MMR/Pune/Nashik or Andheri sub-localities
        if (combined.includes('andheri') || combined.includes('mumbai')) return false;
        const matchedLocal =
            containsAny(combined, ANDHERI_EAST_KEYWORDS) ||
            containsAny(combined, ANDHERI_WEST_KEYWORDS) ||
            Object.keys(REGION_KEYWORDS).some((key) =>
                containsAny(combined, REGION_KEYWORDS[key])
            );
        return !matchedLocal;
    }

    return true;
}

function sanitizeDesignerPayload(payload) {
    const eastWestRaw = String(payload?.east_west || '').trim();
    const eastWest = eastWestRaw === 'East' || eastWestRaw === 'West' ? eastWestRaw : '';

    return {
        person_name: String(payload?.person_name || '').trim(),
        firm_name: String(payload?.firm_name || '').trim(),
        area: normalizeAreaText(payload?.area),
        east_west: eastWest,
        region: String(payload?.region || '').trim(),
        mobile_no: String(payload?.mobile_no || '').trim(),
        address: String(payload?.address || '').trim(),
        remarks: String(payload?.remarks || '').trim(),
        sales_person: String(payload?.sales_person || '').trim(),
    };
}

function isMissingRegionColumnError(error) {
    const msg = String(error?.message || '').toLowerCase();
    return msg.includes('region') && (error?.code === '42703' || error?.code === 'PGRST204' || msg.includes('schema cache') || msg.includes('does not exist'));
}

export async function listDesigners() {
    const client = getSupabaseClient();
    if (client && isSupabaseConfigured()) {
        const { data, error } = await client
            .from('interior_designers')
            .select('*')
            .order('created_at', { ascending: false });

        if (error) {
            throw new Error(error.message || 'Failed to load interior designers from Supabase.');
        }
        return { source: 'supabase', data: data || [] };
    }

    const local = readLocalDesigners().sort((a, b) => {
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
    return { source: 'local', data: local };
}

export async function createDesigner(payload) {
    const clean = sanitizeDesignerPayload(payload);
    if (!clean.person_name) throw new Error('Name of the Person is mandatory.');
    if (!clean.firm_name) throw new Error('Name of the Firm is mandatory.');
    if (!clean.area) throw new Error('Area of the Firm is mandatory.');
    if (!clean.region) throw new Error('Location / Region is mandatory.');

    const client = getSupabaseClient();
    if (client && isSupabaseConfigured()) {
        let { data, error } = await client
            .from('interior_designers')
            .insert([clean])
            .select()
            .single();

        if (error && isMissingRegionColumnError(error)) {
            const { region: _omit, ...withoutRegion } = clean;
            const retry = await client
                .from('interior_designers')
                .insert([withoutRegion])
                .select()
                .single();
            data = retry.data;
            error = retry.error;
        }

        if (error) {
            throw new Error(error.message || 'Failed to save entry to Supabase.');
        }
        return { source: 'supabase', data };
    }

    const now = new Date().toISOString();
    const record = {
        id: generateId(),
        ...clean,
        created_at: now,
        updated_at: now,
    };
    const existing = readLocalDesigners();
    existing.unshift(record);
    writeLocalDesigners(existing);
    return { source: 'local', data: record };
}

export async function updateDesigner(id, updates) {
    if (!id) throw new Error('Missing designer entry ID.');
    const clean = sanitizeDesignerPayload(updates);
    if (!clean.person_name) throw new Error('Name of the Person is mandatory.');
    if (!clean.firm_name) throw new Error('Name of the Firm is mandatory.');
    if (!clean.area) throw new Error('Area of the Firm is mandatory.');
    if (!clean.region) throw new Error('Location / Region is mandatory.');

    const client = getSupabaseClient();
    if (client && isSupabaseConfigured()) {
        let { data, error } = await client
            .from('interior_designers')
            .update(clean)
            .eq('id', id)
            .select()
            .single();

        if (error && isMissingRegionColumnError(error)) {
            const { region: _omit, ...withoutRegion } = clean;
            const retry = await client
                .from('interior_designers')
                .update(withoutRegion)
                .eq('id', id)
                .select()
                .single();
            data = retry.data;
            error = retry.error;
        }

        if (error) {
            throw new Error(error.message || 'Failed to update entry in Supabase.');
        }
        return { source: 'supabase', data };
    }

    const list = readLocalDesigners();
    const idx = list.findIndex((item) => item.id === id);
    if (idx === -1) throw new Error('Entry not found in local database.');

    list[idx] = {
        ...list[idx],
        ...clean,
        updated_at: new Date().toISOString(),
    };
    writeLocalDesigners(list);
    return { source: 'local', data: list[idx] };
}

export async function deleteDesigner(id) {
    if (!id) throw new Error('Missing designer entry ID.');

    const client = getSupabaseClient();
    if (client && isSupabaseConfigured()) {
        const { error } = await client
            .from('interior_designers')
            .delete()
            .eq('id', id);

        if (error) {
            throw new Error(error.message || 'Failed to delete entry from Supabase.');
        }
        return { source: 'supabase' };
    }

    const list = readLocalDesigners().filter((item) => item.id !== id);
    writeLocalDesigners(list);
    return { source: 'local' };
}

export async function bulkDeleteDesigners(ids) {
    const uniqueIds = Array.from(new Set((ids || []).filter(Boolean)));
    if (uniqueIds.length === 0) {
        return { source: 'local', deleted: 0 };
    }

    const client = getSupabaseClient();
    if (client && isSupabaseConfigured()) {
        const CHUNK_SIZE = 100;
        let deleted = 0;

        for (let i = 0; i < uniqueIds.length; i += CHUNK_SIZE) {
            const slice = uniqueIds.slice(i, i + CHUNK_SIZE);
            const { error } = await client
                .from('interior_designers')
                .delete()
                .in('id', slice);

            if (error) {
                throw new Error(error.message || 'Failed to delete selected entries from Supabase.');
            }
            deleted += slice.length;
        }

        return { source: 'supabase', deleted };
    }

    const idSet = new Set(uniqueIds);
    const remaining = readLocalDesigners().filter((item) => !idSet.has(item.id));
    writeLocalDesigners(remaining);
    return { source: 'local', deleted: uniqueIds.length };
}

export async function bulkCreateDesigners(records, onProgress = null) {
    if (!Array.isArray(records) || records.length === 0) {
        return { source: 'local', inserted: 0 };
    }

    const sanitized = records.map((item) => sanitizeDesignerPayload(item));
    const client = getSupabaseClient();

    if (client && isSupabaseConfigured()) {
        const CHUNK_SIZE = 200;
        let inserted = 0;
        let omitRegion = false;

        for (let i = 0; i < sanitized.length; i += CHUNK_SIZE) {
            const slice = sanitized.slice(i, i + CHUNK_SIZE);
            const payload = omitRegion
                ? slice.map(({ region: _omit, ...rest }) => rest)
                : slice;

            let { error } = await client.from('interior_designers').insert(payload);

            if (error && !omitRegion && isMissingRegionColumnError(error)) {
                omitRegion = true;
                const fallbackPayload = slice.map(({ region: _omit, ...rest }) => rest);
                const retry = await client.from('interior_designers').insert(fallbackPayload);
                error = retry.error;
            }

            if (error) {
                throw new Error(error.message || `Failed during bulk upload at row ${i + 1}.`);
            }

            inserted += slice.length;
            if (typeof onProgress === 'function') {
                onProgress(inserted, sanitized.length);
            }
        }

        return { source: 'supabase', inserted };
    }

    const now = new Date().toISOString();
    const existing = readLocalDesigners();
    const newRecords = sanitized.map((clean) => ({
        id: generateId(),
        ...clean,
        created_at: now,
        updated_at: now,
    }));

    writeLocalDesigners([...newRecords, ...existing]);
    if (typeof onProgress === 'function') {
        onProgress(newRecords.length, newRecords.length);
    }
    return { source: 'local', inserted: newRecords.length };
}

export async function syncLocalDesignersToSupabase() {
    const client = getSupabaseClient();
    if (!client || !isSupabaseConfigured()) {
        throw new Error('Connect Supabase in Settings before syncing local entries.');
    }

    const local = readLocalDesigners();
    if (local.length === 0) {
        return { uploaded: 0 };
    }

    const rows = local.map((item) => sanitizeDesignerPayload(item));
    let { error } = await client.from('interior_designers').insert(rows);
    if (error && isMissingRegionColumnError(error)) {
        const fallbackRows = rows.map(({ region: _omit, ...rest }) => rest);
        const retry = await client.from('interior_designers').insert(fallbackRows);
        error = retry.error;
    }
    if (error) {
        throw new Error(error.message || 'Failed to upload local entries to Supabase.');
    }

    localStorage.removeItem(STORAGE_KEYS.LOCAL_DESIGNERS);
    return { uploaded: rows.length };
}

export function getLocalDesignerCount() {
    return readLocalDesigners().length;
}
