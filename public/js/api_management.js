// 初始化API复选框
function initAPICheckboxes() {
    const container = document.getElementById('apiCheckboxes');
    if (!container) {
        console.error("API checkboxes container not found!");
        return;
    }
    container.innerHTML = '';

    // 添加普通API组标题
    const normaldiv = document.createElement('div');
    normaldiv.id = 'normaldiv';
    normaldiv.className = 'grid grid-cols-2 gap-2';
    const normalTitle = document.createElement('div');
    normalTitle.className = 'api-group-title';
    normalTitle.textContent = '普通资源';
    normaldiv.appendChild(normalTitle);
    
    // 创建普通API源的复选框
    Object.keys(API_SITES).forEach(apiKey => { // Assuming API_SITES is global or defined elsewhere
        const api = API_SITES[apiKey];
        if (api.adult) return; // 跳过成人内容API，稍后添加
        
        const checked = selectedAPIs.includes(apiKey); // selectedAPIs from app_globals.js
        
        const checkbox = document.createElement('div');
        checkbox.className = 'flex items-center';
        checkbox.innerHTML = `
            <input type="checkbox" id="api_${apiKey}" 
                   class="form-checkbox h-3 w-3 text-blue-600 bg-[#222] border border-[#333]" 
                   ${checked ? 'checked' : ''} 
                   data-api="${apiKey}">
            <label for="api_${apiKey}" class="ml-1 text-xs text-gray-400 truncate">${api.name}</label>
        `;
        normaldiv.appendChild(checkbox);
        
        // 添加事件监听器
        checkbox.querySelector('input').addEventListener('change', function() {
            updateSelectedAPIs();
            checkAdultAPIsSelected();
        });
    });
    container.appendChild(normaldiv);

    // 添加成人API列表
    addAdultAPI();

    // 初始检查成人内容状态
    checkAdultAPIsSelected();
}

// 添加成人API列表
function addAdultAPI() {
    // Assuming HIDE_BUILTIN_ADULT_APIS is global or defined elsewhere
    if (!HIDE_BUILTIN_ADULT_APIS && (localStorage.getItem('yellowFilterEnabled') === 'false')) {
        const container = document.getElementById('apiCheckboxes');
        if (!container) return;

        // 添加成人API组标题
        const adultdiv = document.createElement('div');
        adultdiv.id = 'adultdiv';
        adultdiv.className = 'grid grid-cols-2 gap-2';
        const adultTitle = document.createElement('div');
        adultTitle.className = 'api-group-title adult';
        adultTitle.innerHTML = `黄色资源采集站 <span class="adult-warning">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
        </span>`;
        adultdiv.appendChild(adultTitle);
        
        // 创建成人API源的复选框
        Object.keys(API_SITES).forEach(apiKey => { // Assuming API_SITES is global
            const api = API_SITES[apiKey];
            if (!api.adult) return; // 仅添加成人内容API
            
            const checked = selectedAPIs.includes(apiKey); // selectedAPIs from app_globals.js
            
            const checkbox = document.createElement('div');
            checkbox.className = 'flex items-center';
            checkbox.innerHTML = `
                <input type="checkbox" id="api_${apiKey}" 
                       class="form-checkbox h-3 w-3 text-blue-600 bg-[#222] border border-[#333] api-adult" 
                       ${checked ? 'checked' : ''} 
                       data-api="${apiKey}">
                <label for="api_${apiKey}" class="ml-1 text-xs text-pink-400 truncate">${api.name}</label>
            `;
            adultdiv.appendChild(checkbox);
            
            // 添加事件监听器
            checkbox.querySelector('input').addEventListener('change', function() {
                updateSelectedAPIs();
                checkAdultAPIsSelected();
            });
        });
        container.appendChild(adultdiv);
    }
}

// 检查是否有成人API被选中
function checkAdultAPIsSelected() {
    const adultBuiltinCheckboxes = document.querySelectorAll('#apiCheckboxes .api-adult:checked');
    const customApiCheckboxes = document.querySelectorAll('#customApisList .api-adult:checked'); // Assuming #customApisList exists
    
    const hasAdultSelected = adultBuiltinCheckboxes.length > 0 || customApiCheckboxes.length > 0;
    
    const yellowFilterToggle = document.getElementById('yellowFilterToggle');
    if (!yellowFilterToggle) return;

    const yellowFilterContainer = yellowFilterToggle.closest('div').parentNode;
    const filterDescription = yellowFilterContainer.querySelector('p.filter-description');
    
    if (hasAdultSelected) {
        yellowFilterToggle.checked = false;
        yellowFilterToggle.disabled = true;
        localStorage.setItem('yellowFilterEnabled', 'false');
        
        yellowFilterContainer.classList.add('filter-disabled');
        if (filterDescription) {
            filterDescription.innerHTML = '<strong class="text-pink-300">选中黄色资源站时无法启用此过滤</strong>';
        }
        
        const existingTooltip = yellowFilterContainer.querySelector('.filter-tooltip');
        if (existingTooltip) existingTooltip.remove();
    } else {
        yellowFilterToggle.disabled = false;
        yellowFilterContainer.classList.remove('filter-disabled');
        
        if (filterDescription) {
            filterDescription.innerHTML = '过滤"伦理片"等黄色内容';
        }
        
        const existingTooltip = yellowFilterContainer.querySelector('.filter-tooltip');
        if (existingTooltip) existingTooltip.remove();
    }
}

// 自定义源多选删除：平时不显示选择圈，点「多选」才进入选择态
const customApiManageState = { managing: false, selected: new Set() };
const CUSTOM_API_CHECK_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5.5 5.5L20 7"/></svg>';

// 管理条复用下载页的 download-* 样式，少写一套
function customApiManageBarHtml(count) {
    const allSelected = customAPIs.length > 0 && customApiManageState.selected.size === customAPIs.length; // customAPIs from app_globals.js
    return `<div class="download-manage-bar">
        <button type="button" class="download-select-all" onclick="toggleSelectAllCustomApis()">${allSelected ? '取消全选' : '全选'}</button>
        <span>已选 ${count} 项</span>
        <button type="button" class="download-danger download-delete-selected" onclick="removeSelectedCustomApis()"${count ? '' : ' disabled'}>删除</button>
    </div>`;
}

function toggleCustomApiManage() {
    customApiManageState.managing = !customApiManageState.managing;
    if (!customApiManageState.managing) customApiManageState.selected.clear();
    renderCustomAPIsList();
}

function toggleCustomApiSelection(index, event) {
    if (!customApiManageState.managing) return;
    // 点启用勾选框或按钮时交给它们自己处理，别顺带切换选择
    if (event && event.target.closest('input, button, label')) return;
    const idx = Number(index);
    if (!Number.isInteger(idx)) return;
    if (customApiManageState.selected.has(idx)) customApiManageState.selected.delete(idx);
    else customApiManageState.selected.add(idx);
    renderCustomAPIsList();
}

// 行改成了 div，回车/空格要自己处理，键盘也能多选
function handleCustomApiRowKey(index, event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    if (event.target.closest('input, button, label')) return;
    event.preventDefault();
    toggleCustomApiSelection(index, event);
}

function toggleSelectAllCustomApis() {
    if (!customApiManageState.managing) return;
    const allSelected = customApiManageState.selected.size === customAPIs.length; // customAPIs from app_globals.js
    customApiManageState.selected.clear();
    if (!allSelected) customAPIs.forEach((api, index) => customApiManageState.selected.add(index)); // customAPIs from app_globals.js
    renderCustomAPIsList();
}

async function removeSelectedCustomApis() {
    const indices = Array.from(customApiManageState.selected);
    if (!indices.length) return;
    const confirmed = typeof showConfirmDialog === 'function'
        ? await showConfirmDialog({ title: '删除自定义源', message: `确定删除选中的 ${indices.length} 个源？`, confirmText: '删除' })
        : true;
    if (!confirmed) return;
    customApiManageState.managing = false;
    customApiManageState.selected.clear();
    const removed = removeCustomApisByIndices(indices);
    if (typeof showToast === 'function') showToast(`已删除 ${removed} 个自定义源`, 'success');
}

// 渲染自定义API列表
function renderCustomAPIsList() {
    const container = document.getElementById('customApisList');
    if (!container) return;

    const manageBtn = document.getElementById('customApiManageBtn');
    if (manageBtn) {
        manageBtn.classList.toggle('hidden', customAPIs.length === 0); // customAPIs from app_globals.js
        manageBtn.textContent = customApiManageState.managing ? '完成' : '多选';
    }
    if (!customApiManageState.managing) customApiManageState.selected.clear();

    if (customAPIs.length === 0) { // customAPIs from app_globals.js
        container.innerHTML = '<p class="text-xs text-gray-500 text-center my-2">未添加自定义API</p>';
        return;
    }

    const managing = customApiManageState.managing;
    const bar = managing ? customApiManageBarHtml(customApiManageState.selected.size) : '';
    container.innerHTML = bar + customAPIs.map((api, index) => { // customAPIs from app_globals.js
        const selected = managing && customApiManageState.selected.has(index);
        const adultTag = api.isAdult ? '<span class="custom-api-adult">18+</span>' : '';
        const detailLine = api.detail ? `<div class="custom-api-detail">${escapeHtml(api.detail)}</div>` : '';
        // 来自订阅的源标出来自哪个订阅，几十条源混在一起时能对上号
        const subLine = api.subUrl
            ? `<div class="custom-api-sub" title="${escapeHtml(api.subUrl)}">订阅：${escapeHtml(api.subName || api.subUrl)}</div>`
            : '';
        const rowClick = managing
            ? ` onclick="toggleCustomApiSelection(${index}, event)" onkeydown="handleCustomApiRowKey(${index}, event)" role="button" tabindex="0"`
            : '';
        // 多选态下编辑/删除换成选择圈，避免误点删除
        const actions = managing
            ? `<span class="download-check${selected ? ' checked' : ''}" aria-hidden="true">${selected ? CUSTOM_API_CHECK_ICON : ''}</span>`
            : `<div class="custom-api-actions">
                <button type="button" class="custom-api-icon-btn" onclick="editCustomApi(${index})" aria-label="编辑 ${escapeHtml(api.name)}" title="编辑">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>
                </button>
                <button type="button" class="custom-api-icon-btn danger" onclick="removeCustomApi(${index})" aria-label="删除 ${escapeHtml(api.name)}" title="删除">
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 11v6"/><path d="M14 11v6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
            </div>`;
        return `
            <div class="custom-api-row${selected ? ' selected' : ''}" data-custom-row="${index}"${rowClick}>
                <input type="checkbox" id="custom_api_${index}"
                       class="custom-api-check ${api.isAdult ? 'api-adult' : ''}"
                       ${selectedAPIs.includes('custom_' + index) ? 'checked' : ''}
                       data-custom-index="${index}" aria-label="启用 ${escapeHtml(api.name)}"
                       onchange="updateSelectedAPIs(); checkAdultAPIsSelected();">
                <div class="custom-api-info">
                    <div class="custom-api-name">${adultTag}${escapeHtml(api.name)}</div>
                    <div class="custom-api-url">${escapeHtml(api.url)}</div>
                    ${detailLine}
                    ${subLine}
                </div>
                ${actions}
            </div>
        `;
    }).join('');
}

// 编辑自定义API
function editCustomApi(index) {
    if (index < 0 || index >= customAPIs.length) return; // customAPIs from app_globals.js
    const api = customAPIs[index];
    document.getElementById('customApiName').value = api.name;
    document.getElementById('customApiUrl').value = api.url;
    document.getElementById('customApiDetail').value = api.detail || '';
    const isAdultInput = document.getElementById('customApiIsAdult');
    if (isAdultInput) isAdultInput.checked = api.isAdult || false;
    const form = document.getElementById('addCustomApiForm');
    if (form) {
        form.classList.remove('hidden');
        const buttonContainer = form.querySelector('div:last-child');
        buttonContainer.innerHTML = `
            <button type="button" onclick="updateCustomApi(${index})" class="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs">更新</button>
            <button type="button" onclick="cancelEditCustomApi()" class="bg-[#444] hover:bg-[#555] text-white px-3 py-1 rounded text-xs">取消</button>
        `;
    }
}

// 自定义源和勾选状态一起落盘：新增/编辑/删除/订阅合并都走这里，别再各写一份
function persistCustomAPIs() {
    localStorage.setItem('customAPIs', JSON.stringify(customAPIs));
    localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));
    renderCustomAPIsList();
    updateSelectedApiCount();
    checkAdultAPIsSelected();
}

// 更新自定义API
function updateCustomApi(index) {
    if (index < 0 || index >= customAPIs.length) return; // customAPIs from app_globals.js
    const nameInput = document.getElementById('customApiName');
    const urlInput = document.getElementById('customApiUrl');
    const detailInput = document.getElementById('customApiDetail');
    const isAdultInput = document.getElementById('customApiIsAdult');
    const name = nameInput.value.trim();
    let url = urlInput.value.trim();
    const detail = detailInput ? detailInput.value.trim() : '';
    const isAdult = isAdultInput ? isAdultInput.checked : false;
    if (!name || !url) {
        if (typeof showToast === 'function') showToast('请输入API名称和链接', 'warning'); else console.warn('showToast not defined');
        return;
    }
    if (!/^https?:\/\/.+/.test(url)) {
        if (typeof showToast === 'function') showToast('API链接格式不正确，需以http://或https://开头', 'warning'); else console.warn('showToast not defined');
        return;
    }
    if (url.endsWith('/')) url = url.slice(0, -1);
    customAPIs[index] = Object.assign({}, customAPIs[index], { name, url, detail, isAdult }); // customAPIs from app_globals.js
    persistCustomAPIs();
    restoreAddCustomApiButtons();
    nameInput.value = '';
    urlInput.value = '';
    if (detailInput) detailInput.value = '';
    if (isAdultInput) isAdultInput.checked = false;
    document.getElementById('addCustomApiForm').classList.add('hidden');
    if (typeof showToast === 'function') showToast('已更新自定义API: ' + name, 'success'); else console.log('Updated custom API: ' + name);
}

// 取消编辑自定义API
function cancelEditCustomApi() {
    document.getElementById('customApiName').value = '';
    document.getElementById('customApiUrl').value = '';
    document.getElementById('customApiDetail').value = '';
    const isAdultInput = document.getElementById('customApiIsAdult');
    if (isAdultInput) isAdultInput.checked = false;
    
    document.getElementById('addCustomApiForm').classList.add('hidden');
    restoreAddCustomApiButtons();
}

// 恢复自定义API添加按钮
function restoreAddCustomApiButtons() {
    const form = document.getElementById('addCustomApiForm');
    if (!form) return;
    const buttonContainer = form.querySelector('div:last-child');
    if (!buttonContainer) return;
    buttonContainer.innerHTML = `
        <button type="button" onclick="addCustomApi()" class="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs">添加</button>
        <button type="button" onclick="cancelAddCustomApi()" class="bg-[#444] hover:bg-[#555] text-white px-3 py-1 rounded text-xs">取消</button>
    `;
}

// 更新选中的API列表
function updateSelectedAPIs() {
    const builtInApiCheckboxes = document.querySelectorAll('#apiCheckboxes input:checked');
    const builtInApis = Array.from(builtInApiCheckboxes).map(input => input.dataset.api);
    
    const customApiCheckboxes = document.querySelectorAll('#customApisList input:checked');
    const customApiIndices = Array.from(customApiCheckboxes).map(input => 'custom_' + input.dataset.customIndex);
    
    selectedAPIs = [...builtInApis, ...customApiIndices]; // selectedAPIs from app_globals.js
    localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));
    updateSelectedApiCount();
}

// 更新选中的API数量显示
function updateSelectedApiCount() {
    const countEl = document.getElementById('selectedApiCount');
    if (countEl) {
        countEl.textContent = selectedAPIs.length; // selectedAPIs from app_globals.js
    }
}

// 全选或取消全选API
function selectAllAPIs(selectAll = true, excludeAdult = false) {
    const checkboxes = document.querySelectorAll('#apiCheckboxes input[type="checkbox"]');
    checkboxes.forEach(checkbox => {
        if (excludeAdult && checkbox.classList.contains('api-adult')) {
            checkbox.checked = false;
        } else {
            checkbox.checked = selectAll;
        }
    });
    updateSelectedAPIs();
    checkAdultAPIsSelected();
}

// 显示添加自定义API表单
function showAddCustomApiForm() {
    const form = document.getElementById('addCustomApiForm');
    if (form) {
        form.classList.remove('hidden');
    }
}

// 取消添加自定义API
function cancelAddCustomApi() {
    const form = document.getElementById('addCustomApiForm');
    if (form) {
        form.classList.add('hidden');
        document.getElementById('customApiName').value = '';
        document.getElementById('customApiUrl').value = '';
        document.getElementById('customApiDetail').value = '';
        const isAdultInput = document.getElementById('customApiIsAdult');
        if (isAdultInput) isAdultInput.checked = false;
        restoreAddCustomApiButtons();
    }
}

// 添加自定义API
function addCustomApi() {
    const nameInput = document.getElementById('customApiName');
    const urlInput = document.getElementById('customApiUrl');
    const detailInput = document.getElementById('customApiDetail');
    const isAdultInput = document.getElementById('customApiIsAdult');
    const name = nameInput.value.trim();
    let url = urlInput.value.trim();
    const detail = detailInput ? detailInput.value.trim() : '';
    const isAdult = isAdultInput ? isAdultInput.checked : false;

    if (!name || !url) {
        if (typeof showToast === 'function') showToast('请输入API名称和链接', 'warning'); else console.warn('showToast not defined');
        return;
    }
    if (!/^https?:\/\/.+/.test(url)) {
        if (typeof showToast === 'function') showToast('API链接格式不正确，需以http://或https://开头', 'warning'); else console.warn('showToast not defined');
        return;
    }
    if (url.endsWith('/')) {
        url = url.slice(0, -1);
    }
    customAPIs.push({ name, url, detail, isAdult }); // customAPIs from app_globals.js
    const newApiIndex = customAPIs.length - 1;
    selectedAPIs.push('custom_' + newApiIndex); // selectedAPIs from app_globals.js
    persistCustomAPIs();
    nameInput.value = '';
    urlInput.value = '';
    if (detailInput) detailInput.value = '';
    if (isAdultInput) isAdultInput.checked = false;
    document.getElementById('addCustomApiForm').classList.add('hidden');
    if (typeof showToast === 'function') showToast('已添加自定义API: ' + name, 'success'); else console.log('Added custom API: ' + name);
}

// 移除自定义API
async function removeCustomApi(index) {
    if (index < 0 || index >= customAPIs.length) return; // customAPIs from app_globals.js

    const apiName = customAPIs[index].name;
    // 删源是个不可撤销的动作，先二次确认
    const confirmed = typeof showConfirmDialog === 'function'
        ? await showConfirmDialog({ title: '删除自定义源', message: `确定删除「${apiName}」？`, confirmText: '删除' })
        : true;
    if (!confirmed) return;

    removeCustomApisByIndices([index]);
    if (typeof showToast === 'function') showToast('已移除自定义API: ' + apiName, 'info'); else console.log('Removed custom API: ' + apiName);
}

// 按索引批量删除自定义源，并把 selectedAPIs 里的 custom_N 索引跟着重排，
// 返回删掉的源数量。多选删除和「删订阅连带清源」都走这里，别再各写一份。
function removeCustomApisByIndices(indices) {
    const unique = Array.from(new Set(indices))
        .filter(index => Number.isInteger(index) && index >= 0 && index < customAPIs.length) // customAPIs from app_globals.js
        .sort((a, b) => a - b);
    if (unique.length === 0) return 0;
    const removedSet = new Set(unique);
    customAPIs = customAPIs.filter((api, index) => !removedSet.has(index)); // customAPIs from app_globals.js
    selectedAPIs = selectedAPIs.reduce((acc, id) => { // selectedAPIs from app_globals.js
        if (id.startsWith('custom_')) {
            const idx = parseInt(id.slice('custom_'.length), 10);
            if (removedSet.has(idx)) return acc;
            const shift = unique.filter(r => r < idx).length;
            acc.push('custom_' + (idx - shift));
        } else {
            acc.push(id);
        }
        return acc;
    }, []);
    persistCustomAPIs();
    return unique.length;
}

// 删除某个订阅导入的全部自定义源（按 subUrl 匹配），返回删掉的源数量
function removeCustomApisBySubscription(subUrl) {
    if (!subUrl) return 0;
    const indices = [];
    customAPIs.forEach((api, index) => { // customAPIs from app_globals.js
        if (api.subUrl === subUrl) indices.push(index);
    });
    return removeCustomApisByIndices(indices);
}

// 获取自定义API信息
function getCustomApiInfo(customApiIndex) {
    const index = parseInt(customApiIndex);
    if (isNaN(index) || index < 0 || index >= customAPIs.length) { // customAPIs from app_globals.js
        return null;
    }
    return customAPIs[index];
}
