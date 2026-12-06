/**
 * Sales Team Management Service (Settings Tab)
 * Allows adding and deleting sales team members with Supabase + localStorage fallback.
 */

import { STORAGE_KEYS, isSupabaseConfigured } from './config.js?v=7';
import { getSupabaseClient } from './supabaseClient.js?v=7';

function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `team_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function readLocalTeam() {
    try {
        const raw = localStorage.getItem(STORAGE_KEYS.LOCAL_TEAM);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeLocalTeam(list) {
    localStorage.setItem(STORAGE_KEYS.LOCAL_TEAM, JSON.stringify(list));
}

export async function listSalesTeam() {
    const client = getSupabaseClient();
    if (client && isSupabaseConfigured()) {
        const { data, error } = await client
            .from('designer_sales_team')
            .select('*')
            .order('name', { ascending: true });

        if (error) {
            throw new Error(error.message || 'Failed to load sales team from Supabase.');
        }
        return { source: 'supabase', data: data || [] };
    }

    const local = readLocalTeam().sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' })
    );
    return { source: 'local', data: local };
}

export async function addSalesMember({ name, role, phone }) {
    const cleanName = String(name || '').trim();
    if (!cleanName) throw new Error('Sales team person name is required.');

    const cleanPayload = {
        name: cleanName,
        role: String(role || '').trim() || 'Sales Executive',
        phone: String(phone || '').trim(),
    };

    const client = getSupabaseClient();
    if (client && isSupabaseConfigured()) {
        const { data, error } = await client
            .from('designer_sales_team')
            .insert([cleanPayload])
            .select()
            .single();

        if (error) {
            throw new Error(error.message || 'Failed to add sales team person.');
        }
        return { source: 'supabase', data };
    }

    const local = readLocalTeam();
    const duplicate = local.some((m) => m.name.toLowerCase() === cleanName.toLowerCase());
    if (duplicate) {
        throw new Error(`"${cleanName}" is already in the sales team.`);
    }

    const created = {
        id: generateId(),
        ...cleanPayload,
        created_at: new Date().toISOString(),
    };
    local.push(created);
    writeLocalTeam(local);
    return { source: 'local', data: created };
}

export async function deleteSalesMember(id) {
    if (!id) throw new Error('Missing sales member ID.');

    const client = getSupabaseClient();
    if (client && isSupabaseConfigured()) {
        const { error } = await client
            .from('designer_sales_team')
            .delete()
            .eq('id', id);

        if (error) {
            throw new Error(error.message || 'Failed to delete sales team person.');
        }
        return { source: 'supabase' };
    }

    const next = readLocalTeam().filter((m) => m.id !== id);
    writeLocalTeam(next);
    return { source: 'local' };
}
