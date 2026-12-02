/**
 * Application Configuration & Local Storage Keys
 * Zero-build static web app compatible with GitHub Pages & Supabase.
 */

export const STORAGE_KEYS = {
    SETTINGS: 'designer_db_settings_v1',
    LOCAL_DESIGNERS: 'designer_db_local_designers_v1',
    LOCAL_TEAM: 'designer_db_local_team_v1',
};

/**
 * Team-wide pre-configuration:
 * Before pushing to GitHub Pages, paste your Supabase Project URL and public
 * Anon Key here so anyone opening your GitHub Pages link connects automatically.
 */
export const DEFAULT_SETTINGS = {
    supabaseUrl: 'https://easzqkrphirscannleug.supabase.co',
    supabaseAnonKey: 'sb_publishable_QTImCr9vYqJR5QEyV2dN9Q_PCC7bzH5',
};

export const ZONE_OPTIONS = ['', 'East', 'West'];

export const REGION_FILTER_OPTIONS = [
    'Up To Mahim Town',
    'Bandra / Khar / Santacruz',
    'Juhu / Vile Parle East & West',
    'Andheri East',
    'Andheri West',
    'Goregaon / Kandivali / Malad',
    'Borivali',
    'Bhayander / Dahisar / Mira Road',
    'Eastern Line',
    'Navi Mumbai',
    'Thane',
    'No Addresses',
    'Pune',
    'Nashik',
    'Outstation',
];

export function normalizeSupabaseUrl(url) {
    return String(url || '')
        .trim()
        .replace(/\/rest\/v1\/?.*$/i, '')
        .replace(/\/+$/, '');
}

export function loadSettings() {
    // Support optional share-link query params (?sbUrl=...&sbKey=...) for instant team onboarding
    try {
        if (typeof window !== 'undefined' && window.location?.search) {
            const params = new URLSearchParams(window.location.search);
            const urlParam = normalizeSupabaseUrl(params.get('sbUrl'));
            const keyParam = (params.get('sbKey') || '').trim();
            if (urlParam.startsWith('https://') && keyParam.length > 20) {
                const fromLink = { supabaseUrl: urlParam, supabaseAnonKey: keyParam };
                localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(fromLink));
                // Clean query params from address bar without reloading
                if (window.history?.replaceState) {
                    const cleanUrl = `${window.location.origin}${window.location.pathname}${window.location.hash || ''}`;
                    window.history.replaceState({}, document.title, cleanUrl);
                }
                return fromLink;
            }
        }
    } catch {
        // Ignore URL parsing issues
    }

    try {
        const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
        if (!raw) {
            return {
                supabaseUrl: normalizeSupabaseUrl(DEFAULT_SETTINGS.supabaseUrl),
                supabaseAnonKey: (DEFAULT_SETTINGS.supabaseAnonKey || '').trim(),
            };
        }
        const parsed = JSON.parse(raw);
        return {
            supabaseUrl: normalizeSupabaseUrl(parsed.supabaseUrl || DEFAULT_SETTINGS.supabaseUrl),
            supabaseAnonKey: (parsed.supabaseAnonKey || DEFAULT_SETTINGS.supabaseAnonKey || '').trim(),
        };
    } catch {
        return {
            supabaseUrl: normalizeSupabaseUrl(DEFAULT_SETTINGS.supabaseUrl),
            supabaseAnonKey: (DEFAULT_SETTINGS.supabaseAnonKey || '').trim(),
        };
    }
}

export function saveSettings(nextSettings) {
    const clean = {
        supabaseUrl: normalizeSupabaseUrl(nextSettings?.supabaseUrl),
        supabaseAnonKey: (nextSettings?.supabaseAnonKey || '').trim().replace(/^["']|["']$/g, ''),
    };
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(clean));
    return clean;
}

export function clearSettings() {
    localStorage.removeItem(STORAGE_KEYS.SETTINGS);
    return {
        supabaseUrl: normalizeSupabaseUrl(DEFAULT_SETTINGS.supabaseUrl),
        supabaseAnonKey: (DEFAULT_SETTINGS.supabaseAnonKey || '').trim(),
    };
}

export function isSupabaseConfigured(settings = loadSettings()) {
    return Boolean(
        settings.supabaseUrl &&
        settings.supabaseAnonKey &&
        settings.supabaseUrl.startsWith('https://') &&
        settings.supabaseAnonKey.length > 20
    );
}
