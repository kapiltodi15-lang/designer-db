/**
 * Lazy Supabase Client & Connection Health Check
 */

import { isSupabaseConfigured, loadSettings } from './config.js?v=7';

let cachedClient = null;
let cachedKey = '';

export function getSupabaseClient() {
    const settings = loadSettings();
    if (!isSupabaseConfigured(settings)) {
        cachedClient = null;
        cachedKey = '';
        return null;
    }

    if (typeof window === 'undefined' || !window.supabase?.createClient) {
        console.warn('Supabase JS SDK not loaded.');
        return null;
    }

    const signature = `${settings.supabaseUrl}::${settings.supabaseAnonKey}`;
    if (cachedClient && cachedKey === signature) {
        return cachedClient;
    }

    cachedClient = window.supabase.createClient(settings.supabaseUrl, settings.supabaseAnonKey, {
        auth: { persistSession: false },
    });
    cachedKey = signature;
    return cachedClient;
}

export function resetSupabaseClient() {
    cachedClient = null;
    cachedKey = '';
}

export async function testSupabaseConnection() {
    const settings = loadSettings();
    if (!isSupabaseConfigured(settings)) {
        return {
            ok: false,
            mode: 'local',
            message: 'Enter a valid Supabase Project URL (https://...) and Anon Key.',
        };
    }

    resetSupabaseClient();
    const client = getSupabaseClient();
    if (!client) {
        return {
            ok: false,
            mode: 'local',
            message: 'Supabase library could not be initialized. Check internet connection.',
        };
    }

    try {
        const [designersRes, teamRes] = await Promise.all([
            client.from('interior_designers').select('id').limit(1),
            client.from('designer_sales_team').select('id').limit(1),
        ]);

        if (designersRes.error || teamRes.error) {
            const failedRes = designersRes.error ? designersRes : teamRes;
            const err = failedRes.error;
            const status = failedRes.status;
            const msg = err.message || '';
            const code = err.code || '';

            if (
                code === '42P01' ||
                code === 'PGRST205' ||
                code === '42703' ||
                msg.includes('does not exist') ||
                msg.includes('schema cache')
            ) {
                return {
                    ok: false,
                    mode: 'schema_missing',
                    message: 'Supabase tables not found. Please run supabase/schema.sql in your Supabase SQL Editor.',
                };
            }

            if (status === 401 || status === 403 || msg.toLowerCase().includes('api key') || msg.toLowerCase().includes('jwt')) {
                return {
                    ok: false,
                    mode: 'error',
                    message: `Authentication failed (${status || code || '401'}): ${msg || 'Check your Supabase Anon / Publishable Key.'}`,
                };
            }

            const detail = [status ? `HTTP ${status}` : '', code, msg, err.hint].filter(Boolean).join(' — ');
            return {
                ok: false,
                mode: 'error',
                message: detail || 'Database query failed. Verify your URL, Anon Key, and RLS policies.',
            };
        }

        return {
            ok: true,
            mode: 'supabase',
            message: 'Connected to Supabase! All interior designer entries & sales team sync live.',
        };
    } catch (error) {
        return {
            ok: false,
            mode: 'error',
            message: error?.message || 'Network error while connecting to Supabase.',
        };
    }
}
