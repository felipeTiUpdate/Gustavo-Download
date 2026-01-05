let currentData = [];
let metadataCache = {};
let questionnaireCache = [];

document.addEventListener('DOMContentLoaded', () => {
    initMetadata().then(() => {
        initTableSelector();
        initExports();
        initFilters();
        initIdSearch();
        initUserSearch();
        initPmocForm();
        initQuestionnaireUI();
    });
});

async function initMetadata() {
    try {
        const response = await fetch('/api/table-metadata');
        metadataCache = await response.json();
    } catch (error) {
        console.error('Erro ao carregar metadados', error);
    }
}

function populateColumnFilter(tableName) {
    const select = document.getElementById('columnFilter');
    if (!select) return;
    select.innerHTML = '<option value=\"\">Auto (todas)</option>';
    const meta = metadataCache[tableName] || { columns: [] };
    meta.columns.forEach(col => {
        const opt = document.createElement('option');
        opt.value = col;
        opt.textContent = col;
        select.appendChild(opt);
    });
}

function initPmocForm() {
    const form = document.getElementById('pmocForm');
    const summary = document.getElementById('pmocSummary');
    const historyTable = document.getElementById('pmocHistoryTable');
    const refreshBtn = document.getElementById('refreshPmoc');
    if (!form || !summary) return;

    const renderHistory = (history = []) => {
        const tbody = historyTable?.querySelector('tbody');
        if (!tbody) return;
        if (!history.length) {
            tbody.innerHTML = '<tr><td colspan="6">Nenhum lançamento</td></tr>';
            return;
        }
        tbody.innerHTML = '';
        history.forEach(item => {
            const tr = document.createElement('tr');
            const fmt = (v) => Number.isFinite(v) ? v.toFixed(2) : (v ?? '-');
            tr.innerHTML = `
                <td>${item.referencia || '-'}</td>
                <td>${fmt(item.mensal_exec)} / ${fmt(item.mensal_peso)} / R$ ${fmt(item.mensal_valor)}</td>
                <td>${fmt(item.trimestral_exec)} / ${fmt(item.trimestral_peso)} / R$ ${fmt(item.trimestral_valor)}</td>
                <td>${fmt(item.corretiva_exec)} / ${fmt(item.corretiva_peso)} / R$ ${fmt(item.corretiva_valor)}</td>
                <td>${item.observacoes || '-'}</td>
                <td>${formatDate(item.created_at) || '-'}</td>
            `;
            tbody.appendChild(tr);
        });
    };

    const fetchPmoc = async () => {
        try {
            const resp = await fetch('/api/pmoc');
            const data = await resp.json();
            renderHistory(data.history || []);
            if (data.latest) {
                summary.innerHTML = buildPmocSummary(data.latest);
            }
        } catch (err) {
            console.error('Erro ao carregar PMOC', err);
        }
    };

    if (refreshBtn) refreshBtn.addEventListener('click', fetchPmoc);
    fetchPmoc();

    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const payload = {
            referencia: form.pmoc_referencia.value,
            observacoes: form.pmoc_obs.value,
            mensal: {
                executado: toNumber(form.pmoc_mensal_exec.value),
                peso: toNumber(form.pmoc_mensal_peso.value),
                valor: toNumber(form.pmoc_mensal_valor.value)
            },
            trimestral: {
                executado: toNumber(form.pmoc_trimestral_exec.value),
                peso: toNumber(form.pmoc_trimestral_peso.value),
                valor: toNumber(form.pmoc_trimestral_valor.value)
            },
            corretiva: {
                executado: toNumber(form.pmoc_corretiva_exec.value),
                peso: toNumber(form.pmoc_corretiva_peso.value),
                valor: toNumber(form.pmoc_corretiva_valor.value)
            }
        };

        try {
            await fetch('/api/pmoc', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            await fetchPmoc();
            summary.innerHTML = buildPmocSummary(payload);
        } catch (err) {
            console.error('Erro ao salvar PMOC', err);
        }
    });
}

function buildPmocSummary(entry) {
    const fmt = (v) => {
        const n = parseFloat(v);
        return Number.isFinite(n) ? n.toFixed(2) : '0.00';
    };
    const totalValor =
        toNumber(entry.mensal_valor ?? entry.mensal?.valor) +
        toNumber(entry.trimestral_valor ?? entry.trimestral?.valor) +
        toNumber(entry.corretiva_valor ?? entry.corretiva?.valor);
    return `
        <div class="d-flex flex-wrap gap-3">
            <div><strong>Ref:</strong> ${entry.referencia || '-'}</div>
            <div><strong>Mensal:</strong> Exec ${fmt(entry.mensal_exec ?? entry.mensal?.executado)}% · Peso ${fmt(entry.mensal_peso ?? entry.mensal?.peso)}% · R$ ${fmt(entry.mensal_valor ?? entry.mensal?.valor)}</div>
            <div><strong>Trimestral:</strong> Exec ${fmt(entry.trimestral_exec ?? entry.trimestral?.executado)}% · Peso ${fmt(entry.trimestral_peso ?? entry.trimestral?.peso)}% · R$ ${fmt(entry.trimestral_valor ?? entry.trimestral?.valor)}</div>
            <div><strong>Corretiva:</strong> Exec ${fmt(entry.corretiva_exec ?? entry.corretiva?.executado)}% · Peso ${fmt(entry.corretiva_peso ?? entry.corretiva?.peso)}% · R$ ${fmt(entry.corretiva_valor ?? entry.corretiva?.valor)}</div>
            <div><strong>Total R$:</strong> ${fmt(totalValor)}</div>
        </div>
    `;
}

function isDateLike(value) {
    if (!value) return false;
    const s = String(value);
    // Heurística simples para strings de data
    if (!/[0-9]/.test(s) || (!s.includes('-') && !s.includes('/'))) return false;
    const d = new Date(s);
    return !isNaN(d.getTime());
}

function formatDate(value) {
    if (!isDateLike(value)) return value;
    try {
        const d = new Date(value);
        return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
    } catch {
        return value;
    }
}

function formatCellValue(value) {
    if (value === null || value === undefined) return '-';
    if (typeof value === 'string' && isDateLike(value)) return formatDate(value);
    return value;
}

// ------------------ Questionários ------------------
function initQuestionnaireUI() {
    const applyBtn = document.getElementById('questionnaireApply');
    if (applyBtn) {
        applyBtn.addEventListener('click', () => renderQuestionnaires(questionnaireCache));
    }
}

function renderQuestionnaires(rows) {
    const card = document.getElementById('questionnaireCard');
    if (!card) return;
    if (!rows || !rows.length) {
        card.style.display = 'none';
        return;
    }
    card.style.display = 'block';

    // Assume que cada linha tem questionsJson com lista de perguntas
    const search = (document.getElementById('questionnaireSearch')?.value || '').toLowerCase();
    const typeFilter = document.getElementById('questionnaireType')?.value || '';
    const reqFilter = document.getElementById('questionnaireRequired')?.value || '';
    const acc = document.getElementById('questionnaireAccordion');
    const stats = document.getElementById('questionnaireStats');

    // Normaliza perguntas
    let questions = [];
    rows.forEach(r => {
        let parsed = [];
        try {
            parsed = JSON.parse(r.questionsJson || '[]');
        } catch (_) {
            parsed = [];
        }
        parsed.forEach(q => questions.push({ ...q, questionnaireId: r.id, questionnaireTitle: r.title || r.description }));
    });

    // Popular select de tipos
    const typeSelect = document.getElementById('questionnaireType');
    if (typeSelect && typeSelect.options.length === 1) {
        const types = Array.from(new Set(questions.map(q => q.answerType).filter(Boolean))).sort();
        types.forEach(t => {
            const opt = document.createElement('option');
            opt.value = t;
            opt.textContent = `Tipo ${t}`;
            typeSelect.appendChild(opt);
        });
    }

    // Filtros
    questions = questions.filter(q => {
        const text = `${q.description || ''} ${q.subTitle || ''}`.toLowerCase();
        const matchesText = !search || text.includes(search);
        const matchesType = !typeFilter || String(q.answerType) === typeFilter;
        const matchesReq = !reqFilter || String(!!q.requiredAnswer) === reqFilter;
        return matchesText && matchesType && matchesReq;
    });

    if (stats) {
        stats.innerHTML = `<div class="pill">Total perguntas: ${questions.length}</div>`;
    }

    // Agrupar em blocos de 10 para leitura rápida
    acc.innerHTML = '';
    const chunkSize = 10;
    for (let i = 0; i < questions.length; i += chunkSize) {
        const chunk = questions.slice(i, i + chunkSize);
        const itemId = `q-acc-${i}`;
        const header = document.createElement('div');
        header.className = 'accordion-item';
        header.innerHTML = `
            <h2 class="accordion-header" id="${itemId}-h">
                <button class="accordion-button ${i === 0 ? '' : 'collapsed'}" type="button" data-bs-toggle="collapse" data-bs-target="#${itemId}-c" aria-expanded="${i === 0}" aria-controls="${itemId}-c">
                    Perguntas ${i + 1} a ${Math.min(i + chunk.length, questions.length)}
                </button>
            </h2>
            <div id="${itemId}-c" class="accordion-collapse collapse ${i === 0 ? 'show' : ''}" aria-labelledby="${itemId}-h" data-bs-parent="#questionnaireAccordion">
                <div class="accordion-body">
                    ${chunk.map(q => `
                        <div class="question-row">
                            <div class="question-title">${q.description || '-'}</div>
                            <div class="question-meta">Tipo ${q.answerType || '-'} • ${q.requiredAnswer ? 'Obrigatória' : 'Opcional'} • ${q.subTitle || ''}</div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
        acc.appendChild(header);
    }
}

function toNumber(value) {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
}

async function initTableSelector() {
    const select = document.getElementById('tableSelect');

    // Mantém as opções renderizadas no servidor e recarrega para garantir sincronização
    try {
        const response = await fetch('/api/tables');
        const tables = await response.json();
        select.innerHTML = '';
        tables.forEach(table => {
            const option = document.createElement('option');
            option.value = table;
            option.textContent = table;
            select.appendChild(option);
        });
    } catch (error) {
        console.error('Erro ao carregar tabelas:', error);
    }

    select.addEventListener('change', () => {
        loadTableData(select.value);
        populateColumnFilter(select.value);
    });

    if (select.value) {
        loadTableData(select.value);
        populateColumnFilter(select.value);
    }
}

async function loadTableData(table) {
    const title = document.getElementById('currentTable');
    const pill = document.getElementById('pillTableName');
    const pillColumns = document.getElementById('pillColumns');
    const pillNumeric = document.getElementById('pillNumeric');
    const pillDates = document.getElementById('pillDates');
    const tableEl = document.getElementById('dataTable');
    title.textContent = `Carregando ${table}...`;
    pill.textContent = table || 'Aguardando seleção';
    tableEl.innerHTML = '';

    try {
        const response = await fetch(`/api/table/${table}?limit=1000`);
        currentData = await response.json();
        renderTable(currentData);
        title.textContent = `${table} (${currentData.length} registros)`;
        pill.textContent = table;

        const meta = metadataCache[table] || { columns: [], numeric_columns: [], date_columns: [] };
        pillColumns.textContent = `${meta.columns.length} colunas`;
        pillNumeric.textContent = `${meta.numeric_columns.length} num.`;
        pillDates.textContent = `${meta.date_columns.length} datas`;

        if (table === 'questionnaires') {
            questionnaireCache = currentData;
            renderQuestionnaires(questionnaireCache);
            document.getElementById('questionnaireCard').style.display = 'block';
        } else {
            document.getElementById('questionnaireCard').style.display = 'none';
        }
    } catch (error) {
        console.error('Erro ao carregar dados:', error);
        title.textContent = `Erro ao carregar ${table}`;
        tableEl.innerHTML = '<tr><td colspan="100%">Erro ao carregar dados</td></tr>';
        pill.textContent = 'Erro';
    }
}

function renderTable(data) {
    const table = document.getElementById('dataTable');
    table.innerHTML = '';

    if (!data || data.length === 0) {
        table.innerHTML = '<tr><td colspan="100%">Nenhum dado encontrado</td></tr>';
        return;
    }

    // Remove colunas totalmente vazias (null/undefined/'') para não poluir visão
    const keys = Object.keys(data[0]);
    const nonEmptyKeys = keys.filter(k =>
        data.some(row => row[k] !== null && row[k] !== undefined && String(row[k]).trim() !== '')
    );

    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    nonEmptyKeys.forEach(key => {
        const th = document.createElement('th');
        th.textContent = key;
        headerRow.appendChild(th);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    data.forEach(row => {
        const tr = document.createElement('tr');
        nonEmptyKeys.forEach(key => {
            const value = row[key];
            const td = document.createElement('td');
            td.textContent = formatCellValue(value);
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
    });
    table.appendChild(tbody);
}

function initExports() {
    const btnCsv = document.getElementById('exportCSV');
    const btnJson = document.getElementById('exportJSON');

    btnCsv.addEventListener('click', exportCsv);
    btnJson.addEventListener('click', exportJson);
}

function initFilters() {
    const applyBtn = document.getElementById('applyFilters');
    if (!applyBtn) return;
    applyBtn.addEventListener('click', () => {
        const search = document.getElementById('searchTerm').value.trim().toLowerCase();
        const col = document.getElementById('columnFilter')?.value || '';
        const colVal = document.getElementById('columnValue')?.value.trim().toLowerCase() || '';
        const startDate = document.getElementById('startDate').value;
        const endDate = document.getElementById('endDate').value;

        const filtered = filterData(currentData, search, startDate, endDate, col, colVal);
        renderTable(filtered);

        const title = document.getElementById('currentTable');
        const pill = document.getElementById('pillTableName');
        title.textContent = `${pill.textContent} (${filtered.length} registros filtrados)`;
    });
}

function initUserSearch() {
    const btn = document.getElementById('searchUserBtn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
        const nameInput = document.getElementById('searchUser');
        const startDate = document.getElementById('startDate').value;
        const endDate = document.getElementById('endDate').value;
        if (!nameInput.value) {
            nameInput.focus();
            return;
        }

        const title = document.getElementById('currentTable');
        const pill = document.getElementById('pillTableName');
        title.textContent = `Buscando ${nameInput.value}...`;
        pill.textContent = 'busca usuário';

        try {
            const params = new URLSearchParams({ name: nameInput.value });
            if (startDate) params.append('start_date', startDate);
            if (endDate) params.append('end_date', endDate);
            const response = await fetch(`/api/search-user?${params.toString()}`);
            const result = await response.json();

            const flattened = [];
            Object.entries(result).forEach(([tableName, rows]) => {
                rows.forEach(r => flattened.push({ _tabela: tableName, ...r }));
            });

            currentData = flattened;
            renderTable(currentData);
            title.textContent = `Usuário ${nameInput.value} (${currentData.length} registros)`;
            pill.textContent = 'resultado';
        } catch (error) {
            title.textContent = 'Erro na busca de usuário';
            console.error('Erro na busca de usuário:', error);
        }
    });
}

function initIdSearch() {
    const btn = document.getElementById('searchIdBtn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
        const idInput = document.getElementById('searchId');
        const tableSelect = document.getElementById('tableSelect');
        if (!idInput.value) {
            idInput.focus();
            return;
        }

        const title = document.getElementById('currentTable');
        const pill = document.getElementById('pillTableName');
        title.textContent = `Buscando ID ${idInput.value}...`;
        pill.textContent = 'busca ID';

        try {
            const params = new URLSearchParams({ id: idInput.value });
            if (tableSelect.value) params.append('table', tableSelect.value);
            const response = await fetch(`/api/find-id?${params.toString()}`);
            const result = await response.json();

            // Se veio mais de uma tabela, achata e anexa identificador
            const flattened = [];
            Object.entries(result).forEach(([tableName, rows]) => {
                rows.forEach(r => flattened.push({ _tabela: tableName, ...r }));
            });

            currentData = flattened;
            renderTable(currentData);
            title.textContent = `Resultados de ID (${currentData.length} registros)`;
            pill.textContent = tableSelect.value || 'todas';
        } catch (error) {
            title.textContent = 'Erro na busca por ID';
            console.error('Erro na busca por ID:', error);
        }
    });
}

function filterData(data, searchTerm, startDate, endDate, column, columnValue) {
    if (!data || data.length === 0) return [];

    return data.filter(row => {
        const values = Object.values(row).map(v => String(v ?? '').toLowerCase());
        const matchesSearch = !searchTerm || values.some(v => v.includes(searchTerm));
        const matchesColumn = !column || String(row[column] ?? '').toLowerCase().includes(columnValue);
        if (!matchesSearch || !matchesColumn) return false;

        if (!startDate && !endDate) return matchesSearch;

        // tenta achar coluna de data heurística
        const dateKey = Object.keys(row).find(k => k.toLowerCase().includes('date') || k.toLowerCase().includes('data'));
        if (!dateKey) return matchesSearch;

        const rowDate = new Date(row[dateKey]);
        if (startDate && rowDate < new Date(startDate)) return false;
        if (endDate && rowDate > new Date(endDate)) return false;

        return matchesSearch;
    });
}

function exportCsv() {
    if (!currentData || currentData.length === 0) return;
    const headers = Object.keys(currentData[0]);
    const rows = currentData.map(row => headers.map(h => `"${row[h] ?? ''}"`).join(','));
    const csv = [headers.join(','), ...rows].join('\n');
    downloadFile(csv, 'text/csv', 'dados.csv');
}

function exportJson() {
    if (!currentData || currentData.length === 0) return;
    const json = JSON.stringify(currentData, null, 2);
    downloadFile(json, 'application/json', 'dados.json');
}

function downloadFile(content, type, filename) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}
