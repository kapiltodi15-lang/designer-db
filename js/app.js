import {
    REGION_FILTER_OPTIONS,
    clearSettings,
    isSupabaseConfigured,
    loadSettings,
    saveSettings,
} from './config.js?v=7';
import {
    bulkCreateDesigners,
    bulkDeleteDesigners,
    createDesigner,
    deleteDesigner,
    getLocalDesignerCount,
    listDesigners,
    matchesRegionFilter,
    normalizeAreaText,
    normalizePhoneDigits,
    syncLocalDesignersToSupabase,
    updateDesigner,
} from './designerService.js?v=7';
import {
    exportDesignersByAreaToExcel,
    exportDesignersToCsv,
    groupDesignersByArea,
} from './exportService.js?v=7';
import {
    buildImportBatch,
    parseExcelWorkbook,
} from './importService.js?v=7';
import { testSupabaseConnection } from './supabaseClient.js?v=7';
import {
    addSalesMember,
    deleteSalesMember,
    listSalesTeam,
} from './teamService.js?v=7';

// ============================================================================
// APPLICATION STATE
// ============================================================================
const state = {
    activeTab: 'add',
    designers: [],
    salesTeam: [],
    sourceMode: 'local',
    filters: {
        search: '',
        areaKey: '',
        region: '',
        zone: '',
    },
    pendingDelete: null, // { type: 'designer' | 'team', id: string, label: string }
    importWorkbook: null,
};

// ============================================================================
// DOM HELPERS & UTILITIES
// ============================================================================
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function refreshIcons() {
    if (window.lucide?.createIcons) {
        window.lucide.createIcons();
    }
}

function showToast(message, type = 'info') {
    const container = $('#toast-container');
    if (!container) return;

    const styles = {
        success: 'bg-emerald-600 text-white border-emerald-700',
        error: 'bg-rose-600 text-white border-rose-700',
        warning: 'bg-amber-500 text-white border-amber-600',
        info: 'bg-slate-900 text-white border-slate-800',
    };

    const icons = {
        success: 'check-circle-2',
        error: 'alert-circle',
        warning: 'alert-triangle',
        info: 'info',
    };

    const el = document.createElement('div');
    el.className = `toast-item pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs font-semibold ${styles[type] || styles.info}`;
    el.innerHTML = `
        <i data-lucide="${icons[type] || 'info'}" class="w-4 h-4 shrink-0"></i>
        <span class="flex-1 leading-snug">${escapeHtml(message)}</span>
    `;

    container.appendChild(el);
    refreshIcons();

    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(6px)';
        el.style.transition = 'all 0.2s ease';
        setTimeout(() => el.remove(), 220);
    }, 3400);
}

function normalizeAreaKey(area) {
    return normalizeAreaText(area).toLowerCase();
}

function getFilteredDesigners() {
    const search = state.filters.search.trim().toLowerCase();
    const areaKey = state.filters.areaKey;
    const region = state.filters.region;
    const zone = state.filters.zone;

    return state.designers.filter((item) => {
        if (areaKey && normalizeAreaKey(item.area) !== areaKey) {
            return false;
        }
        if (region && !matchesRegionFilter(item, region)) {
            return false;
        }
        if (zone === '__none__' && item.east_west) {
            return false;
        }
        if (zone && zone !== '__none__' && item.east_west !== zone) {
            return false;
        }
        if (search) {
            const haystack = [
                item.person_name,
                item.firm_name,
                item.area,
                item.east_west,
                item.region,
                item.mobile_no,
                item.address,
                item.remarks,
                item.sales_person,
            ]
                .join(' ')
                .toLowerCase();
            if (!haystack.includes(search)) {
                return false;
            }
        }
        return true;
    });
}

function hasActiveFilters() {
    return Boolean(
        state.filters.search.trim() ||
        state.filters.areaKey ||
        state.filters.region ||
        state.filters.zone
    );
}

// ============================================================================
// TAB NAVIGATION
// ============================================================================
function switchTab(tabName) {
    state.activeTab = tabName;

    $$('.tab-panel').forEach((panel) => {
        panel.classList.toggle('hidden', panel.id !== `panel-${tabName}`);
    });

    $$('.nav-tab').forEach((btn) => {
        const isActive = btn.dataset.tab === tabName;
        btn.classList.toggle('border-indigo-600', isActive);
        btn.classList.toggle('text-indigo-600', isActive);
        btn.classList.toggle('border-transparent', !isActive);
        btn.classList.toggle('text-slate-600', !isActive);
    });
}

// ============================================================================
// STATUS & DATA LOADING
// ============================================================================
function updateDbStatusBadge(mode, customText = '') {
    state.sourceMode = mode;
    const pill = $('#db-status-pill');
    const dot = $('#db-status-dot');
    const text = $('#db-status-text');
    if (!pill || !dot || !text) return;

    pill.classList.remove(
        'bg-emerald-50', 'text-emerald-800', 'border-emerald-200', 'hover:bg-emerald-100',
        'bg-amber-50', 'text-amber-800', 'border-amber-200', 'hover:bg-amber-100',
        'bg-rose-50', 'text-rose-800', 'border-rose-200', 'hover:bg-rose-100'
    );
    dot.classList.remove('bg-emerald-500', 'bg-amber-500', 'bg-rose-500');

    if (mode === 'supabase') {
        pill.classList.add('bg-emerald-50', 'text-emerald-800', 'border-emerald-200', 'hover:bg-emerald-100');
        dot.classList.add('bg-emerald-500');
        text.textContent = customText || 'Supabase Live';
    } else if (mode === 'error') {
        pill.classList.add('bg-rose-50', 'text-rose-800', 'border-rose-200', 'hover:bg-rose-100');
        dot.classList.add('bg-rose-500');
        text.textContent = customText || 'Sync Error';
    } else {
        pill.classList.add('bg-amber-50', 'text-amber-800', 'border-amber-200', 'hover:bg-amber-100');
        dot.classList.add('bg-amber-500');
        text.textContent = customText || 'Local Mode';
    }
}

async function refreshAllData() {
    try {
        const [designersRes, teamRes] = await Promise.all([
            listDesigners(),
            listSalesTeam(),
        ]);
        state.designers = designersRes.data;
        state.salesTeam = teamRes.data;
        updateDbStatusBadge(designersRes.source);
    } catch (err) {
        updateDbStatusBadge('error', 'DB Error');
        showToast(err.message || 'Failed to load data.', 'error');
    }

    renderAll();
}

// ============================================================================
// RENDER FUNCTIONS
// ============================================================================
function renderRegionDropdowns() {
    const optionsHtml = [
        '<option value="">— Select Location / Region —</option>',
        ...REGION_FILTER_OPTIONS.map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`),
    ].join('');

    const addSelect = $('#add-region');
    const editSelect = $('#edit-region');
    if (addSelect) {
        const prev = addSelect.value;
        addSelect.innerHTML = optionsHtml;
        if (prev) addSelect.value = prev;
    }
    if (editSelect) {
        const prev = editSelect.value;
        editSelect.innerHTML = optionsHtml;
        if (prev) editSelect.value = prev;
    }
}

function renderAll() {
    renderKpisAndRecent();
    renderAreaSuggestions();
    renderRegionDropdowns();
    renderAreaTabsAndFilterSelect();
    renderDirectory();
    renderSettingsSalesTeam();
    renderSettingsSupabaseBox();
    refreshIcons();
}

function renderKpisAndRecent() {
    const groups = groupDesignersByArea(state.designers);
    const eastCount = state.designers.filter((d) => d.east_west === 'East').length;
    const westCount = state.designers.filter((d) => d.east_west === 'West').length;

    $('#nav-designer-count').textContent = state.designers.length;
    $('#nav-team-count').textContent = state.salesTeam.length;
    $('#kpi-total-designers').textContent = state.designers.length;
    $('#kpi-total-areas').textContent = groups.length;
    $('#kpi-east-count').textContent = eastCount;
    $('#kpi-west-count').textContent = westCount;

    const recentEl = $('#recent-designers-list');
    const recent = state.designers.slice(0, 5);
    if (recent.length === 0) {
        recentEl.innerHTML = '<p class="text-slate-400 py-3 text-center">No entries yet. Add your first interior designer.</p>';
        return;
    }

    recentEl.innerHTML = recent
        .map((item) => {
            const zoneBadge = item.east_west
                ? `<span class="px-1.5 py-0.5 rounded text-[10px] font-semibold ${item.east_west === 'East' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'}">${escapeHtml(item.east_west)}</span>`
                : '';
            return `
                <div class="rounded-xl border border-slate-100 bg-slate-50/70 p-2.5 flex items-start justify-between gap-2">
                    <div class="min-w-0">
                        <p class="font-semibold text-slate-900 truncate">${escapeHtml(item.firm_name)}</p>
                        <p class="text-slate-600 truncate">${escapeHtml(item.person_name)}</p>
                        <div class="mt-1 flex items-center gap-1.5 flex-wrap">
                            <span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-semibold">${escapeHtml(item.area)}</span>
                            ${zoneBadge}
                        </div>
                    </div>
                    <button type="button" data-edit-id="${escapeHtml(item.id)}"
                        class="shrink-0 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-lg hover:bg-indigo-50 cursor-pointer">
                        Edit
                    </button>
                </div>
            `;
        })
        .join('');
}

function renderAreaSuggestions() {
    const groups = groupDesignersByArea(state.designers);
    const datalist = $('#area-suggestions-datalist');
    datalist.innerHTML = groups
        .map((g) => `<option value="${escapeHtml(g.areaName)}"></option>`)
        .join('');

    const chipsEl = $('#quick-area-chips');
    if (groups.length === 0) {
        chipsEl.innerHTML = '';
        return;
    }

    // Show top 6 most-used areas as 1-tap chips for consistent naming
    const topAreas = [...groups]
        .sort((a, b) => b.items.length - a.items.length)
        .slice(0, 6);

    chipsEl.innerHTML = topAreas
        .map((g) => `
            <button type="button" data-quick-area="${escapeHtml(g.areaName)}"
                class="px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition cursor-pointer">
                ${escapeHtml(g.areaName)} (${g.items.length})
            </button>
        `)
        .join('');
}

function renderAreaTabsAndFilterSelect() {
    const groups = groupDesignersByArea(state.designers);

    // Filter dropdown
    const select = $('#filter-area');
    const prevValue = state.filters.areaKey;
    select.innerHTML = [
        `<option value="">All Areas (${groups.length})</option>`,
        ...groups.map((g) => `<option value="${escapeHtml(g.key)}">${escapeHtml(g.areaName)} (${g.items.length})</option>`),
    ].join('');
    select.value = groups.some((g) => g.key === prevValue) ? prevValue : '';
    if (select.value !== prevValue) {
        state.filters.areaKey = '';
    }

    // Region / Location group filter dropdown
    const regionSelect = $('#filter-region');
    if (regionSelect) {
        const prevRegion = state.filters.region;
        regionSelect.innerHTML = [
            `<option value="">All Locations / Regions (${state.designers.length})</option>`,
            ...REGION_FILTER_OPTIONS.map((opt) => {
                const count = state.designers.filter((d) => matchesRegionFilter(d, opt)).length;
                return `<option value="${escapeHtml(opt)}">${escapeHtml(opt)} (${count})</option>`;
            }),
        ].join('');
        regionSelect.value = REGION_FILTER_OPTIONS.includes(prevRegion) ? prevRegion : '';
    }

    // Area tab strip
    const strip = $('#area-tabs-strip');
    const allActive = !state.filters.areaKey;
    const allBtn = `
        <button type="button" data-area-chip=""
            class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                allActive
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }">
            <span>All Areas</span>
            <span class="px-1.5 py-0.2 rounded-full text-[10px] ${allActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}">${state.designers.length}</span>
        </button>
    `;

    const areaBtns = groups
        .map((g) => {
            const isActive = state.filters.areaKey === g.key;
            return `
                <button type="button" data-area-chip="${escapeHtml(g.key)}"
                    class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        isActive
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/50'
                    }">
                    <span>${escapeHtml(g.areaName)}</span>
                    <span class="px-1.5 py-0.2 rounded-full text-[10px] ${isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}">${g.items.length}</span>
                </button>
            `;
        })
        .join('');

    strip.innerHTML = allBtn + areaBtns;
    $('#area-tab-count-label').textContent = `${groups.length} area ${groups.length === 1 ? 'tab' : 'tabs'}`;

    const previewEl = $('#excel-preview-text');
    if (groups.length === 0) {
        previewEl.textContent = 'Add interior designers to generate an Excel workbook with one sheet tab per Area.';
    } else {
        const sample = groups.slice(0, 5).map((g) => g.areaName).join(', ');
        const more = groups.length > 5 ? ` + ${groups.length - 5} more` : '';
        previewEl.textContent = `Downloads ${groups.length} Excel sheet ${groups.length === 1 ? 'tab' : 'tabs'} (${sample}${more}).`;
    }
}

function renderDirectory() {
    const filtered = getFilteredDesigners();
    const tableBody = $('#directory-table-body');
    const cardsList = $('#directory-cards-list');
    const emptyState = $('#directory-empty-state');
    const countLabel = $('#directory-results-count');
    const filteredExportBtn = $('#btn-export-excel-filtered');

    countLabel.textContent = `Showing ${filtered.length} of ${state.designers.length} ${state.designers.length === 1 ? 'entry' : 'entries'}`;

    if (hasActiveFilters() && filtered.length > 0 && filtered.length < state.designers.length) {
        filteredExportBtn.classList.remove('hidden');
    } else {
        filteredExportBtn.classList.add('hidden');
    }

    if (filtered.length === 0) {
        tableBody.innerHTML = '';
        cardsList.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }

    emptyState.classList.add('hidden');

    tableBody.innerHTML = filtered
        .map((item, idx) => {
            const digits = normalizePhoneDigits(item.mobile_no);
            const waDigits = digits.length === 10 ? `91${digits}` : digits;
            const zoneBadge = item.east_west
                ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                      item.east_west === 'East'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                  }">${escapeHtml(item.east_west)}</span>`
                : '<span class="text-[11px] text-slate-400">—</span>';

            const mobileHtml = item.mobile_no
                ? `
                    <div class="space-y-1">
                        <div class="font-medium text-slate-800 whitespace-nowrap">${escapeHtml(item.mobile_no)}</div>
                        ${
                            digits
                                ? `<div class="flex items-center gap-1.5">
                                    <a href="tel:${escapeHtml(digits)}" class="text-[11px] font-semibold text-indigo-600 hover:underline">Call</a>
                                    <span class="text-slate-300">&bull;</span>
                                    <a href="https://wa.me/${escapeHtml(waDigits)}" target="_blank" rel="noopener" class="text-[11px] font-semibold text-emerald-600 hover:underline">WhatsApp</a>
                                   </div>`
                                : ''
                        }
                    </div>
                  `
                : '<span class="text-xs text-slate-400">—</span>';

            const addressHtml = item.address
                ? `
                    <div class="max-w-xs">
                        <p class="text-xs text-slate-700 line-clamp-2">${escapeHtml(item.address)}</p>
                        <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.address)}" target="_blank" rel="noopener"
                            class="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline mt-0.5">
                            Map &nearr;
                        </a>
                    </div>
                  `
                : '<span class="text-xs text-slate-400">—</span>';

            const remarksHtml = item.remarks
                ? `<p class="text-xs text-slate-700 max-w-xs whitespace-pre-line">${escapeHtml(item.remarks)}</p>`
                : '<span class="text-xs text-slate-400">—</span>';

            const salesTag = item.sales_person
                ? `<p class="text-[11px] text-slate-400 mt-0.5">By: ${escapeHtml(item.sales_person)}</p>`
                : '';

            return `
                <tr class="designer-row hover:bg-slate-50/80 align-top">
                    <td class="py-3.5 px-4 text-xs font-semibold text-slate-400">${idx + 1}</td>
                    <td class="py-3.5 px-4">
                        <div class="font-semibold text-slate-900">${escapeHtml(item.person_name)}</div>
                        ${salesTag}
                    </td>
                    <td class="py-3.5 px-4 font-medium text-slate-800">${escapeHtml(item.firm_name)}</td>
                    <td class="py-3.5 px-4">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class="inline-flex items-center px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold">
                                ${escapeHtml(item.area)}
                            </span>
                            ${zoneBadge}
                        </div>
                        ${
                            item.region
                                ? `<div class="mt-1 text-[11px] font-medium text-slate-500">${escapeHtml(item.region)}</div>`
                                : ''
                        }
                    </td>
                    <td class="py-3.5 px-4 text-xs">${mobileHtml}</td>
                    <td class="py-3.5 px-4">${addressHtml}</td>
                    <td class="py-3.5 px-4">${remarksHtml}</td>
                    <td class="py-3.5 px-4 text-right whitespace-nowrap">
                        <div class="inline-flex items-center gap-1">
                            <button type="button" data-edit-id="${escapeHtml(item.id)}" title="Edit entry"
                                class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition cursor-pointer">
                                <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
                                <span>Edit</span>
                            </button>
                            <button type="button" data-delete-designer-id="${escapeHtml(item.id)}" title="Delete entry"
                                class="p-1.5 rounded-lg border border-transparent text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer">
                                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        })
        .join('');

    cardsList.innerHTML = filtered
        .map((item) => {
            const digits = normalizePhoneDigits(item.mobile_no);
            const waDigits = digits.length === 10 ? `91${digits}` : digits;
            return `
                <div class="p-4 space-y-2.5">
                    <div class="flex items-start justify-between gap-2">
                        <div>
                            <h3 class="text-sm font-bold text-slate-900">${escapeHtml(item.firm_name)}</h3>
                            <p class="text-xs font-medium text-slate-600">${escapeHtml(item.person_name)}</p>
                        </div>
                        <div class="flex items-center gap-1 shrink-0">
                            <button type="button" data-edit-id="${escapeHtml(item.id)}"
                                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-indigo-700 hover:bg-indigo-50 cursor-pointer">
                                <i data-lucide="pencil" class="w-3 h-3"></i>
                                <span>Edit</span>
                            </button>
                            <button type="button" data-delete-designer-id="${escapeHtml(item.id)}"
                                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer">
                                <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                            </button>
                        </div>
                    </div>

                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold">
                            ${escapeHtml(item.area)}
                        </span>
                        ${
                            item.east_west
                                ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                      item.east_west === 'East'
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                                  }">${escapeHtml(item.east_west)}</span>`
                                : ''
                        }
                        ${
                            item.region
                                ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700">${escapeHtml(item.region)}</span>`
                                : ''
                        }
                    </div>

                    ${
                        item.mobile_no
                            ? `<div class="flex items-center gap-3 text-xs">
                                <span class="font-semibold text-slate-800">${escapeHtml(item.mobile_no)}</span>
                                ${digits ? `<a href="tel:${escapeHtml(digits)}" class="text-indigo-600 font-semibold">Call</a>` : ''}
                                ${digits ? `<a href="https://wa.me/${escapeHtml(waDigits)}" target="_blank" rel="noopener" class="text-emerald-600 font-semibold">WhatsApp</a>` : ''}
                               </div>`
                            : ''
                    }

                    ${
                        item.address
                            ? `<p class="text-xs text-slate-600"><span class="font-semibold text-slate-700">Address:</span> ${escapeHtml(item.address)}</p>`
                            : ''
                    }

                    ${
                        item.remarks
                            ? `<p class="text-xs text-slate-600 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100"><span class="font-semibold text-slate-700">Remarks:</span> ${escapeHtml(item.remarks)}</p>`
                            : ''
                    }
                </div>
            `;
        })
        .join('');
}

function renderSettingsSalesTeam() {
    const listEl = $('#sales-team-list');
    $('#settings-team-count').textContent = `${state.salesTeam.length} ${state.salesTeam.length === 1 ? 'person' : 'people'}`;

    if (state.salesTeam.length === 0) {
        listEl.innerHTML = `
            <div class="p-6 text-center text-xs text-slate-400">
                No sales team people added yet. Use the form above to add team members.
            </div>
        `;
        return;
    }

    listEl.innerHTML = state.salesTeam
        .map((member) => `
            <div class="px-4 py-3 flex items-center justify-between gap-3 bg-white hover:bg-slate-50/70">
                <div class="min-w-0">
                    <p class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(member.name)}</p>
                    <p class="text-xs text-slate-500 truncate">
                        ${escapeHtml(member.role || 'Sales Executive')}${member.phone ? ` &bull; ${escapeHtml(member.phone)}` : ''}
                    </p>
                </div>
                <button type="button" data-delete-team-id="${escapeHtml(member.id)}"
                    class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer shrink-0">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
                    <span>Delete</span>
                </button>
            </div>
        `)
        .join('');
}

function renderSettingsSupabaseBox() {
    const settings = loadSettings();
    $('#set-supabase-url').value = settings.supabaseUrl || '';
    $('#set-supabase-key').value = settings.supabaseAnonKey || '';

    const localCount = getLocalDesignerCount();
    const syncBox = $('#sync-local-box');
    const syncText = $('#sync-local-text');

    if (isSupabaseConfigured(settings) && localCount > 0) {
        syncBox.classList.remove('hidden');
        syncText.textContent = `You have ${localCount} local browser ${localCount === 1 ? 'entry' : 'entries'} not yet uploaded to Supabase.`;
    } else {
        syncBox.classList.add('hidden');
    }
}

// ============================================================================
// DUPLICATE CHECK HELPER
// ============================================================================
function checkDuplicateAlert() {
    const mobile = normalizePhoneDigits($('#add-mobile').value);
    const firm = $('#add-firm-name').value.trim().toLowerCase();
    const person = $('#add-person-name').value.trim().toLowerCase();

    const alertBox = $('#duplicate-alert');
    const msgBox = $('#duplicate-alert-msg');

    let match = null;
    let reason = '';

    if (mobile.length >= 7) {
        match = state.designers.find((d) => normalizePhoneDigits(d.mobile_no) === mobile);
        if (match) reason = `Mobile number <strong>${escapeHtml(match.mobile_no)}</strong> already exists`;
    }

    if (!match && firm && person) {
        match = state.designers.find(
            (d) =>
                (d.firm_name || '').trim().toLowerCase() === firm &&
                (d.person_name || '').trim().toLowerCase() === person
        );
        if (match) reason = `<strong>${escapeHtml(match.person_name)}</strong> at <strong>${escapeHtml(match.firm_name)}</strong> is already in the database`;
    }

    if (match) {
        alertBox.classList.remove('hidden');
        msgBox.innerHTML = `${reason} (Area: <strong>${escapeHtml(match.area)}</strong>). You can still edit the existing entry in Directory.`;
    } else {
        alertBox.classList.add('hidden');
    }
}

// ============================================================================
// MODALS (EDIT & DELETE)
// ============================================================================
function openEditModal(id) {
    const item = state.designers.find((d) => d.id === id);
    if (!item) {
        showToast('Designer entry not found.', 'error');
        return;
    }

    $('#edit-id').value = item.id;
    $('#edit-person-name').value = item.person_name || '';
    $('#edit-firm-name').value = item.firm_name || '';
    $('#edit-area').value = item.area || '';
    $('#edit-east-west').value = item.east_west || '';
    $('#edit-region').value = item.region || '';
    $('#edit-mobile').value = item.mobile_no || '';
    $('#edit-address').value = item.address || '';
    $('#edit-remarks').value = item.remarks || '';

    $('#edit-modal').classList.remove('hidden');
    $('#edit-person-name').focus();
    refreshIcons();
}

function closeEditModal() {
    $('#edit-modal').classList.add('hidden');
}

function findMatchingDbIdsForSelectedSheets(selectedSheets) {
    if (!Array.isArray(selectedSheets) || selectedSheets.length === 0) return [];

    const matchedIds = [];
    for (const item of state.designers) {
        const itemRegion = String(item.region || '').trim();
        const itemAreaLower = normalizeAreaText(item.area).toLowerCase();

        const matchesAny = selectedSheets.some((sheet) => {
            const targetRegion = String(sheet.mappedRegion || '').trim();
            const sheetAreaLower = normalizeAreaText(sheet.sheetName).toLowerCase();
            if (targetRegion) {
                if (itemRegion && itemRegion === targetRegion) return true;
                if (!itemRegion && matchesRegionFilter(item, targetRegion)) return true;
            }
            return Boolean(sheetAreaLower && itemAreaLower === sheetAreaLower);
        });

        if (matchesAny) {
            matchedIds.push(item.id);
        }
    }
    return matchedIds;
}

function openDeleteModal({ type, id = '', label = '', selectedSheets = [], matchedDbIds = [] }) {
    state.pendingDelete = { type, id, label, selectedSheets, matchedDbIds };
    const secondaryBtn = $('#btn-secondary-delete');
    const confirmBtn = $('#btn-confirm-delete');

    secondaryBtn.classList.add('hidden');
    confirmBtn.textContent = 'Delete';

    if (type === 'import-tabs') {
        const tabNames = selectedSheets.map((s) => s.sheetName).join(', ');
        $('#delete-modal-title').textContent = `Delete ${selectedSheets.length} Selected Sheet ${selectedSheets.length === 1 ? 'Tab' : 'Tabs'}?`;

        if (matchedDbIds.length > 0) {
            $('#delete-modal-message').textContent =
                `Selected: ${tabNames}. Remove from upload list only, or also delete ${matchedDbIds.length} matching entries from the database?`;
            secondaryBtn.textContent = 'Remove Tab(s) Only';
            secondaryBtn.classList.remove('hidden');
            confirmBtn.textContent = `Delete Tab(s) & ${matchedDbIds.length} DB Entries`;
        } else {
            $('#delete-modal-message').textContent =
                `Remove selected sheet tab(s) (${tabNames}) from this upload list?`;
            confirmBtn.textContent = selectedSheets.length === 1 ? 'Delete Tab' : `Delete ${selectedSheets.length} Tabs`;
        }
    } else if (type === 'team') {
        $('#delete-modal-title').textContent = 'Delete Sales Team Person?';
        $('#delete-modal-message').textContent = `Are you sure you want to remove "${label}"? This action cannot be undone.`;
    } else {
        $('#delete-modal-title').textContent = 'Delete Interior Designer?';
        $('#delete-modal-message').textContent = `Are you sure you want to remove "${label}"? This action cannot be undone.`;
    }

    $('#delete-modal').classList.remove('hidden');
    refreshIcons();
}

function closeDeleteModal() {
    state.pendingDelete = null;
    $('#btn-secondary-delete').classList.add('hidden');
    $('#btn-confirm-delete').textContent = 'Delete';
    $('#delete-modal').classList.add('hidden');
}

function openImportModal() {
    $('#import-modal').classList.remove('hidden');
    renderImportModal();
    refreshIcons();
}

function closeImportModal() {
    $('#import-modal').classList.add('hidden');
}

function renderImportModal() {
    const wb = state.importWorkbook;
    const optionsBar = $('#import-options-bar');
    const sheetsSection = $('#import-sheets-section');
    const previewSection = $('#import-preview-section');
    const runBtn = $('#btn-run-import');
    const runLabel = $('#btn-run-import-label');
    const deleteTabsBtn = $('#btn-delete-import-tabs');
    const deleteTabsLabel = $('#btn-delete-import-tabs-label');
    const warningEl = $('#import-warning-text');

    if (!wb) {
        $('#import-file-label').textContent = 'No file chosen yet. Each sheet tab will be detected automatically.';
        optionsBar.classList.add('hidden');
        sheetsSection.classList.add('hidden');
        previewSection.classList.add('hidden');
        runBtn.disabled = true;
        runLabel.textContent = 'Punch into Database';
        deleteTabsBtn.disabled = true;
        deleteTabsLabel.textContent = 'Delete';
        warningEl.textContent = 'Select an Excel file to preview sheets before punching into the database.';
        return;
    }

    $('#import-file-label').textContent = `Loaded "${wb.fileName}" — ${wb.sheets.length} sheet ${wb.sheets.length === 1 ? 'tab' : 'tabs'} found.`;
    optionsBar.classList.remove('hidden');
    sheetsSection.classList.remove('hidden');

    const sheetsBody = $('#import-sheets-body');
    sheetsBody.innerHTML = wb.sheets
        .map((sheet, idx) => {
            const regionOptions = [
                '<option value="">— Select Location / Region —</option>',
                ...REGION_FILTER_OPTIONS.map((opt) =>
                    `<option value="${escapeHtml(opt)}" ${sheet.mappedRegion === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>`
                ),
            ].join('');

            const colsText = sheet.detectedColumns.length > 0
                ? sheet.detectedColumns.join(', ')
                : 'Positional / Auto';

            const needsRegionWarning = sheet.selected && sheet.rawRows.length > 0 && !sheet.mappedRegion;

            return `
                <tr class="${sheet.selected ? 'bg-white' : 'bg-slate-50/70 text-slate-400'}">
                    <td class="py-2.5 px-3">
                        <input type="checkbox" data-import-sheet-check="${idx}" ${sheet.selected ? 'checked' : ''}
                            class="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer" />
                    </td>
                    <td class="py-2.5 px-3 font-semibold text-slate-900">
                        <div>${escapeHtml(sheet.sheetName)}</div>
                        ${sheet.isSummary ? '<span class="text-[10px] font-medium text-amber-600">Detected as summary tab</span>' : ''}
                    </td>
                    <td class="py-2.5 px-3 font-semibold">${sheet.rawRows.length}</td>
                    <td class="py-2.5 px-3">
                        <select data-import-sheet-region="${idx}"
                            class="w-full rounded-lg border ${needsRegionWarning ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'} px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none">
                            ${regionOptions}
                        </select>
                    </td>
                    <td class="py-2.5 px-3 text-[11px] text-slate-500">${escapeHtml(colsText)}</td>
                </tr>
            `;
        })
        .join('');

    const selectedSheetsCount = wb.sheets.filter((s) => s.selected).length;
    deleteTabsBtn.disabled = selectedSheetsCount === 0;
    deleteTabsLabel.textContent = selectedSheetsCount > 0 ? `Delete (${selectedSheetsCount})` : 'Delete';

    const autoFillMissing = Boolean($('#chk-import-autofill')?.checked);
    const skipDuplicates = Boolean($('#chk-import-skip-dups')?.checked);
    const batch = buildImportBatch(wb, state.designers, { autoFillMissing, skipDuplicates });

    $('#import-summary-text').textContent = `${batch.ready.length} ready • ${batch.skippedDuplicate} duplicates skipped`;

    const previewBody = $('#import-preview-body');
    if (batch.ready.length > 0) {
        previewSection.classList.remove('hidden');
        previewBody.innerHTML = batch.ready
            .slice(0, 5)
            .map((row) => `
                <tr>
                    <td class="py-2 px-3 text-slate-500">${escapeHtml(row._sheetName)}</td>
                    <td class="py-2 px-3 font-semibold text-slate-900">${escapeHtml(row.person_name)}</td>
                    <td class="py-2 px-3">${escapeHtml(row.firm_name)}</td>
                    <td class="py-2 px-3">${escapeHtml(row.area)}</td>
                    <td class="py-2 px-3">${escapeHtml(row.east_west || '—')}</td>
                    <td class="py-2 px-3 font-medium text-indigo-700">${escapeHtml(row.region)}</td>
                    <td class="py-2 px-3">${escapeHtml(row.mobile_no || '—')}</td>
                </tr>
            `)
            .join('');
    } else {
        previewSection.classList.add('hidden');
        previewBody.innerHTML = '';
    }

    const unmappedCount = wb.sheets.filter((s) => s.selected && s.rawRows.length > 0 && !s.mappedRegion).length;
    if (unmappedCount > 0) {
        warningEl.textContent = `${unmappedCount} selected ${unmappedCount === 1 ? 'sheet needs' : 'sheets need'} a Target Location / Region selected above.`;
        warningEl.className = 'text-xs font-semibold text-rose-600';
    } else if (batch.ready.length === 0) {
        warningEl.textContent = 'No new entries to upload (all selected rows are empty or duplicates).';
        warningEl.className = 'text-xs text-amber-700';
    } else {
        const extra = [];
        if (batch.skippedDuplicate > 0) extra.push(`${batch.skippedDuplicate} duplicates skipped`);
        if (batch.skippedEmpty > 0) extra.push(`${batch.skippedEmpty} empty rows skipped`);
        if (batch.skippedMissingRegion > 0) extra.push(`${batch.skippedMissingRegion} rows skipped without Location/Region`);
        warningEl.textContent = extra.length > 0
            ? `Ready to punch ${batch.ready.length} entries (${extra.join(', ')}).`
            : `Ready to punch ${batch.ready.length} entries into database.`;
        warningEl.className = 'text-xs text-emerald-700 font-medium';
    }

    runBtn.disabled = batch.ready.length === 0;
    runLabel.textContent = batch.ready.length > 0
        ? `Punch ${batch.ready.length} Entries into Database`
        : 'Punch into Database';
}

// ============================================================================
// EXCEL & CSV ACTIONS
// ============================================================================
function runAreaExcelExport(list, prefix = 'Interior_Designers_Area_Wise') {
    const includeSummarySheet = Boolean($('#chk-include-summary')?.checked);
    try {
        const result = exportDesignersByAreaToExcel(list, {
            includeSummarySheet,
            filePrefix: prefix,
        });
        showToast(
            `Downloaded Excel with ${result.areaCount} area sheet ${result.areaCount === 1 ? 'tab' : 'tabs'} (${result.totalRows} entries).`,
            'success'
        );
    } catch (err) {
        showToast(err.message || 'Excel export failed.', 'error');
    }
}

// ============================================================================
// EVENT LISTENERS
// ============================================================================
function bindEvents() {
    // Tab navigation
    $$('.nav-tab').forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.addEventListener('click', (e) => {
        const tabTargetBtn = e.target.closest('[data-tab-target]');
        if (tabTargetBtn) {
            switchTab(tabTargetBtn.dataset.tabTarget);
            return;
        }

        const quickAreaBtn = e.target.closest('[data-quick-area]');
        if (quickAreaBtn) {
            $('#add-area').value = quickAreaBtn.dataset.quickArea;
            $('#add-area').focus();
            return;
        }

        const areaChipBtn = e.target.closest('[data-area-chip]');
        if (areaChipBtn) {
            state.filters.areaKey = areaChipBtn.dataset.areaChip || '';
            $('#filter-area').value = state.filters.areaKey;
            renderAreaTabsAndFilterSelect();
            renderDirectory();
            refreshIcons();
            return;
        }

        const editBtn = e.target.closest('[data-edit-id]');
        if (editBtn) {
            openEditModal(editBtn.dataset.editId);
            return;
        }

        const deleteDesignerBtn = e.target.closest('[data-delete-designer-id]');
        if (deleteDesignerBtn) {
            const id = deleteDesignerBtn.dataset.deleteDesignerId;
            const item = state.designers.find((d) => d.id === id);
            openDeleteModal({
                type: 'designer',
                id,
                label: item ? `${item.person_name} — ${item.firm_name}` : 'this entry',
            });
            return;
        }

        const deleteTeamBtn = e.target.closest('[data-delete-team-id]');
        if (deleteTeamBtn) {
            const id = deleteTeamBtn.dataset.deleteTeamId;
            const member = state.salesTeam.find((m) => m.id === id);
            openDeleteModal({
                type: 'team',
                id,
                label: member ? member.name : 'this sales person',
            });
        }
    });

    // Duplicate alerts while typing
    $('#add-mobile').addEventListener('input', checkDuplicateAlert);
    $('#add-firm-name').addEventListener('input', checkDuplicateAlert);
    $('#add-person-name').addEventListener('input', checkDuplicateAlert);

    // Add Designer Form Submit
    $('#designer-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = $('#btn-save-designer');
        const eastWestChecked = document.querySelector('input[name="add-east-west"]:checked');

        const payload = {
            person_name: $('#add-person-name').value,
            firm_name: $('#add-firm-name').value,
            area: $('#add-area').value,
            east_west: eastWestChecked ? eastWestChecked.value : '',
            region: $('#add-region').value,
            mobile_no: $('#add-mobile').value,
            address: $('#add-address').value,
            remarks: $('#add-remarks').value,
        };

        if (!payload.person_name.trim()) {
            showToast('Name of the Person is mandatory.', 'error');
            $('#add-person-name').focus();
            return;
        }
        if (!payload.firm_name.trim()) {
            showToast('Name of the Firm is mandatory.', 'error');
            $('#add-firm-name').focus();
            return;
        }
        if (!payload.area.trim()) {
            showToast('Area of the Firm is mandatory.', 'error');
            $('#add-area').focus();
            return;
        }
        if (!payload.region.trim()) {
            showToast('Location / Region is mandatory.', 'error');
            $('#add-region').focus();
            return;
        }

        btn.disabled = true;
        btn.classList.add('opacity-70');
        try {
            await createDesigner(payload);
            $('#designer-form').reset();
            $('#duplicate-alert').classList.add('hidden');
            await refreshAllData();
            showToast('Interior designer saved!', 'success');
            $('#add-person-name').focus();
        } catch (err) {
            showToast(err.message || 'Failed to save entry.', 'error');
        } finally {
            btn.disabled = false;
            btn.classList.remove('opacity-70');
        }
    });

    $('#btn-reset-form').addEventListener('click', () => {
        $('#designer-form').reset();
        $('#duplicate-alert').classList.add('hidden');
    });

    // Directory Filters
    $('#filter-search').addEventListener('input', (e) => {
        state.filters.search = e.target.value;
        renderDirectory();
        refreshIcons();
    });

    $('#filter-area').addEventListener('change', (e) => {
        state.filters.areaKey = e.target.value;
        renderAreaTabsAndFilterSelect();
        renderDirectory();
        refreshIcons();
    });

    $('#filter-region').addEventListener('change', (e) => {
        state.filters.region = e.target.value;
        renderDirectory();
        refreshIcons();
    });

    $('#filter-zone').addEventListener('change', (e) => {
        state.filters.zone = e.target.value;
        renderDirectory();
        refreshIcons();
    });

    $('#btn-clear-filters').addEventListener('click', () => {
        state.filters = { search: '', areaKey: '', region: '', zone: '' };
        $('#filter-search').value = '';
        $('#filter-area').value = '';
        $('#filter-region').value = '';
        $('#filter-zone').value = '';
        renderAreaTabsAndFilterSelect();
        renderDirectory();
        refreshIcons();
    });

    $('#btn-refresh-data').addEventListener('click', async () => {
        await refreshAllData();
        showToast('Directory refreshed.', 'info');
    });

    // Excel & CSV Buttons
    $('#btn-header-excel').addEventListener('click', () => runAreaExcelExport(state.designers));
    $('#btn-sidebar-excel').addEventListener('click', () => runAreaExcelExport(state.designers));
    $('#btn-export-excel-all').addEventListener('click', () => runAreaExcelExport(state.designers));
    $('#btn-export-excel-filtered').addEventListener('click', () =>
        runAreaExcelExport(getFilteredDesigners(), 'Interior_Designers_Filtered_Areas')
    );
    $('#btn-export-csv').addEventListener('click', () => {
        try {
            const list = hasActiveFilters() ? getFilteredDesigners() : state.designers;
            exportDesignersToCsv(list);
            showToast(`Exported ${list.length} rows to CSV.`, 'success');
        } catch (err) {
            showToast(err.message || 'CSV export failed.', 'error');
        }
    });

    // Edit Modal Events
    $('#btn-close-edit-modal').addEventListener('click', closeEditModal);
    $('#btn-cancel-edit').addEventListener('click', closeEditModal);
    $('#edit-modal').addEventListener('click', (e) => {
        if (e.target === $('#edit-modal')) closeEditModal();
    });

    $('#edit-designer-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = $('#edit-id').value;
        const updates = {
            person_name: $('#edit-person-name').value,
            firm_name: $('#edit-firm-name').value,
            area: $('#edit-area').value,
            east_west: $('#edit-east-west').value,
            region: $('#edit-region').value,
            mobile_no: $('#edit-mobile').value,
            address: $('#edit-address').value,
            remarks: $('#edit-remarks').value,
        };

        if (!updates.person_name.trim() || !updates.firm_name.trim() || !updates.area.trim() || !updates.region.trim()) {
            showToast('Person Name, Firm Name, Area, and Location / Region are mandatory.', 'error');
            if (!updates.region.trim()) $('#edit-region').focus();
            return;
        }

        const btn = $('#btn-submit-edit');
        btn.disabled = true;
        try {
            await updateDesigner(id, updates);
            closeEditModal();
            await refreshAllData();
            showToast('Entry updated successfully!', 'success');
        } catch (err) {
            showToast(err.message || 'Failed to update entry.', 'error');
        } finally {
            btn.disabled = false;
        }
    });

    // Delete Modal Events
    $('#btn-cancel-delete').addEventListener('click', closeDeleteModal);
    $('#delete-modal').addEventListener('click', (e) => {
        if (e.target === $('#delete-modal')) closeDeleteModal();
    });

    $('#btn-secondary-delete').addEventListener('click', () => {
        if (!state.pendingDelete || state.pendingDelete.type !== 'import-tabs') return;
        const selectedNames = new Set(state.pendingDelete.selectedSheets.map((s) => s.sheetName));
        if (state.importWorkbook) {
            state.importWorkbook.sheets = state.importWorkbook.sheets.filter((s) => !selectedNames.has(s.sheetName));
            if (state.importWorkbook.sheets.length === 0) {
                state.importWorkbook = null;
                $('#import-file-input').value = '';
            }
        }
        closeDeleteModal();
        renderImportModal();
        showToast(`Removed ${selectedNames.size} selected ${selectedNames.size === 1 ? 'tab' : 'tabs'} from upload list.`, 'info');
    });

    $('#btn-confirm-delete').addEventListener('click', async () => {
        if (!state.pendingDelete) return;
        const { type, id, selectedSheets, matchedDbIds } = state.pendingDelete;
        try {
            if (type === 'import-tabs') {
                const selectedNames = new Set((selectedSheets || []).map((s) => s.sheetName));
                let deletedDbCount = 0;
                if (Array.isArray(matchedDbIds) && matchedDbIds.length > 0) {
                    const res = await bulkDeleteDesigners(matchedDbIds);
                    deletedDbCount = res.deleted;
                }
                if (state.importWorkbook) {
                    state.importWorkbook.sheets = state.importWorkbook.sheets.filter((s) => !selectedNames.has(s.sheetName));
                    if (state.importWorkbook.sheets.length === 0) {
                        state.importWorkbook = null;
                        $('#import-file-input').value = '';
                    }
                }
                closeDeleteModal();
                await refreshAllData();
                renderImportModal();
                if (deletedDbCount > 0) {
                    showToast(`Deleted ${deletedDbCount} database entries and removed ${selectedNames.size} ${selectedNames.size === 1 ? 'tab' : 'tabs'}.`, 'success');
                } else {
                    showToast(`Deleted ${selectedNames.size} selected ${selectedNames.size === 1 ? 'tab' : 'tabs'} from upload list.`, 'success');
                }
            } else if (type === 'team') {
                await deleteSalesMember(id);
                closeDeleteModal();
                await refreshAllData();
                showToast('Sales team person deleted.', 'success');
            } else {
                await deleteDesigner(id);
                closeDeleteModal();
                await refreshAllData();
                showToast('Interior designer deleted.', 'success');
            }
        } catch (err) {
            showToast(err.message || 'Delete failed.', 'error');
        }
    });

    // Settings: Add Sales Team Person
    $('#sales-team-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = $('#team-name').value.trim();
        const role = $('#team-role').value.trim();
        const phone = $('#team-phone').value.trim();

        if (!name) {
            showToast('Please enter the sales person name.', 'error');
            $('#team-name').focus();
            return;
        }

        try {
            await addSalesMember({ name, role, phone });
            $('#sales-team-form').reset();
            await refreshAllData();
            showToast(`Added "${name}" to sales team.`, 'success');
        } catch (err) {
            showToast(err.message || 'Failed to add sales person.', 'error');
        }
    });

    // Settings: Save & Test Supabase
    $('#supabase-settings-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const url = $('#set-supabase-url').value.trim();
        const key = $('#set-supabase-key').value.trim();
        const banner = $('#settings-connection-banner');

        const cleaned = saveSettings({ supabaseUrl: url, supabaseAnonKey: key });
        $('#set-supabase-url').value = cleaned.supabaseUrl;
        $('#set-supabase-key').value = cleaned.supabaseAnonKey;
        const result = await testSupabaseConnection();

        banner.classList.remove('hidden', 'bg-emerald-50', 'border-emerald-200', 'text-emerald-800', 'bg-rose-50', 'border-rose-200', 'text-rose-800');
        if (result.ok) {
            banner.classList.add('bg-emerald-50', 'border-emerald-200', 'text-emerald-800');
            banner.textContent = result.message;
            await refreshAllData();
            showToast('Connected to Supabase!', 'success');
        } else {
            banner.classList.add('bg-rose-50', 'border-rose-200', 'text-rose-800');
            banner.textContent = result.message;
            updateDbStatusBadge(result.mode === 'local' ? 'local' : 'error');
            showToast(result.message, 'error');
        }
    });

    // Settings: Copy Shareable Team Link
    $('#btn-copy-team-link').addEventListener('click', async () => {
        const settings = loadSettings();
        if (!isSupabaseConfigured(settings)) {
            showToast('Connect Supabase URL & Anon Key first before copying a shareable link.', 'warning');
            return;
        }
        const base = `${window.location.origin}${window.location.pathname}`;
        const shareUrl = `${base}?sbUrl=${encodeURIComponent(settings.supabaseUrl)}&sbKey=${encodeURIComponent(settings.supabaseAnonKey)}`;
        try {
            await navigator.clipboard.writeText(shareUrl);
            showToast('Shareable link copied! Anyone opening it connects automatically.', 'success');
        } catch {
            window.prompt('Copy this team link:', shareUrl);
        }
    });

    // Settings: Clear / Disconnect Supabase
    $('#btn-clear-supabase').addEventListener('click', async () => {
        clearSettings();
        $('#settings-connection-banner').classList.add('hidden');
        await refreshAllData();
        showToast('Disconnected from Supabase. Using Local Browser Mode.', 'info');
    });

    // Settings: Sync Local Entries to Supabase
    $('#btn-sync-local').addEventListener('click', async () => {
        try {
            const { uploaded } = await syncLocalDesignersToSupabase();
            await refreshAllData();
            showToast(`Uploaded ${uploaded} local entries to Supabase!`, 'success');
        } catch (err) {
            showToast(err.message || 'Sync failed.', 'error');
        }
    });

    // Sheet-Wise Excel Import Modal Events
    $('#btn-header-import').addEventListener('click', openImportModal);
    $('#btn-directory-import').addEventListener('click', openImportModal);
    $('#btn-close-import-modal').addEventListener('click', closeImportModal);
    $('#btn-cancel-import').addEventListener('click', closeImportModal);
    $('#import-modal').addEventListener('click', (e) => {
        if (e.target === $('#import-modal')) closeImportModal();
    });

    $('#import-file-input').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            state.importWorkbook = await parseExcelWorkbook(file);
            renderImportModal();
            refreshIcons();
        } catch (err) {
            state.importWorkbook = null;
            renderImportModal();
            showToast(err.message || 'Could not read Excel file.', 'error');
        }
    });

    $('#chk-import-autofill').addEventListener('change', renderImportModal);
    $('#chk-import-skip-dups').addEventListener('change', renderImportModal);

    $('#btn-import-select-all').addEventListener('click', () => {
        if (!state.importWorkbook) return;
        state.importWorkbook.sheets.forEach((s) => {
            s.selected = s.rawRows.length > 0;
        });
        renderImportModal();
    });

    $('#btn-import-select-none').addEventListener('click', () => {
        if (!state.importWorkbook) return;
        state.importWorkbook.sheets.forEach((s) => {
            s.selected = false;
        });
        renderImportModal();
    });

    $('#import-sheets-body').addEventListener('change', (e) => {
        if (!state.importWorkbook) return;
        const checkEl = e.target.closest('[data-import-sheet-check]');
        if (checkEl) {
            const idx = Number(checkEl.dataset.importSheetCheck);
            if (state.importWorkbook.sheets[idx]) {
                state.importWorkbook.sheets[idx].selected = checkEl.checked;
                renderImportModal();
            }
            return;
        }
        const regionEl = e.target.closest('[data-import-sheet-region]');
        if (regionEl) {
            const idx = Number(regionEl.dataset.importSheetRegion);
            if (state.importWorkbook.sheets[idx]) {
                state.importWorkbook.sheets[idx].mappedRegion = regionEl.value;
                renderImportModal();
            }
        }
    });

    $('#btn-run-import').addEventListener('click', async () => {
        if (!state.importWorkbook) return;
        const autoFillMissing = Boolean($('#chk-import-autofill')?.checked);
        const skipDuplicates = Boolean($('#chk-import-skip-dups')?.checked);
        const batch = buildImportBatch(state.importWorkbook, state.designers, { autoFillMissing, skipDuplicates });

        if (batch.ready.length === 0) {
            showToast('No entries ready to punch into database.', 'warning');
            return;
        }

        const runBtn = $('#btn-run-import');
        const runLabel = $('#btn-run-import-label');
        runBtn.disabled = true;

        try {
            const result = await bulkCreateDesigners(batch.ready, (done, total) => {
                runLabel.textContent = `Punching ${done} / ${total}...`;
            });
            state.importWorkbook = null;
            $('#import-file-input').value = '';
            closeImportModal();
            await refreshAllData();
            switchTab('directory');
            showToast(`Punched ${result.inserted} entries sheet-wise into database!`, 'success');
        } catch (err) {
            showToast(err.message || 'Excel import failed.', 'error');
            renderImportModal();
        }
    });

    $('#btn-delete-import-tabs').addEventListener('click', () => {
        if (!state.importWorkbook) return;
        const selectedSheets = state.importWorkbook.sheets.filter((s) => s.selected);
        if (selectedSheets.length === 0) {
            showToast('Select at least one sheet tab to delete.', 'warning');
            return;
        }
        const matchedDbIds = findMatchingDbIdsForSelectedSheets(selectedSheets);
        openDeleteModal({
            type: 'import-tabs',
            selectedSheets,
            matchedDbIds,
        });
    });

    // Escape key closes open modals
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeEditModal();
            closeDeleteModal();
            closeImportModal();
        }
    });
}

// ============================================================================
// INIT
// ============================================================================
async function init() {
    loadSettings();
    bindEvents();
    switchTab('add');
    await refreshAllData();
}

document.addEventListener('DOMContentLoaded', init);
