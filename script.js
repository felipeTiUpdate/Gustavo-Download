// Busca por Task ID
$(document).ready(function() {
    // Configuração do modal de busca
    $('#searchButton').click(function() {
        const taskId = $('#taskIdInput').val();
        if (!taskId) return;

        $('#searchResults').html('<div class="text-center"><div class="spinner-border" role="status"><span class="visually-hidden">Carregando...</span></div></div>');

        fetch(`/buscar?taskid=${taskId}`)
            .then(response => response.json())
            .then(data => {
                if (data.length === 0) {
                    $('#searchResults').html('<div class="alert alert-warning">Nenhum resultado encontrado para este Task ID.</div>');
                    return;
                }

                let html = '<div class="list-group">';
                data.forEach(item => {
                    html += `
                        <a href="#" class="list-group-item list-group-item-action">
                            <div class="d-flex w-100 justify-content-between">
                                <h5 class="mb-1">${item._tabela}</h5>
                                <small class="text-muted">${item._coluna_taskid}</small>
                            </div>
                            <p class="mb-1">${JSON.stringify(item, null, 2)}</p>
                        </a>
                    `;
                });
                html += '</div>';
                $('#searchResults').html(html);
            })
            .catch(error => {
                $('#searchResults').html(`<div class="alert alert-danger">Erro na busca: ${error.message}</div>`);
            });
    });

    // Filtros de tabela
    $('input[id^="filter_"]').on('keyup', function() {
        const table = $('#dataTable').DataTable();
        const columnIndex = $(this).attr('id').replace('filter_', '');
        table.column(columnIndex).search(this.value).draw();
    });
});

// Filtro de trabalhos por usuário
document.getElementById('userFilterBtn').addEventListener('click', async () => {
    const userId = document.getElementById('userFilter').value;
    const date = document.getElementById('dateFilter').value;
    
    if (!userId) {
        alert('Por favor, informe o ID do usuário');
        return;
    }
    
    try {
        const response = await fetch(`/user-tasks?user_id=${userId}${date ? `&start_date=${date}` : ''}`);
        const data = await response.json();
        
        const resultsDiv = document.getElementById('filterResults');
        resultsDiv.innerHTML = `
            <div class="card">
                <div class="card-header bg-success text-white">
                    <i class="bi bi-person-badge"></i> Resultados
                </div>
                <div class="card-body">
                    <h5>Usuário ID: ${userId}</h5>
                    <p class="lead">Total de trabalhos: ${data.total_tasks}</p>
                    ${date ? `<p>Período: a partir de ${new Date(date).toLocaleDateString()}</p>` : ''}
                </div>
            </div>
        `;
    } catch (error) {
        console.error('Erro:', error);
    }
});

// Filtro de instalações de equipamentos
document.getElementById('equipmentFilterBtn').addEventListener('click', async () => {
    try {
        const response = await fetch('/equipment-installations');
        const data = await response.json();
        
        let html = `<div class="card">
            <div class="card-header bg-info text-white">
                <i class="bi bi-pc-display"></i> Instalações de Equipamentos
            </div>
            <div class="card-body table-responsive">
                <table class="table table-striped">
                    <thead>
                        <tr>
                            <th>ID</th>
                            <th>Equipamento</th>
                            <th>Instalado por</th>
                            <th>Data</th>
                        </tr>
                    </thead>
                    <tbody>`;
        
        data.forEach(item => {
            html += `
                        <tr>
                            <td>${item.equipment_id}</td>
                            <td>${item.name}</td>
                            <td>${item.installer}</td>
                            <td>${new Date(item.installation_date).toLocaleDateString()}</td>
                        </tr>`;
        });
        
        html += `
                    </tbody>
                </table>
            </div>
        </div>`;
        
        document.getElementById('filterResults').innerHTML = html;
    } catch (error) {
        console.error('Erro:', error);
    }
});

// Busca Avançada
document.getElementById('advancedSearchBtn').addEventListener('click', async () => {
    const searchTerm = document.getElementById('globalSearch').value;
    const table = document.getElementById('searchTable').value;
    
    if (!searchTerm) {
        alert('Por favor, digite um termo para buscar');
        return;
    }
    
    try {
        let url = `/search?q=${encodeURIComponent(searchTerm)}`;
        if (table) url += `&table=${encodeURIComponent(table)}`;
        
        const response = await fetch(url);
        const results = await response.json();
        
        const resultsDiv = document.getElementById('advancedSearchResults');
        let html = '';
        
        for (const [tableName, data] of Object.entries(results)) {
            if (data.length > 0) {
                html += `
                <div class="card mb-3">
                    <div class="card-header bg-secondary text-white">
                        Resultados na tabela: ${tableName}
                    </div>
                    <div class="card-body table-responsive">
                        <table class="table table-striped">
                            <thead>
                                <tr>${Object.keys(data[0]).map(key => `<th>${key}</th>`).join('')}</tr>
                            </thead>
                            <tbody>${data.map(row => 
                                `<tr>${Object.values(row).map(val => `<td>${val}</td>`).join('')}</tr>`
                            ).join('')}</tbody>
                        </table>
                    </div>
                </div>`;
            }
        }
        
        resultsDiv.innerHTML = html || '<div class="alert alert-info">Nenhum resultado encontrado</div>';
    } catch (error) {
        console.error('Erro na busca:', error);
        alert('Ocorreu um erro na busca');
    }
});

// Ativar tooltips
$(function () {
    $('[data-bs-toggle="tooltip"]').tooltip()
});

// Carrega e constrói o formulário de filtros
document.addEventListener('DOMContentLoaded', async () => {
    try {
        const response = await fetch('/table-metadata');
        const metadata = await response.json();
        
        const formDiv = document.getElementById('advancedFilterForm');
        let html = `
            <div class="row g-3">
                <div class="col-md-4">
                    <label class="form-label">Tabela</label>
                    <select class="form-select" id="filterTable">
                        <option value="">Todas as tabelas</option>
                        ${Object.keys(metadata).map(table => 
                            `<option value="${table}">${table}</option>`).join('')}
                    </select>
                </div>
                <div class="col-md-4">
                    <label class="form-label">Termo Geral</label>
                    <input type="text" class="form-control" id="generalSearch" 
                           placeholder="Termo para buscar em todas colunas">
                </div>
                <div class="col-md-4">
                    <label class="form-label">Limite</label>
                    <input type="number" class="form-control" id="resultLimit" value="100">
                </div>
            </div>
            <div id="dynamicFilters" class="mt-4"></div>
        `;
        
        formDiv.innerHTML = html;
        
        // Atualiza campos dinâmicos quando a tabela é selecionada
        document.getElementById('filterTable').addEventListener('change', function() {
            updateDynamicFilters(this.value, metadata);
        });
        
    } catch (error) {
        console.error('Erro ao carregar metadados:', error);
    }
});

// Atualiza os campos de filtro específicos
async function updateDynamicFilters(selectedTable, metadata) {
    const filtersDiv = document.getElementById('dynamicFilters');
    
    if (!selectedTable) {
        filtersDiv.innerHTML = '';
        return;
    }
    
    const tableMeta = metadata[selectedTable];
    let html = '<h5 class="mb-3">Filtros Específicos</h5><div class="row g-3">';
    
    // Adiciona filtros para cada coluna
    tableMeta.columns.forEach(column => {
        const colType = tableMeta.date_columns.includes(column) ? 'date' : 
                       tableMeta.numeric_columns.includes(column) ? 'number' : 'text';
        
        html += `
            <div class="col-md-4">
                <label class="form-label">${column}</label>
                ${colType === 'date' ? 
                    `<input type="date" class="form-control" data-column="${column}">` :
                 colType === 'number' ? 
                    `<input type="number" class="form-control" data-column="${column}">` :
                    `<input type="text" class="form-control" data-column="${column}">`}
            </div>
        `;
    });
    
    html += '</div>';
    filtersDiv.innerHTML = html;
}

// Configuração inicial
document.addEventListener('DOMContentLoaded', () => {
    initPremiumDashboard();
});

// Inicialização premium
function initPremiumDashboard() {
    // Carrega a primeira tabela
    loadPremiumTableData();
    
    // Configura eventos
    document.getElementById('premiumApplyBtn').addEventListener('click', loadPremiumTableData);
}

// Carrega dados com estilo premium
async function loadPremiumTableData() {
    const table = document.getElementById('premiumTableSelect').value;
    const tableTitle = document.getElementById('premiumTableTitle');
    const dataTable = document.getElementById('premiumDataTable');
    
    // Feedback visual
    tableTitle.innerHTML = `<i class="bi bi-hourglass"></i> Carregando ${table}...`;
    dataTable.innerHTML = '<tr><td colspan="100%" class="text-center py-5"><div class="spinner-border text-primary"></div></td></tr>';
    
    try {
        const response = await fetch(`/table/${table}`);
        const data = await response.json();
        
        renderPremiumTable(data, table);
        
    } catch (error) {
        tableTitle.innerHTML = `<i class="bi bi-exclamation-triangle"></i> Erro ao carregar ${table}`;
        dataTable.innerHTML = `<tr><td colspan="100%" class="text-center text-danger py-5">${error.message}</td></tr>`;
    }
}

// Renderização premium
function renderPremiumTable(data, tableName) {
    const tableTitle = document.getElementById('premiumTableTitle');
    const dataTable = document.getElementById('premiumDataTable');
    
    tableTitle.innerHTML = `<i class="bi bi-table"></i> ${tableName} (${data.length} registros)`;
    
    if (data.length === 0) {
        dataTable.innerHTML = '<tr><td colspan="100%" class="text-center py-5">Nenhum dado encontrado</td></tr>';
        return;
    }
    
    // Cabeçalho
    let html = '<thead class="table-dark"><tr>';
    Object.keys(data[0]).forEach(key => {
        html += `<th>${key}</th>`;
    });
    html += '</tr></thead>';
    
    // Dados
    html += '<tbody>';
    data.forEach(row => {
        html += '<tr>';
        Object.values(row).forEach(value => {
            html += `<td>${value || '-'}</td>`;
        });
        html += '</tr>';
    });
    html += '</tbody>';
    
    dataTable.innerHTML = html;
}

// Variáveis globais
let currentData = [];
let currentTable = '';

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
    // Carrega a primeira tabela
    loadInitialData();
    
    // Configura eventos
    document.getElementById('applyFilters').addEventListener('click', applyFilters);
    document.getElementById('exportCsv').addEventListener('click', exportToCsv);
    document.getElementById('exportJson').addEventListener('click', exportToJson);
});

// Carrega dados iniciais
async function loadInitialData() {
    const firstTable = document.querySelector('#tableSelect option').value;
    currentTable = firstTable;
    await loadTableData(firstTable);
}

// Aplica todos os filtros
async function applyFilters() {
    const table = document.getElementById('tableSelect').value;
    currentTable = table;
    
    showLoading();
    await loadTableData(table);
    filterLocalData();
}

// Carrega dados da tabela
async function loadTableData(table) {
    try {
        const response = await fetch(`/table/${table}`);
        currentData = await response.json();
        renderDataTable();
    } catch (error) {
        showError('Erro ao carregar dados da tabela');
    }
}

// Renderiza os dados na tabela
function renderDataTable() {
    $('#mainDataTable').DataTable({
        destroy: true,
        data: currentData,
        columns: Object.keys(currentData[0]).map(key => ({ 
            title: key, 
            data: key 
        })),
        language: {
            url: 'https://cdn.datatables.net/plug-ins/1.13.6/i18n/pt-BR.json'
        }
    });
    
    document.getElementById('currentTable').textContent = 
        `${currentTable} (${currentData.length} registros)`;
}

// Filtra os dados localmente
function filterLocalData() {
    const startDate = document.getElementById('startDate').value;
    const endDate = document.getElementById('endDate').value;
    const searchTerm = document.getElementById('textFilter').value.toLowerCase();

    const filteredData = currentData.filter(item => {
        // Filtro por data
        let dateValid = true;
        if (startDate || endDate) {
            const dateColumns = Object.keys(item).filter(key => 
                key.toLowerCase().includes('date'));
            
            if (dateColumns.length > 0) {
                const dateColumn = dateColumns[0];
                const itemDate = new Date(item[dateColumn]);
                const start = startDate ? new Date(startDate) : null;
                const end = endDate ? new Date(endDate) : null;

                dateValid = (!start || itemDate >= start) && 
                            (!end || itemDate <= end);
            }
        }

        // Filtro por texto
        let textValid = true;
        if (searchTerm) {
            textValid = Object.values(item).some(value => 
                String(value).toLowerCase().includes(searchTerm));
        }

        return dateValid && textValid;
    });

    renderFilteredData(filteredData);
}

function renderFilteredData(data) {
    const table = $('#mainDataTable').DataTable();
    table.clear();
    table.rows.add(data);
    table.draw();
    
    document.getElementById('currentTable').textContent = 
        `${currentTable} (${data.length} registros filtrados)`;
}

// Exporta para CSV
function exportToCsv() {
    let csv = '';
    const headers = Object.keys(currentData[0]);
    
    csv += headers.join(',') + '\n';
    
    currentData.forEach(item => {
        csv += headers.map(header => `"${item[header]}"`).join(',') + '\n';
    });
    
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentTable}_export.csv`;
    a.click();
}

// Exporta para JSON
function exportToJson() {
    const json = JSON.stringify(currentData, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentTable}_export.json`;
    a.click();
}

// Mostra estado de loading
function showLoading() {
    document.getElementById('currentTable').textContent = 'Carregando...';
}

// Mostra mensagem de erro
function showError(message) {
    const tableElement = document.getElementById('mainDataTable');
    tableElement.innerHTML = `<tr><td colspan="100%" class="text-center text-danger">${message}</td></tr>`;
}