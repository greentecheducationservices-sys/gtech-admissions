(() => {
    'use strict';

    const SUPABASE_URL = 'https://yefezksjguqjabhjlwqj.supabase.co';
    const SUPABASE_ANON_KEY = 'sb_publishable_AatsIdadiJTKodPXVoDUkg_deaHj95i';
    const _supabase = window._gtechSupabase || (
        (window.supabase && typeof window.supabase.createClient === 'function')
            ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
            : null
    );
    if (_supabase) window._gtechSupabase = _supabase;

    const ADMIN_EMAIL = 'admin@gtechadmissions.com';
    const OTP_BACKEND_URL = window.GTECH_OTP_API || '/api/mail';
    const MAIL_NOTIFY_URL = window.GTECH_MAIL_API || '/api/mail';
    const EARLY_OFFER_DEADLINE_ISO = '2027-03-16T23:59:59+05:30';
    const SESSION_KEY = 'gtech_student_session';
    const ID_MAP_KEY = 'gtech_id_by_email';
    const REGISTERED_KEY = 'gtech_registered_students';
    const TOP_UNIVERSITIES_ADMIN_KEY = 'gtech_top_universities_admin';

    const SCH_OPTION_LABELS = {
        inter: {
            optionText: 'Inter Marks (%)',
            inputLabel: 'Enter Inter Marks (%)',
            placeholder: 'e.g. 95'
        },
        pcm: {
            optionText: 'PCM Marks (%)',
            inputLabel: 'Enter PCM Marks (%)',
            placeholder: 'e.g. 92'
        },
        mains: {
            optionText: 'JEE Marks / Percentile (%)',
            inputLabel: 'Enter JEE Marks / Percentile (%)',
            placeholder: 'e.g. 88.5'
        },
        eamcet: {
            optionText: 'AP EAMCET Rank',
            inputLabel: 'Enter AP EAMCET Rank',
            placeholder: 'e.g. 12500'
        }
    };

    const CRITERIA_DISPLAY_LABELS = {
        inter: 'Inter %',
        pcm: 'PCM %',
        mains: 'JEE %',
        eamcet: 'EAMCET Rank'
    };

    const state = {
        stateFilter: 'ALL',
        universities: [],
        topUniversities: [],
        inquiries: [],
        referredStudents: [],
        currentStudent: null,
        authUser: null,
        financeRecord: null,
        pendingRegistration: null,
        pendingLoginEmail: '',
        otpTokens: {
            register: '',
            login: ''
        },
        pendingPostLoginAction: null,
        currentSlide: 0,
        incomingReferralCode: '',
        activeDashboardTab: 'dashboard',
        regCooldownTimer: null,
        loginCooldownTimer: null,
        cardScores: {},
        lastScholarshipOffer: null,
        budgetPerYear: null
    };

    function escapeJsSingleQuote(str) {
        return String(str ?? '')
            .replace(/\\/g, '\\\\')
            .replace(/'/g, "\\'")
            .replace(/\r?\n/g, ' ');
    }

    function escapeHtmlAttr(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function isSearchEngineBot() {
        return /googlebot|bingbot|yandex|duckduckbot|baiduspider|slurp/i.test(navigator.userAgent || '');
    }

    function readIdMap() {
        try {
            return JSON.parse(localStorage.getItem(ID_MAP_KEY) || '{}') || {};
        } catch (_) {
            return {};
        }
    }

    function writeIdMap(map) {
        try {
            localStorage.setItem(ID_MAP_KEY, JSON.stringify(map || {}));
        } catch (_) {}
    }

    function recordRegisteredStudent(profile) {
        const email = String(profile?.email || '').trim().toLowerCase();
        if (!email) return;
        try {
            const current = JSON.parse(localStorage.getItem(REGISTERED_KEY) || '{}') || {};
            current[email] = {
                ...(current[email] || {}),
                ...profile,
                email,
                gtech_id: profile.gtech_id || profile.student_id || current[email]?.gtech_id || getPersistentGtechIdForEmail(email)
            };
            localStorage.setItem(REGISTERED_KEY, JSON.stringify(current));
        } catch (_) {}
    }

    function getPersistentGtechIdForEmail(email, preferredId = '') {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPref = String(preferredId || '').trim().toUpperCase();
        const idMap = readIdMap();

        if (cleanEmail && idMap[cleanEmail]) {
            return idMap[cleanEmail];
        }

        if (cleanPref) {
            if (cleanEmail) {
                idMap[cleanEmail] = cleanPref;
                writeIdMap(idMap);
            }
            return cleanPref;
        }

        const existing = state.currentStudent || (() => {
            try {
                return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
            } catch (_) {
                return null;
            }
        })();

        const existingId = String(existing?.student_id || existing?.gtech_id || existing?.id || '').trim().toUpperCase();
        if (existingId && (!cleanEmail || String(existing?.email || '').trim().toLowerCase() === cleanEmail)) {
            if (cleanEmail) {
                idMap[cleanEmail] = existingId;
                writeIdMap(idMap);
            }
            return existingId;
        }

        const generated = `GTECH${Math.floor(6000 + Math.random() * 3999)}`;
        if (cleanEmail) {
            idMap[cleanEmail] = generated;
            writeIdMap(idMap);
        }
        return generated;
    }

    function normalizeStudentProfile(rawProfile) {
        if (!rawProfile || typeof rawProfile !== 'object') return null;
        const email = String(rawProfile.email || '').trim().toLowerCase();
        const rawId = String(rawProfile.student_id || rawProfile.gtech_id || rawProfile.id || '').trim().toUpperCase();
        const gtechId = getPersistentGtechIdForEmail(email, rawId);
        const fullName = rawProfile.full_name || rawProfile.name || (email ? email.split('@')[0] : 'Gtech Student');
        const mobile = rawProfile.mobile || rawProfile.phone || '';

        return {
            ...rawProfile,
            id: gtechId,
            student_id: gtechId,
            gtech_id: gtechId,
            referral_code: String(rawProfile.referral_code || gtechId).toUpperCase(),
            full_name: fullName,
            name: fullName,
            mobile,
            phone: mobile,
            email,
            loginAt: rawProfile.loginAt || Date.now()
        };
    }

    function saveStudentSession(rawProfile) {
        const normalized = normalizeStudentProfile(rawProfile);
        if (!normalized) return null;
        state.currentStudent = normalized;
        recordRegisteredStudent(normalized);
        try {
            localStorage.setItem(SESSION_KEY, JSON.stringify(normalized));
        } catch (_) {}
        if (typeof window.syncStudentIdentityUI === 'function') {
            window.syncStudentIdentityUI(normalized);
        }
        return normalized;
    }

    function syncPageScreenVisibility(forceShowHome = false) {
        const authScreen = document.getElementById('auth-first-screen');
        const homeContent = document.getElementById('home-page-content');
        if (!authScreen && !homeContent) return;

        const hasSession = Boolean(state.currentStudent || localStorage.getItem(SESSION_KEY));
        if (forceShowHome || hasSession || isSearchEngineBot()) {
            authScreen?.classList.add('hidden');
            homeContent?.classList.remove('hidden');
        } else {
            authScreen?.classList.remove('hidden');
            homeContent?.classList.add('hidden');
        }
    }

    function ensureFilterBarVisible() {
        const stateBar = document.getElementById('state-filter-bar');
        if (stateBar) {
            stateBar.classList.remove('hidden');
            stateBar.style.display = 'flex';
            let parent = stateBar.parentElement;
            while (parent && parent !== document.body && parent.id !== 'home-page-content') {
                parent.classList.remove('hidden');
                parent = parent.parentElement;
            }
            stateBar.querySelectorAll('.state-btn').forEach(btn => {
                btn.classList.remove('hidden');
                btn.style.display = 'inline-flex';
            });
        }
    }

    function reorderFilterButtonsEntranceFirst() {
        const entranceBtn = document.querySelector('.state-btn[data-state="Entrance Exams"]');
        const allBtn = document.querySelector('.state-btn[data-state="ALL"]');
        if (entranceBtn && allBtn && entranceBtn.parentNode === allBtn.parentNode) {
            allBtn.parentNode.insertBefore(entranceBtn, allBtn);
        }
    }

    function syncAssistanceTypeSelectOptions() {
        const select = document.getElementById('guide-assistance');
        if (!select) return;

        const currentVal = select.value;
        const options = [
            { value: 'Get Direct Admission', label: 'Get Direct Admission' },
            { value: 'Apply Entrance Exam', label: 'Apply Entrance Exam' },
            { value: 'EAMCET Counselling Help', label: 'EAMCET Counselling Help' }
        ];

        select.innerHTML = options
            .map(o => `<option value="${escapeHtmlAttr(o.value)}">${escapeHtmlAttr(o.label)}</option>`)
            .join('');

        if (currentVal) {
            const lower = currentVal.toLowerCase();
            if (lower.includes('entrance') || lower.includes('expert application')) {
                select.value = 'Apply Entrance Exam';
            } else if (lower.includes('eamcet')) {
                select.value = 'EAMCET Counselling Help';
            } else {
                select.value = 'Get Direct Admission';
            }
        }
    }

    function isBeforeMarch16_2027(dateObj = new Date()) {
        return dateObj.getTime() <= new Date(EARLY_OFFER_DEADLINE_ISO).getTime();
    }

    function getUniKey(uni, fallbackIdx = 0) {
        return String(uni?.id ?? uni?.name ?? `uni_${fallbackIdx}`);
    }

    function formatINR(value) {
        const num = Number(value || 0);
        return `₹${num.toLocaleString('en-IN')}`;
    }

    function normalizeScholarshipConfig(uni) {
        let raw = uni?.scholarship_rules ?? uni?.scholarships ?? uni?.scholarship_config ?? null;
        if (typeof raw === 'string') {
            try {
                raw = JSON.parse(raw);
            } catch (_) {
                raw = null;
            }
        }

        let parsedBranches = uni?.branches;
        if (typeof parsedBranches === 'string') {
            try {
                parsedBranches = JSON.parse(parsedBranches);
            } catch (_) {
                parsedBranches = null;
            }
        }

        const slabs = Array.isArray(raw?.slabs)
            ? raw.slabs
            : (Array.isArray(raw?.rules) ? raw.rules : (Array.isArray(raw) ? raw : []));

        const branchScholarships = Array.isArray(raw?.branch_scholarships)
            ? raw.branch_scholarships
            : (Array.isArray(raw?.branchRules) ? raw.branchRules : []);

        const byBranchObj = (raw?.branch_scholarships_by_branch && typeof raw.branch_scholarships_by_branch === 'object')
            ? raw.branch_scholarships_by_branch
            : {};

        if (parsedBranches && typeof parsedBranches === 'object') {
            const entries = Array.isArray(parsedBranches)
                ? parsedBranches.map(item => [item?.branch || item?.name, item])
                : Object.entries(parsedBranches);

            entries.forEach(([bKey, bVal]) => {
                if (!bKey || !bVal || typeof bVal !== 'object') return;
                const bRules = Array.isArray(bVal.slabs)
                    ? bVal.slabs
                    : (Array.isArray(bVal.scholarships) ? bVal.scholarships : (Array.isArray(bVal.rules) ? bVal.rules : []));
                if (bRules.length > 0) {
                    const existing = Array.isArray(byBranchObj[bKey]) ? byBranchObj[bKey] : [];
                    byBranchObj[bKey] = [...existing, ...bRules.map(r => ({ ...r, branch: r.branch || bKey }))];
                }
            });
        }

        if (!raw || typeof raw !== 'object') {
            const hasBranchRules = Object.keys(byBranchObj).length > 0;
            if (!hasBranchRules && !uni?.extra_concession_text && !uni?.expert_phone) return null;
            return {
                enabled: hasBranchRules,
                multi_mode: 'best_of',
                slabs: [],
                branch_scholarships: [],
                branch_scholarships_by_branch: byBranchObj,
                extra_concession_text: String(uni?.extra_concession_text || '').trim(),
                expert_phone: String(uni?.expert_phone || '').trim()
            };
        }

        const hasRules =
            raw.enabled === true ||
            slabs.length > 0 ||
            branchScholarships.length > 0 ||
            Object.keys(byBranchObj).length > 0 ||
            Boolean(raw.extra_concession_text || uni?.extra_concession_text);

        return {
            ...raw,
            enabled: hasRules,
            multi_mode: raw.multi_mode || 'best_of',
            slabs,
            branch_scholarships: branchScholarships,
            branch_scholarships_by_branch: byBranchObj,
            extra_concession_text: String(raw.extra_concession_text || uni?.extra_concession_text || '').trim(),
            expert_phone: String(raw.expert_phone || uni?.expert_phone || '').trim()
        };
    }

    function parseScholarshipRules(rawRulesOrUni) {
        if (!rawRulesOrUni) return null;
        if (typeof rawRulesOrUni === 'object' && ('name' in rawRulesOrUni || 'branches' in rawRulesOrUni || 'scholarship_rules' in rawRulesOrUni)) {
            return normalizeScholarshipConfig(rawRulesOrUni);
        }
        return normalizeScholarshipConfig({ scholarship_rules: rawRulesOrUni });
    }

    function hasAdminScholarshipSlabs(uni) {
        if (!uni || isEntranceExamOnlyMode(uni)) return false;
        const rules = parseScholarshipRules(uni);
        if (!rules) return false;
        const slabs = Array.isArray(rules.slabs) ? rules.slabs : [];
        const branchRules = getBranchRulesListForUni(uni);
        return (rules.enabled && slabs.length > 0) || branchRules.length > 0;
    }

    function getBranchRulesListForUni(uni, targetBranch = '') {
        const rules = normalizeScholarshipConfig(uni) || {};
        const collected = [];

        const addRule = (r, fallbackBranch = '') => {
            if (!r || typeof r !== 'object') return;
            const bName = String(r.branch || fallbackBranch || '').trim();
            if (!bName || bName.toUpperCase() === 'ALL') return;

            const minVal = Number(r.min ?? r.min_percent ?? r.minPercentage ?? r.from ?? 0);
            const maxVal = Number(r.max ?? r.max_percent ?? r.maxPercentage ?? r.to ?? 100);
            const val = Number(r.value ?? r.discount ?? r.percentage ?? r.amount ?? r.concession ?? 0);
            const type = r.type || (r.amount && !r.percentage ? 'flat' : 'percent');
            const criterion = String(r.criterion || r.criteria || 'inter').trim().toLowerCase();

            const isDup = collected.some(
                item =>
                    item.branch.toLowerCase() === bName.toLowerCase() &&
                    item.criterion === criterion &&
                    Number(item.min) === minVal &&
                    Number(item.max) === maxVal &&
                    Number(item.value) === val &&
                    item.type === type
            );

            if (!isDup) {
                collected.push({
                    ...r,
                    branch: bName,
                    criterion,
                    min: minVal,
                    max: maxVal,
                    value: val,
                    type,
                    note: r.note || r.label || ''
                });
            }
        };

        if (Array.isArray(rules.branch_scholarships)) {
            rules.branch_scholarships.forEach(r => addRule(r));
        }

        if (rules.branch_scholarships_by_branch && typeof rules.branch_scholarships_by_branch === 'object') {
            Object.entries(rules.branch_scholarships_by_branch).forEach(([bKey, listOrObj]) => {
                const items = Array.isArray(listOrObj) ? listOrObj : (listOrObj && typeof listOrObj === 'object' ? [listOrObj] : []);
                items.forEach(r => addRule(r, bKey));
            });
        }

        if (Array.isArray(rules.slabs)) {
            rules.slabs.forEach(s => addRule(s));
        }

        if (!targetBranch) return collected;
        const cleanTarget = String(targetBranch).trim().toLowerCase();
        return collected.filter(r => String(r.branch || '').trim().toLowerCase() === cleanTarget);
    }

    function formatRuleBenefit(rule) {
        const val = Number(rule?.value || 0);
        if (rule?.type === 'flat') return `${formatINR(val)}/yr Off`;
        return `${val}% Tuition Off`;
    }

    function formatRuleRange(rule) {
        const critLabel = CRITERIA_DISPLAY_LABELS[String(rule?.criterion || 'inter').toLowerCase()] || String(rule?.criterion || '').toUpperCase();
        const minVal = rule?.min ?? 0;
        const maxVal = rule?.max ?? 100;
        return `${critLabel} ${minVal}–${maxVal}`;
    }

    function buildScholarshipBreakdownHtml(uni, chosenBranch = '') {
        if (!uni || isEntranceExamOnlyMode(uni) || !hasAdminScholarshipSlabs(uni)) {
            return '';
        }

        const rules = parseScholarshipRules(uni);
        if (!rules) return '';

        const slabs = Array.isArray(rules.slabs) ? rules.slabs : [];
        const branchRules = getBranchRulesListForUni(uni);
        const activeBranchRules = chosenBranch ? getBranchRulesListForUni(uni, chosenBranch) : [];
        const extraNote = String(rules.extra_concession_text || '').trim();
        const expertPhone = String(rules.expert_phone || '').trim();

        const slabsHtml = rules.enabled && slabs.length > 0
            ? `<div class="space-y-1">
                <span class="text-[10px] font-black uppercase tracking-wider text-purple-900 block">Scholarship Slabs (${escapeHtmlAttr(String(rules.multi_mode || 'best_of').replace('_', ' '))})</span>
                <div class="space-y-1">
                    ${slabs.map(s => {
                        const scopeTag = s.branch && s.branch !== 'ALL' ? `[${escapeHtmlAttr(s.branch)}] ` : '[All Branches] ';
                        const benefit = formatRuleBenefit(s);
                        const rangeText = formatRuleRange(s);
                        return `
                            <div class="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white border border-purple-100 text-[10px]">
                                <span class="font-bold text-slate-800">${scopeTag}${s.note ? `${escapeHtmlAttr(s.note)} • ` : ''}<span class="font-mono text-purple-800">${escapeHtmlAttr(rangeText)}</span></span>
                                <strong class="text-emerald-700 shrink-0">${escapeHtmlAttr(benefit)}</strong>
                            </div>
                        `;
                    }).join('')}
                </div>
               </div>`
            : '';

        const branchBreakdownHtml = branchRules.length > 0
            ? `<div class="space-y-1 pt-1.5 border-t border-purple-200/70">
                <span class="text-[10px] font-black uppercase tracking-wider text-indigo-900 block">
                    Branch-Wise Scholarship Breakdown ${chosenBranch ? `(Highlighting ${escapeHtmlAttr(chosenBranch)})` : ''}
                </span>
                <div class="space-y-1 max-h-32 overflow-y-auto pr-0.5">
                    ${branchRules.map(br => {
                        const isHighlighted = chosenBranch && String(br.branch).toLowerCase() === String(chosenBranch).toLowerCase();
                        return `
                            <div class="flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-[10px] ${isHighlighted ? 'bg-indigo-100/90 border border-indigo-300' : 'bg-white border border-indigo-100'}">
                                <span class="font-bold text-slate-900">${escapeHtmlAttr(br.branch)} <span class="font-mono font-normal text-indigo-800">(${escapeHtmlAttr(formatRuleRange(br))})</span>${br.note ? ` • ${escapeHtmlAttr(br.note)}` : ''}</span>
                                <strong class="text-emerald-700 shrink-0">${escapeHtmlAttr(formatRuleBenefit(br))}</strong>
                            </div>
                        `;
                    }).join('')}
                </div>
               </div>`
            : '';

        const chosenBranchNoticeHtml = chosenBranch && activeBranchRules.length > 0
            ? `<div class="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-950">
                <i class="fa-solid fa-check-circle text-emerald-600 mr-1"></i>
                ${escapeHtmlAttr(chosenBranch)} Scholarship: ${activeBranchRules.map(r => `${escapeHtmlAttr(formatRuleRange(r))} → ${escapeHtmlAttr(formatRuleBenefit(r))}${r.note ? ` (${escapeHtmlAttr(r.note)})` : ''}`).join(' | ')}
               </div>`
            : '';

        const extraFooterHtml = (extraNote || expertPhone)
            ? `<div class="pt-1.5 border-t border-purple-200/70 flex flex-wrap items-center justify-between gap-1 text-[10px] font-bold text-purple-950">
                ${extraNote ? `<span><i class="fa-solid fa-tag text-purple-700 mr-1"></i>${escapeHtmlAttr(extraNote)}</span>` : '<span></span>'}
                ${expertPhone ? `<span class="font-mono text-indigo-800"><i class="fa-solid fa-phone mr-1"></i>${escapeHtmlAttr(expertPhone)}</span>` : ''}
               </div>`
            : '';

        return `
            <div class="mt-3 p-3 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-2">
                ${slabsHtml}
                ${chosenBranchNoticeHtml}
                ${branchBreakdownHtml}
                ${extraFooterHtml}
            </div>
        `;
    }

    function getAllowedCriteriaForUni(uni) {
        const rules = parseScholarshipRules(uni) || {};
        const rawList = Array.isArray(rules.allowed_criteria)
            ? rules.allowed_criteria
            : (Array.isArray(rules.criteria) ? rules.criteria : []);

        const normalized = rawList
            .map(c => String(c || '').trim().toLowerCase())
            .map(c => (c === 'jee' || c === 'jee_mains' ? 'mains' : c))
            .filter(c => ['inter', 'pcm', 'mains', 'eamcet'].includes(c));

        if (normalized.length > 0) {
            return Array.from(new Set(normalized));
        }

        if (rules.single_marks_mode || rules.inter_only || rules.only_inter) {
            return ['inter'];
        }

        if (Array.isArray(rules.slabs) && rules.slabs.length > 0) {
            const slabCriteria = [];
            rules.slabs.forEach(s => {
                const c1 = String(s.criterion || '').trim().toLowerCase();
                if (['inter', 'pcm', 'mains', 'eamcet'].includes(c1)) slabCriteria.push(c1);
                const c2 = String(s.criterion2 || '').trim().toLowerCase();
                if (['inter', 'pcm', 'mains', 'eamcet'].includes(c2)) slabCriteria.push(c2);
            });
            if (slabCriteria.length > 0) {
                return Array.from(new Set(slabCriteria));
            }
        }

        return ['inter', 'pcm', 'mains'];
    }

    function handleGlobalBudgetChange(rawValue) {
        const trimmed = String(rawValue ?? '').trim();
        if (!trimmed) {
            state.budgetPerYear = null;
        } else {
            const parsed = Number(trimmed);
            state.budgetPerYear = Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
        }
        renderUniversities();
    }

    function applyGlobalMarksFilter() {
        renderUniversities();
    }

    function clearGlobalMarksFilter() {
        state.budgetPerYear = null;
        state.lastScholarshipOffer = null;
        state.cardScores = {};
        renderUniversities();
    }

    function handleScholarshipOptionChange() {
        const opt = document.getElementById('sch-option-select')?.value || 'inter';
        const labelEl = document.getElementById('sch-value-label');
        const inputEl = document.getElementById('sch-score-input');
        const meta = SCH_OPTION_LABELS[opt] || SCH_OPTION_LABELS.inter;

        if (labelEl) labelEl.textContent = meta.inputLabel;
        if (inputEl) inputEl.placeholder = meta.placeholder;
    }

    function checkStudentScholarship() {
        renderUniversities();
    }

    function openScholarshipCongratsModal() {
        const offer = state.lastScholarshipOffer;
        const modal = document.getElementById('sch-congrats-modal');
        if (!offer || !modal) return;

        const fourYrTotal = Number(offer.fourYearFee ?? (offer.finalFee * 4));

        document.getElementById('modal-sch-uni-name').textContent = offer.uniName;
        document.getElementById('modal-sch-branch-name').textContent = `${offer.branchName} • ${SCH_OPTION_LABELS[offer.optionKey]?.optionText || 'Marks'}: ${offer.score}`;
        document.getElementById('modal-actual-fee').textContent = `${formatINR(offer.actualFee)}/yr (${formatINR(offer.actualFee * 4)} / 4 Years)`;
        document.getElementById('modal-sch-badge-label').textContent = `You Got Scholarship (${offer.label})`;
        document.getElementById('modal-sch-discount').textContent = `- ${formatINR(offer.discount)}/yr`;
        document.getElementById('modal-final-fee').textContent = `${formatINR(offer.finalFee)}/yr | 4 Years Fee: ${formatINR(fourYrTotal)}`;

        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    function closeScholarshipCongratsModal() {
        const modal = document.getElementById('sch-congrats-modal');
        if (!modal) return;
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    function proceedWithScholarshipApplication() {
        const offer = state.lastScholarshipOffer;
        closeScholarshipCongratsModal();
        openScholarshipModal(offer?.uniName || '', 'Get Direct Admission');
    }

    function formatMarksSummaryText({ inter1st = '', inter2nd = '', interTotal = '', pcm600 = '', jeeMarks = '', eamcetRank = '' }) {
        const parts = [
            inter1st ? `Inter 1st Year: ${inter1st}` : '',
            inter2nd ? `Inter 2nd Year: ${inter2nd}` : '',
            interTotal ? `Total in Intermediate: ${interTotal}` : '',
            pcm600 ? `PCM Marks (600 with practicals): ${pcm600}` : '',
            jeeMarks ? `JEE Marks / Percentile: ${jeeMarks}` : '',
            eamcetRank ? `EAMCET Rank: ${eamcetRank}` : ''
        ].filter(Boolean);
        return parts.length > 0 ? parts.join(' | ') : 'Not Provided';
    }

    async function sendMailNotification({ to, ccAdmin = true, subject, text, eventType = 'student_update', details = {} }) {
        const emailForId = details?.email || to || state.currentStudent?.email || '';
        const gtechId = details?.gtech_id || details?.student_id || getPersistentGtechIdForEmail(emailForId, state.currentStudent?.student_id);

        const payload = {
            action: 'send-notification',
            to: to || ADMIN_EMAIL,
            adminEmail: ccAdmin ? ADMIN_EMAIL : null,
            ccAdmin: Boolean(ccAdmin),
            subject,
            text,
            eventType,
            details: {
                ...details,
                gtech_id: gtechId,
                student_id: gtechId
            },
            timestamp: new Date().toISOString()
        };

        if (MAIL_NOTIFY_URL) {
            try {
                const res = await fetch(MAIL_NOTIFY_URL, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const body = await res.json().catch(() => ({}));
                if (!res.ok || body.ok === false) {
                    console.warn('Mail endpoint warning:', body.message || res.status);
                    return false;
                }
                return true;
            } catch (err) {
                console.warn('Mail notification request warning:', err.message);
                return false;
            }
        }

        return false;
    }

    async function sendStudentUniversitySubmissionEmail({
        studentName,
        gtechId,
        phone,
        email,
        course = '',
        universityOrExam = '',
        requestType = '',
        marksApplied = 'Not Provided'
    }) {
        if (!email) return false;
        const cleanName = studentName || 'Student';
        const cleanId = gtechId || getPersistentGtechIdForEmail(email);
        const cleanTarget = universityOrExam || 'Selected University';

        const studentBody = [
            `Dear ${cleanName},`,
            ``,
            `Your application has been submitted to ${cleanTarget} through Gtech Admissions.`,
            ``,
            `Application Details:`,
            `• Gtech ID: ${cleanId}`,
            `• University / Exam: ${cleanTarget}`,
            `• Course: ${course || 'Not Specified'}`,
            `• Request Type: ${requestType || 'Get Direct Admission'}`,
            `• Phone: ${phone || 'Not Provided'}`,
            `• Marks Applied: ${marksApplied}`,
            ``,
            `Our admissions expert will reach out within 10 minutes to assist you further.`,
            ``,
            `Regards,`,
            `Gtech Admissions`
        ].join('\n');

        return sendMailNotification({
            to: email,
            ccAdmin: false,
            eventType: 'application_submitted_university',
            subject: `Application Submitted to ${cleanTarget} — Gtech Admissions (${cleanId})`,
            text: studentBody,
            details: {
                student_name: cleanName,
                gtech_id: cleanId,
                phone_number: phone || 'Not Provided',
                email,
                course: course || 'Not Specified',
                university_or_exam: cleanTarget,
                request_type: requestType || 'Get Direct Admission',
                marks_applied: marksApplied,
                status: 'Submitted to University'
            }
        });
    }

    async function notifyAdminRegistration({ studentName, gtechId, phone, email, referralCode = '', marksSummary = 'Not Provided' }) {
        const cleanName = studentName || 'Student';
        const cleanId = gtechId || getPersistentGtechIdForEmail(email);
        const cleanPhone = phone || 'Not Provided';
        const cleanMarks = marksSummary || 'Not Provided';

        const adminBody = [
            `A new student has registered on Gtech Admissions.`,
            `Student Name: ${cleanName}`,
            `Gtech ID: ${cleanId}`,
            `Phone Number: ${cleanPhone}`,
            `Marks Applied: ${cleanMarks}`
        ].join('\n');

        return sendMailNotification({
            to: ADMIN_EMAIL,
            ccAdmin: false,
            eventType: 'new_student_registered_admin',
            subject: `New Student Registration • ${cleanName} (${cleanId})`,
            text: adminBody,
            details: {
                student_name: cleanName,
                gtech_id: cleanId,
                phone_number: cleanPhone,
                marks_applied: cleanMarks,
                email: email || 'Not Provided',
                referral_code: referralCode || 'None'
            }
        });
    }

    async function notifyAdminApplicationSubmitted({
        studentName,
        gtechId,
        phone,
        email,
        course = '',
        universityOrExam = '',
        requestType = '',
        marksApplied = 'Not Provided',
        status = 'Pending Callback'
    }) {
        const cleanName = studentName || 'Student';
        const cleanId = gtechId || getPersistentGtechIdForEmail(email);
        const cleanPhone = phone || 'Not Provided';
        const cleanMarks = marksApplied || 'Not Provided';
        const cleanTarget = universityOrExam || 'General Scholarship Pool';

        const adminBody = [
            `Application submitted to ${cleanTarget} on Gtech Admissions.`,
            `Student Name: ${cleanName}`,
            `Gtech ID: ${cleanId}`,
            `Phone Number: ${cleanPhone}`,
            `Marks Applied: ${cleanMarks}`
        ].join('\n');

        return sendMailNotification({
            to: ADMIN_EMAIL,
            ccAdmin: false,
            eventType: 'application_submitted_admin',
            subject: `Application Submitted to ${cleanTarget} • ${cleanName} (${cleanId})`,
            text: adminBody,
            details: {
                student_name: cleanName,
                gtech_id: cleanId,
                phone_number: cleanPhone,
                marks_applied: cleanMarks,
                email: email || 'Not Provided',
                course: course || 'Not Specified',
                university_or_exam: cleanTarget,
                request_type: requestType || 'Get Direct Admission',
                status
            }
        });
    }

    function sanitizeNumericInput(inputEl, maxLength = 15) {
        if (!inputEl) return;
        const cleaned = String(inputEl.value || '').replace(/\D+/g, '').slice(0, maxLength);
        if (inputEl.value !== cleaned) {
            inputEl.value = cleaned;
        }
    }

    function calculateIntermediateTotal() {
        const firstYearRaw = document.getElementById('guide-inter-1st')?.value || '';
        const secondYearRaw = document.getElementById('guide-inter-2nd')?.value || '';
        const totalEl = document.getElementById('guide-inter-total');
        if (!totalEl) return;

        if (!firstYearRaw && !secondYearRaw) {
            totalEl.value = '';
            return;
        }

        const total = Number(firstYearRaw || 0) + Number(secondYearRaw || 0);
        totalEl.value = String(total);
    }

    function getOtpCodeFromBoxes(className) {
        const boxes = Array.from(document.querySelectorAll(`.${className}`));
        return boxes.map(b => String(b.value || '').replace(/\D/g, '')).join('');
    }

    function clearOtpBoxes(className) {
        document.querySelectorAll(`.${className}`).forEach(box => {
            box.value = '';
        });
    }

    function handleOtpBoxInput(box, group, index) {
        const cls = group === 'reg' ? 'reg-otp-box' : 'login-otp-box';
        const cleaned = String(box.value || '').replace(/\D/g, '').slice(0, 1);
        box.value = cleaned;

        const boxes = Array.from(document.querySelectorAll(`.${cls}`));
        if (cleaned && index < boxes.length - 1) {
            boxes[index + 1].focus();
        }
    }

    function handleOtpBoxKeydown(event, group, index) {
        const cls = group === 'reg' ? 'reg-otp-box' : 'login-otp-box';
        const boxes = Array.from(document.querySelectorAll(`.${cls}`));

        if (event.key === 'Backspace' && !boxes[index].value && index > 0) {
            boxes[index - 1].focus();
        } else if (event.key === 'ArrowLeft' && index > 0) {
            boxes[index - 1].focus();
        } else if (event.key === 'ArrowRight' && index < boxes.length - 1) {
            boxes[index + 1].focus();
        }
    }

    function startOtpCountdown(type, seconds = 60) {
        const isReg = type === 'reg';
        const labelEl = document.getElementById(isReg ? 'reg-otp-timer-label' : 'login-otp-timer-label');
        const resendBtn = document.getElementById(isReg ? 'btn-resend-reg-otp' : 'btn-resend-login-otp');

        if (isReg && state.regCooldownTimer) clearInterval(state.regCooldownTimer);
        if (!isReg && state.loginCooldownTimer) clearInterval(state.loginCooldownTimer);

        let remaining = seconds;
        if (resendBtn) resendBtn.disabled = true;
        if (labelEl) labelEl.textContent = `Resend in ${remaining}s`;

        const interval = setInterval(() => {
            remaining -= 1;
            if (remaining > 0) {
                if (labelEl) labelEl.textContent = `Resend in ${remaining}s`;
            } else {
                clearInterval(interval);
                if (labelEl) labelEl.textContent = 'Ready to resend';
                if (resendBtn) resendBtn.disabled = false;
            }
        }, 1000);

        if (isReg) {
            state.regCooldownTimer = interval;
        } else {
            state.loginCooldownTimer = interval;
        }
    }

    async function generateNextGtechId(email = '') {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const idMap = readIdMap();
        if (cleanEmail && idMap[cleanEmail]) {
            return idMap[cleanEmail];
        }

        let maxNumber = 6000;
        try {
            if (_supabase) {
                const { data } = await _supabase
                    .from('student_profiles')
                    .select('id, student_id');

                if (Array.isArray(data)) {
                    data.forEach(row => {
                        [row.student_id, row.id].forEach(val => {
                            const match = String(val || '').toUpperCase().match(/^GTECH(\d+)$/);
                            if (match) {
                                const num = parseInt(match[1], 10);
                                if (!Number.isNaN(num) && num > maxNumber) {
                                    maxNumber = num;
                                }
                            }
                        });
                    });
                }
            }
        } catch (err) {
            console.warn('Sequence check note:', err.message);
        }

        const lastLocal = parseInt(localStorage.getItem('gtech_last_seq_num') || '6000', 10);
        if (!Number.isNaN(lastLocal) && lastLocal > maxNumber) {
            maxNumber = lastLocal;
        }

        const nextNum = maxNumber + 1;
        localStorage.setItem('gtech_last_seq_num', String(nextNum));
        const nextId = `GTECH${nextNum}`;
        if (cleanEmail) {
            idMap[cleanEmail] = nextId;
            writeIdMap(idMap);
        }
        return nextId;
    }

    function detectIncomingReferralLink() {
        const params = new URLSearchParams(window.location.search);
        const refParam = params.get('ref');
        if (refParam) {
            const cleanCode = refParam.trim().toUpperCase();
            state.incomingReferralCode = cleanCode;
            localStorage.setItem('gtech_incoming_ref', cleanCode);
        } else {
            const savedRef = localStorage.getItem('gtech_incoming_ref');
            if (savedRef) state.incomingReferralCode = savedRef;
        }

        if (state.incomingReferralCode) {
            const banner = document.getElementById('referral-applied-banner');
            const bannerCode = document.getElementById('banner-ref-code');
            if (banner && bannerCode) {
                bannerCode.textContent = state.incomingReferralCode;
                banner.classList.remove('hidden');
            }
            const regRefInput = document.getElementById('reg-referral');
            if (regRefInput && !regRefInput.value) {
                regRefInput.value = state.incomingReferralCode;
            }
            const firstRegRefInput = document.getElementById('first-reg-referral');
            if (firstRegRefInput && !firstRegRefInput.value) {
                firstRegRefInput.value = state.incomingReferralCode;
            }
        }
    }

    let toastTimeout;
    function showToast(title, message, type = 'success') {
        const toast = document.getElementById('gtech-toast');
        const icon = document.getElementById('gtech-toast-icon');
        const titleEl = document.getElementById('gtech-toast-title');
        const msgEl = document.getElementById('gtech-toast-msg');

        if (!toast) return;

        titleEl.textContent = title;
        msgEl.textContent = message;

        if (type === 'error') {
            toast.className = 'fixed bottom-4 right-4 left-4 sm:left-auto z-[130] flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white border border-rose-300 text-slate-900 shadow-2xl sm:max-w-sm transition-all duration-300';
            icon.className = 'w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 font-bold text-sm';
            icon.textContent = '!';
        } else {
            toast.className = 'fixed bottom-4 right-4 left-4 sm:left-auto z-[130] flex items-center gap-3 px-4 py-3.5 rounded-2xl bg-white border border-emerald-300 text-slate-900 shadow-2xl sm:max-w-sm transition-all duration-300';
            icon.className = 'w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 font-bold text-sm';
            icon.textContent = '✓';
        }

        toast.classList.remove('hidden');
        clearTimeout(toastTimeout);
        toastTimeout = setTimeout(() => {
            hideToast();
        }, 5500);
    }

    function hideToast() {
        const toast = document.getElementById('gtech-toast');
        if (toast) toast.classList.add('hidden');
    }

    function openEarlyOfferModal(gtechId) {
        const modal = document.getElementById('early-offer-center-modal');
        const idEl = document.getElementById('offer-popup-gtech-id');
        if (!modal) return;
        if (idEl && gtechId) {
            idEl.textContent = gtechId;
        }
        closeAuthModal();
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    function closeEarlyOfferModal() {
        const modal = document.getElementById('early-offer-center-modal');
        if (!modal) return;
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        continueAfterAuth();
    }

    function nextSlide() {
        const carousel = document.getElementById('about-carousel');
        if (!carousel) return;
        const slidesCount = carousel.children.length;
        if (slidesCount <= 1) return;
        state.currentSlide = (state.currentSlide + 1) % slidesCount;
        carousel.style.transform = `translateX(-${state.currentSlide * 100}%)`;
    }

    function prevSlide() {
        const carousel = document.getElementById('about-carousel');
        if (!carousel) return;
        const slidesCount = carousel.children.length;
        if (slidesCount <= 1) return;
        state.currentSlide = (state.currentSlide - 1 + slidesCount) % slidesCount;
        carousel.style.transform = `translateX(-${state.currentSlide * 100}%)`;
    }

    async function loadActiveCarousel() {
        const carousel = document.getElementById('about-carousel');
        if (!carousel) return;

        const defaultSlides = [
            {
                id: 1,
                image_url: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?q=80&w=1600&auto=format&fit=crop',
                title: 'Gtech Carousel Slide 1'
            },
            {
                id: 2,
                image_url: 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?q=80&w=1600&auto=format&fit=crop',
                title: 'Gtech Carousel Slide 2'
            }
        ];

        let data = null;
        let error = null;
        if (_supabase) {
            const res = await _supabase
                .from('carousel_images')
                .select('*')
                .order('id', { ascending: true });
            data = res.data;
            error = res.error;
        }

        const validAdminSlides = (!error && Array.isArray(data))
            ? data
                .filter(row => row.is_active !== false)
                .map(row => ({
                    ...row,
                    resolvedUrl: row.image_url || row.url || row.image || ''
                }))
                .filter(row => row.resolvedUrl)
            : [];

        let slides = validAdminSlides.length > 0
            ? validAdminSlides
            : defaultSlides.map(s => ({ ...s, resolvedUrl: s.image_url }));

        if (slides.length === 1) {
            slides.push({ ...slides[0] });
        }

        state.currentSlide = 0;
        carousel.style.transform = 'translateX(0%)';
        carousel.innerHTML = slides.map(slide => `
            <div class="w-full h-full shrink-0 relative">
                <img src="${escapeHtmlAttr(slide.resolvedUrl)}" class="w-full h-full object-cover object-center" alt="${escapeHtmlAttr(slide.title || 'Gtech Banner')}">
            </div>
        `).join('');
    }

    function isEntranceExamOnlyMode(uni) {
        const mode = String(uni?.admission_type || '').trim().toLowerCase();
        return mode.includes('entrance exam only');
    }

    function getUniversityStates(uni) {
        if (Array.isArray(uni?.states) && uni.states.length > 0) {
            return uni.states.map(s => String(s || '').trim()).filter(Boolean);
        }
        if (typeof uni?.states === 'string' && uni.states.trim()) {
            return uni.states.split(',').map(s => s.trim()).filter(Boolean);
        }
        return uni?.state ? [String(uni.state).trim()] : [];
    }

    function getUniversityCampuses(uni) {
        if (Array.isArray(uni?.campuses) && uni.campuses.length > 0) {
            return uni.campuses.map(c => String(c || '').trim()).filter(Boolean);
        }
        if (typeof uni?.campuses === 'string' && uni.campuses.trim()) {
            return uni.campuses.split(',').map(c => c.trim()).filter(Boolean);
        }
        return [];
    }

    function parseBranchesObject(rawBranches) {
        if (!rawBranches) return {};
        let data = rawBranches;

        if (typeof data === 'string') {
            try {
                data = JSON.parse(data);
            } catch (_) {
                return {};
            }
        }

        if (Array.isArray(data)) {
            const out = {};
            data.forEach(item => {
                if (!item || typeof item !== 'object') return;
                const name = String(item.branch || item.name || item.title || '').trim();
                const fee = Number(item.fee ?? item.tuition_fee ?? item.yearly_fee ?? item.amount ?? 0);
                if (name) out[name] = Number.isFinite(fee) ? fee : 0;
            });
            return out;
        }

        if (data && typeof data === 'object') {
            const out = {};
            Object.entries(data).forEach(([key, val]) => {
                const cleanKey = String(key || '').trim();
                if (!cleanKey) return;
                if (typeof val === 'number' || typeof val === 'string') {
                    const num = Number(String(val).replace(/[^\d.]/g, ''));
                    out[cleanKey] = Number.isFinite(num) ? num : 0;
                } else if (val && typeof val === 'object') {
                    const num = Number(val.fee ?? val.tuition_fee ?? val.yearly_fee ?? val.amount ?? 0);
                    out[cleanKey] = Number.isFinite(num) ? num : 0;
                }
            });
            return out;
        }

        return {};
    }

    function getStartingFeeForUniversity(uni) {
        const branches = parseBranchesObject(uni?.branches);
        const branchFees = Object.values(branches)
            .map(v => Number(v || 0))
            .filter(n => Number.isFinite(n) && n > 0);

        if (branchFees.length > 0) {
            return Math.min(...branchFees);
        }

        const explicitStart = Number(
            uni?.starting_fee ?? uni?.start_fee ?? uni?.min_fee ?? uni?.fee_starting_from ?? 0
        );
        if (Number.isFinite(explicitStart) && explicitStart > 0) {
            return explicitStart;
        }

        return 0;
    }

    function ensureTopUniversitiesContainer() {
        let section = document.getElementById('gtech-top-universities-section');
        if (section) {
            section.classList.remove('hidden');
            const gridEl = document.getElementById('gtech-top-universities-grid');
            if (gridEl) gridEl.classList.remove('hidden');
            return section;
        }

        const aboutSection = document.getElementById('about');
        if (aboutSection) {
            const aboutContainer = aboutSection.querySelector('.max-w-7xl') || aboutSection;
            section = document.createElement('div');
            section.id = 'gtech-top-universities-section';
            section.className = 'relative rounded-3xl p-5 sm:p-8 bg-gradient-to-br from-[#083d77] via-[#0c2d57] to-[#0f5132] text-white shadow-2xl border border-amber-300/40 overflow-hidden mt-2';
            section.innerHTML = `
                <div class="relative z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                    <div class="space-y-1.5">
                        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/40 text-amber-300 text-[10px] sm:text-xs font-black uppercase tracking-widest">
                            <i class="fa-solid fa-crown text-amber-300"></i>
                            <span>Admin Curated • 2026–27 Admissions</span>
                        </div>
                        <h3 class="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
                            <span class="text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-white to-emerald-200">
                                GTECH TOP UNIVERSITIES
                            </span>
                        </h3>
                        <p class="text-xs sm:text-sm text-sky-100/90 font-medium max-w-2xl">
                            Premier universities selected by admin for B.Tech &amp; Medical admissions with merit scholarships and direct admission support.
                        </p>
                    </div>
                    <div class="flex items-center gap-2.5 shrink-0">
                        <span id="top-uni-admin-badge" class="px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-[11px] font-bold text-amber-200">
                            <i class="fa-solid fa-star text-amber-300 mr-1"></i> Featured Picks
                        </span>
                        <a href="#universities" class="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shadow-md transition flex items-center gap-1.5">
                            <span>Explore All</span>
                            <i class="fa-solid fa-arrow-right text-[10px]"></i>
                        </a>
                    </div>
                </div>
                <div id="gtech-top-universities-grid" class="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch"></div>
            `;
            aboutContainer.appendChild(section);
            return section;
        }

        const grid = document.getElementById('universities-grid');
        if (!grid || !grid.parentNode) return null;

        section = document.createElement('section');
        section.id = 'gtech-top-universities-section';
        section.className = 'mb-6 rounded-3xl p-5 bg-gradient-to-br from-[#083d77] via-[#0c2d57] to-[#0f5132] text-white shadow-xl';
        section.innerHTML = `
            <div class="flex items-center justify-between gap-2 mb-4">
                <h2 class="text-lg sm:text-2xl font-black flex items-center gap-2">
                    <i class="fa-solid fa-crown text-amber-300"></i>
                    <span>GTECH TOP UNIVERSITIES</span>
                </h2>
                <span id="top-uni-admin-badge" class="px-3 py-1 rounded-full bg-white/10 text-[11px] font-bold text-amber-200">Featured Picks</span>
            </div>
            <div id="gtech-top-universities-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch"></div>
        `;

        grid.parentNode.insertBefore(section, grid);
        return section;
    }

    function readAdminTopUniversitiesLocal() {
        try {
            const raw = localStorage.getItem(TOP_UNIVERSITIES_ADMIN_KEY);
            if (raw === null) return null;
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return null;
        }
    }

    function dedupeTopUniversityItems(items) {
        const seen = new Set();
        const result = [];

        (Array.isArray(items) ? items : []).forEach(item => {
            if (!item || typeof item !== 'object') return;
            const idKey = String(item.university_id ?? item.id ?? '').trim().toLowerCase();
            const nameKey = String(item.name ?? item.university_name ?? '').trim().toLowerCase();

            const matchedFull = state.universities.find(u => {
                const uId = String(u?.id ?? '').trim().toLowerCase();
                const uName = String(u?.name ?? '').trim().toLowerCase();
                return (idKey && uId === idKey) || (nameKey && uName === nameKey);
            });

            const canonicalId = String(matchedFull?.id ?? item.university_id ?? item.id ?? '').trim().toLowerCase();
            const canonicalName = String(matchedFull?.name ?? item.name ?? item.university_name ?? '').trim().toLowerCase();

            const compositeKey = `${canonicalId}::${canonicalName}`;
            if ((canonicalId && seen.has(`id:${canonicalId}`)) || (canonicalName && seen.has(`name:${canonicalName}`)) || seen.has(compositeKey)) {
                return;
            }

            if (canonicalId) seen.add(`id:${canonicalId}`);
            if (canonicalName) seen.add(`name:${canonicalName}`);
            seen.add(compositeKey);

            result.push(item);
        });

        return result;
    }

    function setTopUniversitiesByAdmin(list) {
        const clean = dedupeTopUniversityItems(Array.isArray(list) ? list.filter(Boolean) : []);
        try {
            localStorage.setItem(TOP_UNIVERSITIES_ADMIN_KEY, JSON.stringify(clean));
        } catch (_) {}
        state.topUniversities = clean.slice(0, 8);
        renderTopUniversitiesSection();
    }

    async function fetchTopUniversitiesFromSupabase() {
        let ads = [];
        let hasExplicitAdminSelection = false;

        try {
            if (_supabase) {
                const { data: dedicatedRows, error } = await _supabase
                    .from('top_universities')
                    .select('*')
                    .order('ad_order', { ascending: true });

                if (!error && Array.isArray(dedicatedRows)) {
                    const activeDedicated = dedicatedRows.filter(r => r && r.is_active !== false);
                    if (activeDedicated.length > 0) {
                        ads = activeDedicated;
                        hasExplicitAdminSelection = true;
                    }
                }
            }
        } catch (_) {}

        if (!hasExplicitAdminSelection && Array.isArray(state.universities) && state.universities.length > 0) {
            const flagged = state.universities
                .filter(u =>
                    u.is_top_university === true ||
                    u.is_top_ad === true ||
                    u.top_university === true ||
                    Number(u.top_ad_order || u.top_rank || 0) > 0
                )
                .sort((a, b) => Number(a.top_ad_order || a.top_rank || 99) - Number(b.top_ad_order || b.top_rank || 99));

            if (flagged.length > 0) {
                ads = flagged;
                hasExplicitAdminSelection = true;
            }
        }

        if (!hasExplicitAdminSelection) {
            const localAdmin = readAdminTopUniversitiesLocal();
            if (localAdmin !== null) {
                ads = localAdmin.filter(r => r && r.is_active !== false);
                hasExplicitAdminSelection = true;
            }
        }

        if (!hasExplicitAdminSelection && Array.isArray(state.universities) && state.universities.length > 0) {
            ads = state.universities.filter(u => !isEntranceExamOnlyMode(u)).slice(0, 4);
        }

        ads.sort((a, b) => Number(a?.ad_order ?? a?.top_ad_order ?? a?.top_rank ?? 999) - Number(b?.ad_order ?? b?.top_ad_order ?? b?.top_rank ?? 999));
        state.topUniversities = dedupeTopUniversityItems(ads).slice(0, 8);
        renderTopUniversitiesSection();
    }

    function jumpToUniversityCard(uniName, uniId = '') {
        const cleanName = String(uniName || '').trim().toLowerCase();
        const cleanId = String(uniId || '').trim().toLowerCase();

        const matched = state.universities.find(u => {
            const idMatch = cleanId && String(u.id || '').trim().toLowerCase() === cleanId;
            const nameMatch = cleanName && String(u.name || '').trim().toLowerCase() === cleanName;
            return idMatch || nameMatch;
        });

        if (matched) {
            const isExam = isEntranceExamOnlyMode(matched);
            if (isExam && state.stateFilter !== 'Entrance Exams') {
                setStateFilter('Entrance Exams');
            } else if (!isExam && state.stateFilter === 'Entrance Exams') {
                setStateFilter('ALL');
            } else if (!matchesStateFilter(matched, state.stateFilter)) {
                setStateFilter('ALL');
            }
        }

        const cards = Array.from(document.querySelectorAll('#universities-grid > [data-uni-name]'));
        const targetCard = cards.find(el => {
            const elName = String(el.getAttribute('data-uni-name') || '').trim().toLowerCase();
            const elId = String(el.getAttribute('data-uni-id') || '').trim().toLowerCase();
            return (cleanId && elId === cleanId) || (cleanName && elName === cleanName);
        });

        if (targetCard) {
            targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            targetCard.classList.add('ring-2', 'ring-sky-500');
            setTimeout(() => {
                targetCard.classList.remove('ring-2', 'ring-sky-500');
            }, 1800);
        } else {
            document.getElementById('universities')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    function renderTopUniversitiesSection() {
        ensureTopUniversitiesContainer();
        const topGrid = document.getElementById('gtech-top-universities-grid');
        const badgeEl = document.getElementById('top-uni-admin-badge');
        if (!topGrid) return;

        const topItems = dedupeTopUniversityItems(state.topUniversities || []).slice(0, 8);
        if (badgeEl) {
            badgeEl.innerHTML = `<i class="fa-solid fa-star text-amber-300 mr-1"></i> ${topItems.length} Top Pick${topItems.length === 1 ? '' : 's'}`;
        }

        if (topItems.length === 0) {
            topGrid.innerHTML = `
                <div class="col-span-full rounded-2xl bg-white/10 border border-white/20 p-5 text-center text-xs text-sky-100">
                    Top Universities will display here once selected by Admin.
                </div>
            `;
            return;
        }

        topGrid.innerHTML = topItems.map((item, idx) => {
            const linkedId = String(item.university_id || item.id || '').trim();
            const rawItemName = String(item.name || item.university_name || '').trim();

            const matchedFull = state.universities.find(u =>
                (linkedId && String(u.id).trim() === linkedId) ||
                (rawItemName && String(u.name || '').trim().toLowerCase() === rawItemName.toLowerCase())
            ) || null;

            const name = String(matchedFull?.name || rawItemName || 'University').trim();
            const effectiveUni = matchedFull || item;
            const isExamOnly = isEntranceExamOnlyMode(effectiveUni);
            const startingFee = getStartingFeeForUniversity(effectiveUni);
            const feeDisplay = startingFee > 0
                ? `${formatINR(startingFee)}/yr`
                : (isExamOnly ? 'Via Entrance Exam' : 'Contact for Fee');

            const statesDisplay = getUniversityStates(effectiveUni).join(' • ') || effectiveUni.location || 'India';
            const badgeLabel = String(item.top_badge || item.badge || (matchedFull?.nirf ? `NIRF #${matchedFull.nirf}` : `Top #${idx + 1}`)).trim();
            const imgUrl = matchedFull?.image || item.image || item.image_url || 'https://images.unsplash.com/photo-1562774053-701939374585?q=80&w=1200&auto=format&fit=crop';

            const safeName = escapeJsSingleQuote(name);
            const safeId = escapeJsSingleQuote(matchedFull?.id ?? linkedId);
            const applyMode = isExamOnly ? 'Apply Entrance Exam' : 'Get Direct Admission';
            const safeApplyMode = escapeJsSingleQuote(applyMode);

            return `
                <div onclick="jumpToUniversityCard('${safeName}', '${safeId}')" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();jumpToUniversityCard('${safeName}','${safeId}');}" class="group h-full bg-white text-slate-900 rounded-2xl border border-amber-200/80 overflow-hidden shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition duration-200 cursor-pointer flex flex-col justify-between">
                    <div>
                        <div class="relative h-36 w-full overflow-hidden bg-sky-50">
                            <img src="${escapeHtmlAttr(imgUrl)}" alt="${escapeHtmlAttr(name)}" class="w-full h-full object-cover object-center group-hover:scale-105 transition duration-300">
                            <span class="absolute top-2 left-2 px-2 py-0.5 rounded-lg text-[10px] font-bold bg-white/95 text-sky-900 border border-sky-100">${escapeHtmlAttr(statesDisplay)}</span>
                            <span class="absolute top-2 right-2 px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-400 text-slate-950 shadow-xs">
                                <i class="fa-solid fa-crown mr-0.5"></i>${escapeHtmlAttr(badgeLabel)}
                            </span>
                        </div>
                        <div class="p-3.5">
                            <h3 class="font-black text-sm text-slate-900 line-clamp-1 group-hover:text-sky-700 transition">${escapeHtmlAttr(name)}</h3>
                        </div>
                    </div>
                    <div class="px-3.5 pb-3.5 pt-2 border-t border-sky-100 space-y-2.5">
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-[11px] font-semibold text-slate-500">Fee starting from</span>
                            <strong class="text-xs font-black text-emerald-700 text-right">${escapeHtmlAttr(feeDisplay)}</strong>
                        </div>
                        <button type="button" onclick="event.stopPropagation(); openScholarshipModal('${safeName}', '${safeApplyMode}');" class="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-[#083d77] via-[#0d6efd] to-[#16a34a] hover:opacity-95 text-white font-black text-[11px] flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer">
                            <i class="fa-solid fa-graduation-cap"></i>
                            <span>Apply Now</span>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    function matchesStateFilter(uni, selectedFilter) {
        const mode = String(uni?.admission_type || 'Direct Admission Only');
        const states = getUniversityStates(uni).map(s => s.toLowerCase());

        if (!selectedFilter || selectedFilter === 'ALL') return true;
        if (selectedFilter === 'Entrance Exams') {
            return mode.toLowerCase().includes('entrance exam') || states.includes('entrance exams');
        }

        const target = String(selectedFilter).toLowerCase();

        if (states.includes(target)) return true;
        if (target.includes('chennai') || target.includes('tamil nadu')) {
            return states.some(s => s.includes('chennai') || s.includes('tamil nadu'));
        }
        if (target.includes('karnataka') || target.includes('bangalore')) {
            return states.some(s => s.includes('karnataka') || s.includes('bangalore'));
        }
        if (target === 'uttar pradesh' || target === 'up') {
            return states.some(s => s === 'up' || s.includes('uttar pradesh'));
        }
        if (target === 'madhya pradesh' || target === 'mp') {
            return states.some(s => s === 'mp' || s.includes('madhya pradesh'));
        }
        return false;
    }

    function matchesBudgetFilter(uni, fallbackIdx = 0) {
        const maxBudget = state.budgetPerYear;
        if (maxBudget === null || maxBudget === undefined || !Number.isFinite(Number(maxBudget)) || Number(maxBudget) <= 0) {
            return true;
        }
        if (isEntranceExamOnlyMode(uni)) {
            return state.stateFilter === 'Entrance Exams';
        }
        const effectiveFee = getEffectiveYearlyFeeForSort(uni, fallbackIdx);
        if (!Number.isFinite(effectiveFee) || effectiveFee === Number.POSITIVE_INFINITY) {
            return false;
        }
        return effectiveFee <= Number(maxBudget);
    }

    function populateCampusSelectForUniversity(uniName) {
        const wrap = document.getElementById('guide-campus-wrap');
        const select = document.getElementById('guide-campus');
        if (!wrap || !select) return;

        const cleanName = String(uniName || '').trim().toLowerCase();
        const matchedUni = state.universities.find(u => String(u.name || '').trim().toLowerCase() === cleanName);
        const campuses = matchedUni ? getUniversityCampuses(matchedUni) : [];

        if (campuses.length > 0) {
            select.innerHTML = campuses
                .map(c => `<option value="${escapeHtmlAttr(c)}">${escapeHtmlAttr(c)}</option>`)
                .join('');
            wrap.classList.remove('hidden');
        } else {
            select.innerHTML = '';
            wrap.classList.add('hidden');
        }
    }

    function evaluateUniversityScholarship(uni, studentScores = {}) {
        if (!hasAdminScholarshipSlabs(uni)) {
            const baseTuition = Number(studentScores.selectedFee || 0);
            return {
                matchedSlabs: [],
                discountAmount: 0,
                netTuition: baseTuition,
                fourYearTuition: baseTuition * 4,
                breakdownText: '',
                extraConcessionText: '',
                expertPhone: ''
            };
        }

        const rules = parseScholarshipRules(uni) || {};
        const baseTuition = Number(studentScores.selectedFee || 0);
        const allowedCriteria = getAllowedCriteriaForUni(uni);
        const chosenBranch = String(studentScores.branch || '').trim().toLowerCase();

        const filteredScores = {
            inter: allowedCriteria.includes('inter') ? studentScores.inter : '',
            pcm: allowedCriteria.includes('pcm') ? studentScores.pcm : '',
            mains: allowedCriteria.includes('mains') ? studentScores.mains : '',
            eamcet: allowedCriteria.includes('eamcet') ? studentScores.eamcet : ''
        };

        const candidateRules = [];
        if (rules.enabled && Array.isArray(rules.slabs)) {
            rules.slabs.forEach(slab => {
                const slabBranch = String(slab.branch || 'ALL').trim().toLowerCase();
                if (slabBranch && slabBranch !== 'all' && chosenBranch && slabBranch !== chosenBranch) {
                    return;
                }
                candidateRules.push(slab);
            });
        }

        const branchRules = getBranchRulesListForUni(uni, studentScores.branch || '');
        branchRules.forEach(br => candidateRules.push(br));

        if (candidateRules.length === 0) {
            return {
                matchedSlabs: [],
                discountAmount: 0,
                netTuition: baseTuition,
                fourYearTuition: baseTuition * 4,
                breakdownText: '',
                extraConcessionText: String(rules.extra_concession_text || '').trim(),
                expertPhone: String(rules.expert_phone || '').trim()
            };
        }

        const mode = rules.multi_mode || 'best_of';
        const matched = [];

        candidateRules.forEach(slab => {
            const c1 = String(slab.criterion || '').toLowerCase();
            if (!allowedCriteria.includes(c1)) return;

            const s1 = Number(filteredScores[c1]);
            if (!Number.isFinite(s1) || s1 <= 0) return;

            const min1 = Number(slab.min ?? 0);
            const max1 = Number(slab.max ?? 100);
            if (s1 < min1 || s1 > max1) return;

            if (slab.criterion2) {
                const c2 = String(slab.criterion2 || '').toLowerCase();
                if (!allowedCriteria.includes(c2)) return;
                const s2 = Number(filteredScores[c2]);
                if (!Number.isFinite(s2) || s2 <= 0) return;
                const min2 = Number(slab.min2 ?? 0);
                const max2 = Number(slab.max2 ?? 100);
                if (s2 < min2 || s2 > max2) return;
            }

            const rawVal = Number(slab.value || 0);
            const amount = slab.type === 'flat'
                ? rawVal
                : Math.round((baseTuition * rawVal) / 100);

            matched.push({ slab, amount });
        });

        if (matched.length === 0) {
            return {
                matchedSlabs: [],
                discountAmount: 0,
                netTuition: baseTuition,
                fourYearTuition: baseTuition * 4,
                breakdownText: '',
                extraConcessionText: String(rules.extra_concession_text || '').trim(),
                expertPhone: String(rules.expert_phone || '').trim()
            };
        }

        if (mode === 'stackable') {
            const bestByCriterion = {};
            matched.forEach(item => {
                const key = item.slab.criterion;
                if (!bestByCriterion[key] || item.amount > bestByCriterion[key].amount) {
                    bestByCriterion[key] = item;
                }
            });
            const winners = Object.values(bestByCriterion);
            const total = Math.min(baseTuition > 0 ? baseTuition : Infinity, winners.reduce((sum, w) => sum + w.amount, 0));
            const net = Math.max(0, baseTuition - total);
            const labels = winners.map(w => {
                const bTag = w.slab.branch && w.slab.branch !== 'ALL' ? `${w.slab.branch} ` : '';
                return `${bTag}${String(w.slab.criterion).toUpperCase()} (${w.slab.type === 'flat' ? formatINR(w.slab.value) : w.slab.value + '%'})`;
            });
            return {
                matchedSlabs: winners.map(w => w.slab),
                discountAmount: total,
                netTuition: net,
                fourYearTuition: net * 4,
                breakdownText: `Combined Merit + Entrance: ${labels.join(' + ')}`,
                extraConcessionText: String(rules.extra_concession_text || '').trim(),
                expertPhone: String(rules.expert_phone || '').trim()
            };
        }

        matched.sort((a, b) => b.amount - a.amount);
        const top = matched[0];
        const cappedDiscount = baseTuition > 0 ? Math.min(baseTuition, top.amount) : top.amount;
        const net = Math.max(0, baseTuition - cappedDiscount);
        const branchPrefix = top.slab.branch && top.slab.branch !== 'ALL' ? `${top.slab.branch} • ` : '';
        const label = top.slab.criterion2
            ? `${branchPrefix}${String(top.slab.criterion).toUpperCase()} + ${String(top.slab.criterion2).toUpperCase()} Qualified`
            : `${branchPrefix}${String(top.slab.criterion).toUpperCase()} Merit Slab`;

        return {
            matchedSlabs: [top.slab],
            discountAmount: cappedDiscount,
            netTuition: net,
            fourYearTuition: net * 4,
            breakdownText: label,
            extraConcessionText: String(rules.extra_concession_text || '').trim(),
            expertPhone: String(rules.expert_phone || '').trim()
        };
    }

    function getApplicationFeeForSort(uni) {
        const fee = Number(uni?.application_fee);
        return Number.isFinite(fee) && fee >= 0 ? fee : Number.POSITIVE_INFINITY;
    }

    function getEffectiveYearlyFeeForSort(uni, fallbackIdx = 0) {
        if (isEntranceExamOnlyMode(uni)) {
            return getApplicationFeeForSort(uni);
        }

        const branches = parseBranchesObject(uni.branches);
        const fees = Object.values(branches).map(v => Number(v || 0)).filter(n => n > 0);
        if (fees.length === 0) return Number.POSITIVE_INFINITY;

        const uniKey = getUniKey(uni, fallbackIdx);
        const scoreState = getCardScoreState(uniKey, branches);
        const chosenBranchFee = Number(branches[scoreState.branch] ?? 0);
        const activeBaseFee = chosenBranchFee > 0 ? chosenBranchFee : Math.min(...fees);

        const hasAnyScore = Boolean(
            scoreState.inter || scoreState.pcm || scoreState.mains || scoreState.eamcet
        );

        if (hasAnyScore && hasAdminScholarshipSlabs(uni)) {
            const evalRes = evaluateUniversityScholarship(uni, {
                branch: scoreState.branch,
                selectedFee: activeBaseFee,
                inter: scoreState.inter,
                pcm: scoreState.pcm,
                mains: scoreState.mains,
                eamcet: scoreState.eamcet
            });
            if (evalRes.discountAmount > 0) {
                return evalRes.netTuition;
            }
        }

        return activeBaseFee;
    }

    function getCardScoreState(uniKey, branchesObj = {}) {
        if (!state.cardScores[uniKey]) {
            const firstBranch = Object.keys(branchesObj)[0] || '';
            state.cardScores[uniKey] = {
                branch: firstBranch,
                inter: '',
                pcm: '',
                mains: '',
                eamcet: ''
            };
        } else if ((!state.cardScores[uniKey].branch || !(state.cardScores[uniKey].branch in branchesObj)) && Object.keys(branchesObj).length > 0) {
            state.cardScores[uniKey].branch = Object.keys(branchesObj)[0];
        }
        return state.cardScores[uniKey];
    }

    function updateCardScoreAndRefresh(uniKey, field, rawValue) {
        const current = state.cardScores[uniKey] || {};
        current[field] = rawValue;
        state.cardScores[uniKey] = current;
        if (field === 'branch') {
            renderUniversities();
            return;
        }
        refreshSingleUniversityCalcUI(uniKey);
    }

    function refreshSingleUniversityCalcUI(uniKey) {
        const uni = state.universities.find((u, idx) => getUniKey(u, idx) === uniKey);
        const calcBox = document.getElementById(`uni-calc-box-${CSS.escape(uniKey)}`);
        if (!uni || !calcBox) return;

        const branchesObj = parseBranchesObject(uni.branches);
        const scoreState = getCardScoreState(uniKey, branchesObj);
        const selectedFee = Number(branchesObj[scoreState.branch] ?? Object.values(branchesObj)[0] ?? 0);

        const evalRes = evaluateUniversityScholarship(uni, {
            branch: scoreState.branch,
            selectedFee,
            inter: scoreState.inter,
            pcm: scoreState.pcm,
            mains: scoreState.mains,
            eamcet: scoreState.eamcet
        });

        const allowedCriteria = getAllowedCriteriaForUni(uni);
        const hasAnyScore = allowedCriteria.some(c => Boolean(scoreState[c]));

        const previewPrompt = allowedCriteria.length === 1 && allowedCriteria[0] === 'inter'
            ? 'Enter Inter % to preview'
            : 'Enter marks/JEE to preview';

        if (!hasAnyScore && evalRes.discountAmount === 0) {
            calcBox.innerHTML = `
                <div class="flex flex-wrap items-center justify-between gap-1 text-[11px] text-indigo-900">
                    <span>Chosen Branch (${escapeHtmlAttr(scoreState.branch || 'Selected')}): <strong>${formatINR(selectedFee)}/yr</strong> • 4 Years Fee: <strong>${formatINR(selectedFee * 4)}</strong></span>
                    <span class="font-bold text-indigo-700">${previewPrompt}</span>
                </div>
                ${evalRes.extraConcessionText ? `<p class="text-[10px] text-emerald-800 font-bold mt-1">Extra Concession Note: ${escapeHtmlAttr(evalRes.extraConcessionText)}</p>` : ''}
            `;
            return;
        }

        calcBox.innerHTML = `
            <div class="space-y-1 text-[11px]">
                <div class="flex items-center justify-between">
                    <span class="text-slate-600 font-semibold">Chosen Branch (${escapeHtmlAttr(scoreState.branch || 'Selected')}):</span>
                    <span class="font-bold text-slate-900">${formatINR(selectedFee)}/yr (${formatINR(selectedFee * 4)} / 4 Years)</span>
                </div>
                <div class="flex items-center justify-between">
                    <span class="text-emerald-800 font-bold">You Got Scholarship (${escapeHtmlAttr(evalRes.breakdownText || 'Merit Slab')}):</span>
                    <span class="font-black text-emerald-700">-${formatINR(evalRes.discountAmount)}/yr</span>
                </div>
                <div class="flex items-center justify-between pt-1 border-t border-indigo-200/80 text-xs">
                    <span class="font-black text-indigo-950">Tuition Per Year / 4 Years Fee:</span>
                    <span class="font-black text-indigo-700">${formatINR(evalRes.netTuition)}/yr • ${formatINR(evalRes.fourYearTuition)}</span>
                </div>
                ${evalRes.extraConcessionText ? `<p class="text-[10px] text-emerald-900 font-bold bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 mt-1"><i class="fa-solid fa-tag mr-1"></i>${escapeHtmlAttr(evalRes.extraConcessionText)}</p>` : ''}
            </div>
        `;
    }

    async function fetchUniversitiesFromSupabase() {
        if (!_supabase) {
            await fetchTopUniversitiesFromSupabase();
            return;
        }
        const { data, error } = await _supabase.from('universities').select('*');
        if (error) {
            console.error('Error fetching universities:', error.message);
            await fetchTopUniversitiesFromSupabase();
            return;
        }
        if (Array.isArray(data) && data.length > 0) {
            state.universities = data;
            renderUniversities();
        }
        await fetchTopUniversitiesFromSupabase();
    }

    async function fetchInquiriesFromSupabase() {
        if (!_supabase) return;
        const { data, error } = await _supabase.from('inquiries').select('*').order('created_at', { ascending: false });
        if (!error) state.inquiries = data || [];
    }

    function setStateFilter(stateName) {
        reorderFilterButtonsEntranceFirst();
        state.stateFilter = stateName;
        document.querySelectorAll('.state-btn').forEach(btn => {
            if (btn.getAttribute('data-state') === stateName) {
                btn.className = 'state-btn px-3.5 py-2 rounded-xl text-xs font-bold bg-sky-600 text-white shadow-sm transition whitespace-nowrap shrink-0';
            } else if (btn.getAttribute('data-state') === 'Entrance Exams') {
                btn.className = 'state-btn px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-indigo-200 text-indigo-800 hover:bg-indigo-50 transition whitespace-nowrap shrink-0';
            } else {
                btn.className = 'state-btn px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 hover:bg-sky-50 transition whitespace-nowrap shrink-0';
            }
        });

        const apBar = document.getElementById('ap-quota-filter-bar');
        if (apBar) {
            apBar.classList.toggle('hidden', stateName !== 'Andhra Pradesh');
        }

        renderUniversities();
    }

    function renderUniversities() {
        ensureFilterBarVisible();
        reorderFilterButtonsEntranceFirst();
        ensureTopUniversitiesContainer();

        const grid = document.getElementById('universities-grid');
        const searchInput = document.getElementById('uni-search');
        const query = (searchInput ? searchInput.value : '').toLowerCase().trim();

        if (!Array.isArray(state.universities) || state.universities.length === 0) {
            return;
        }

        const filteredWithMeta = state.universities
            .map((uni, idx) => ({ uni, idx }))
            .filter(({ uni, idx }) => {
                if (state.stateFilter === 'ALL' && isEntranceExamOnlyMode(uni)) {
                    return false;
                }
                const matchesState = matchesStateFilter(uni, state.stateFilter);
                const matchesBudget = matchesBudgetFilter(uni, idx);
                const statesText = getUniversityStates(uni).join(' ').toLowerCase();
                const campusesText = getUniversityCampuses(uni).join(' ').toLowerCase();
                const entranceExamText = String(uni.entrance_exam_name || '').toLowerCase();
                const branchesObj = parseBranchesObject(uni.branches);
                const branchesText = Object.keys(branchesObj).join(' ').toLowerCase();

                const matchesQuery =
                    !query ||
                    String(uni.name || '').toLowerCase().includes(query) ||
                    (uni.location && uni.location.toLowerCase().includes(query)) ||
                    (uni.address && uni.address.toLowerCase().includes(query)) ||
                    statesText.includes(query) ||
                    campusesText.includes(query) ||
                    entranceExamText.includes(query) ||
                    branchesText.includes(query);
                return matchesState && matchesBudget && matchesQuery;
            })
            .sort((a, b) => {
                const isExamA = isEntranceExamOnlyMode(a.uni);
                const isExamB = isEntranceExamOnlyMode(b.uni);

                if (state.stateFilter === 'Entrance Exams') {
                    const appFeeA = getApplicationFeeForSort(a.uni);
                    const appFeeB = getApplicationFeeForSort(b.uni);
                    if (appFeeA !== appFeeB) return appFeeA - appFeeB;
                    return String(a.uni.name || '').localeCompare(String(b.uni.name || ''));
                }

                if (state.stateFilter === 'ALL' && isExamA !== isExamB) {
                    return isExamA ? 1 : -1;
                }

                if (isExamA && isExamB) {
                    const appFeeA = getApplicationFeeForSort(a.uni);
                    const appFeeB = getApplicationFeeForSort(b.uni);
                    if (appFeeA !== appFeeB) return appFeeA - appFeeB;
                    return String(a.uni.name || '').localeCompare(String(b.uni.name || ''));
                }

                const feeA = getEffectiveYearlyFeeForSort(a.uni, a.idx);
                const feeB = getEffectiveYearlyFeeForSort(b.uni, b.idx);
                if (feeA !== feeB) return feeA - feeB;
                return String(a.uni.name || '').localeCompare(String(b.uni.name || ''));
            });

        if (!grid) return;

        if (filteredWithMeta.length === 0) {
            grid.innerHTML = `
                <div class="col-span-full py-12 text-center bg-white rounded-2xl border border-sky-100">
                    <p class="text-slate-600 font-semibold text-xs">No universities match your filter or budget range.</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = filteredWithMeta.map(({ uni, idx }) => {
            const uniKey = getUniKey(uni, idx);
            const statesList = getUniversityStates(uni);
            const statesDisplay = statesList.join(' • ') || uni.state || 'India';
            const campusesList = getUniversityCampuses(uni);
            const isAP = statesList.some(s => s.toLowerCase() === 'andhra pradesh');
            const mode = String(uni.admission_type || 'Direct Admission Only');
            const isExamOnly = isEntranceExamOnlyMode(uni);
            const isEntranceAndDirect = mode === 'Entrance Exam & Direct Admission';

            const safeUniName = escapeJsSingleQuote(uni.name || '');
            const safeUniKey = escapeJsSingleQuote(uniKey);
            const dataUniName = escapeHtmlAttr(uni.name || '');
            const dataUniId = escapeHtmlAttr(uni.id ?? '');

            const campusPills = campusesList.length > 0
                ? `<div class="mt-2.5 flex flex-wrap gap-1.5">
                    ${campusesList.map(c => `<span class="px-2.5 py-0.5 rounded-lg text-[10px] font-bold bg-sky-50 text-sky-900 border border-sky-200"><i class="fa-solid fa-location-dot text-sky-600 mr-1"></i>${escapeHtmlAttr(c)}</span>`).join('')}
                   </div>`
                : '';

            if (isExamOnly) {
                return `
                    <div data-uni-name="${dataUniName}" data-uni-id="${dataUniId}" class="bg-white rounded-3xl border border-indigo-200 overflow-hidden shadow-sm hover:shadow-lg hover:border-indigo-300 transition duration-300 flex flex-col justify-between">
                        <div>
                            <div class="relative aspect-[16/9] w-full overflow-hidden bg-indigo-50">
                                <img src="${escapeHtmlAttr(uni.image)}" alt="${dataUniName}" class="w-full h-full object-cover object-center">
                                <div class="absolute inset-0 bg-gradient-to-t from-slate-900/55 via-transparent to-transparent"></div>
                                <span class="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-xl text-[10px] font-bold bg-white/95 text-indigo-800 border border-indigo-100 shadow-xs">${escapeHtmlAttr(statesDisplay)}</span>
                                <div class="absolute top-2.5 right-2.5 flex flex-wrap justify-end gap-1">
                                    ${uni.nirf ? `<span class="text-[10px] font-mono font-bold text-slate-900 bg-white/95 px-2 py-0.5 rounded-lg border border-slate-200">NIRF #${escapeHtmlAttr(uni.nirf)}</span>` : ''}
                                    <span class="text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg bg-indigo-600 text-white">Entrance Exam Only</span>
                                </div>
                            </div>

                            <div class="p-4 sm:p-5">
                                <h3 class="font-black text-base text-slate-900 leading-snug">${escapeHtmlAttr(uni.name)}</h3>
                                <p class="text-xs text-slate-600 mt-1 flex items-start gap-1.5">
                                    <i class="fa-solid fa-location-dot text-indigo-600 mt-0.5 shrink-0"></i>
                                    <span>${escapeHtmlAttr(uni.address || '')}</span>
                                </p>
                                ${campusPills}

                                <div class="mt-3 p-3.5 rounded-2xl bg-indigo-50/80 border border-indigo-200 space-y-1.5 text-xs">
                                    <div class="flex items-center justify-between gap-2">
                                        <span class="font-black uppercase tracking-wider text-indigo-900 text-[11px]">
                                            <i class="fa-solid fa-file-pen mr-1"></i> Entrance Exam Admission
                                        </span>
                                        <span class="px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-extrabold">Exam Only</span>
                                    </div>
                                    ${uni.entrance_exam_name ? `<p class="text-indigo-950 font-bold">Entrance Exam: <span class="font-mono">${escapeHtmlAttr(uni.entrance_exam_name)}</span></p>` : ''}
                                    <p class="text-slate-600 text-[11px]">We assist with entrance exam applications only—not direct admissions.</p>
                                </div>

                                <div class="mt-3 p-2.5 rounded-xl bg-sky-50/70 border border-sky-100 text-xs">
                                    <span class="text-[10px] text-sky-800 block font-semibold">Application Fee</span>
                                    <strong class="text-sky-900 text-xs">₹${Number(uni.application_fee || 0).toLocaleString('en-IN')}</strong>
                                </div>
                            </div>
                        </div>

                        <div class="p-4 sm:p-5 pt-0">
                            <button type="button" onclick="openScholarshipModal('${safeUniName}', 'Apply Entrance Exam')" class="w-full py-3 px-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer">
                                <i class="fa-solid fa-file-pen"></i> Apply Now
                            </button>
                        </div>
                    </div>
                `;
            }

            const eamcetAvailable = isAP && String(uni.eamcet_seats || 'not_available').toLowerCase() === 'available';
            const mgmtAvailable = !isAP || String(uni.management_seats || 'available').toLowerCase() === 'available';

            const branches = parseBranchesObject(uni.branches);
            const branchEntries = Object.entries(branches);
            const scoreState = getCardScoreState(uniKey, branches);

            const branchRows = branchEntries.length > 0
                ? branchEntries.map(([branch, fee]) => {
                    const yrFee = Number(fee || 0);
                    const isChosen = scoreState.branch === branch;
                    return `
                        <div class="flex justify-between items-center py-1 border-b border-sky-100 text-[11px] gap-2 ${isChosen ? 'bg-indigo-50/80 px-1.5 rounded-lg' : ''}">
                            <span class="text-slate-700 font-bold">${escapeHtmlAttr(branch)} ${isChosen ? '<span class="text-[9px] font-black text-indigo-700">(Chosen)</span>' : ''}</span>
                            <span class="text-emerald-700 font-extrabold text-right">${formatINR(yrFee)}/yr <span class="text-[10px] text-slate-500 font-semibold">(${formatINR(yrFee * 4)} / 4 Years)</span></span>
                        </div>
                    `;
                }).join('')
                : `<p class="text-[11px] text-slate-500">Branch fee details will be shared during counselling/application.</p>`;

            const hasSlabs = hasAdminScholarshipSlabs(uni);
            const rules = hasSlabs ? parseScholarshipRules(uni) : null;
            const allowedCriteria = getAllowedCriteriaForUni(uni);
            const isInterOnlyCard = allowedCriteria.length === 1 && allowedCriteria[0] === 'inter';

            const selectedFee = Number(branches[scoreState.branch] ?? Object.values(branches)[0] ?? 0);
            const initialEval = evaluateUniversityScholarship(uni, {
                branch: scoreState.branch,
                selectedFee,
                inter: scoreState.inter,
                pcm: scoreState.pcm,
                mains: scoreState.mains,
                eamcet: scoreState.eamcet
            });

            const scholarshipBreakdownHtml = buildScholarshipBreakdownHtml(uni, scoreState.branch);

            const inputFieldMeta = {
                inter: { placeholder: 'Inter %', val: scoreState.inter || '' },
                pcm: { placeholder: 'PCM %', val: scoreState.pcm || '' },
                mains: { placeholder: 'JEE %', val: scoreState.mains || '' },
                eamcet: { placeholder: 'EAMCET Rank', val: scoreState.eamcet || '' }
            };

            const scoreInputsHtml = isInterOnlyCard
                ? `<div class="text-[11px]">
                    <input type="number" step="any" placeholder="Inter %" value="${escapeHtmlAttr(scoreState.inter || '')}" oninput="updateCardScoreAndRefresh('${safeUniKey}', 'inter', this.value)" class="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-[11px] font-mono">
                   </div>`
                : `<div class="grid grid-cols-${Math.min(allowedCriteria.length, 3)} gap-1.5 text-[11px]">
                    ${allowedCriteria.map(cKey => {
                        const meta = inputFieldMeta[cKey] || { placeholder: cKey.toUpperCase(), val: scoreState[cKey] || '' };
                        return `<input type="number" step="any" placeholder="${escapeHtmlAttr(meta.placeholder)}" value="${escapeHtmlAttr(meta.val)}" oninput="updateCardScoreAndRefresh('${safeUniKey}', '${cKey}', this.value)" class="bg-white border border-indigo-200 rounded-lg px-2 py-1.5 text-[11px] font-mono">`;
                    }).join('')}
                   </div>`;

            const calculatorWidgetHtml = (branchEntries.length > 0 && hasSlabs) ? `
                <div data-single-marks-mode="${isInterOnlyCard ? 'true' : 'false'}" class="mt-3 p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-[10px] font-black uppercase tracking-wider text-indigo-900">
                            <i class="fa-solid fa-calculator mr-1"></i> Scholarship &amp; Fee Filter
                        </span>
                        <div class="flex items-center gap-1.5">
                            ${isInterOnlyCard ? `<span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-indigo-100 text-indigo-800 border border-indigo-200">Inter % Only</span>` : ''}
                            ${rules?.enabled ? `<span class="px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">Auto Slab Active</span>` : ''}
                        </div>
                    </div>

                    <div class="space-y-1">
                        <label class="block text-[10px] font-extrabold uppercase tracking-wide text-indigo-900">Chosen Branch</label>
                        <select onchange="updateCardScoreAndRefresh('${safeUniKey}', 'branch', this.value)" class="w-full bg-white border border-indigo-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-800">
                            ${branchEntries.map(([bName, bFee]) => `<option value="${escapeHtmlAttr(bName)}" ${scoreState.branch === bName ? 'selected' : ''}>${escapeHtmlAttr(bName)} — ${formatINR(bFee)}/yr</option>`).join('')}
                        </select>
                    </div>

                    ${scoreInputsHtml}

                    <div id="uni-calc-box-${escapeHtmlAttr(uniKey)}" class="p-2.5 rounded-xl bg-white border border-indigo-100">
                        ${initialEval.discountAmount > 0 ? `
                            <div class="space-y-1 text-[11px]">
                                <div class="flex justify-between"><span class="text-slate-600 font-semibold">Chosen Branch (${escapeHtmlAttr(scoreState.branch || 'Selected')}):</span><span class="font-bold text-slate-900">${formatINR(selectedFee)}/yr</span></div>
                                <div class="flex justify-between"><span class="text-emerald-800 font-bold">You Got Scholarship (${escapeHtmlAttr(initialEval.breakdownText)}):</span><span class="font-black text-emerald-700">-${formatINR(initialEval.discountAmount)}/yr</span></div>
                                <div class="flex justify-between text-xs"><span class="font-black text-indigo-950">Tuition Per Year / 4 Years Fee:</span><span class="font-black text-indigo-700">${formatINR(initialEval.netTuition)}/yr • ${formatINR(initialEval.fourYearTuition)}</span></div>
                            </div>
                        ` : `
                            <div class="flex flex-wrap items-center justify-between gap-1 text-[11px] text-indigo-900">
                                <span>Chosen Branch (${escapeHtmlAttr(scoreState.branch || 'Selected')}): <strong>${formatINR(selectedFee)}/yr</strong> • 4 Years Fee: <strong>${formatINR(selectedFee * 4)}</strong></span>
                                <span class="font-bold text-indigo-700">${isInterOnlyCard ? 'Enter Inter % to preview' : 'Enter marks/JEE to preview'}</span>
                            </div>
                        `}
                    </div>
                </div>
            ` : '';

            if (isAP) {
                return `
                    <div data-uni-name="${dataUniName}" data-uni-id="${dataUniId}" class="bg-white rounded-3xl border border-sky-200 overflow-hidden shadow-sm hover:shadow-lg hover:border-sky-300 transition duration-300 flex flex-col justify-between">
                        <div>
                            <div class="relative aspect-[16/9] w-full overflow-hidden bg-sky-50">
                                <img src="${escapeHtmlAttr(uni.image)}" alt="${dataUniName}" class="w-full h-full object-cover object-center">
                                <div class="absolute inset-0 bg-gradient-to-t from-slate-900/55 via-transparent to-transparent"></div>
                                <span class="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-xl text-[10px] font-bold bg-white/95 text-sky-800 border border-sky-100 shadow-xs">${escapeHtmlAttr(statesDisplay)}</span>
                                <div class="absolute top-2.5 right-2.5 flex flex-wrap justify-end gap-1">
                                    ${uni.nirf ? `<span class="text-[10px] font-mono font-bold text-slate-900 bg-white/95 px-2 py-0.5 rounded-lg border border-slate-200">NIRF #${escapeHtmlAttr(uni.nirf)}</span>` : ''}
                                    <span class="text-[10px] font-bold px-2 py-0.5 rounded-lg ${eamcetAvailable ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-white'}">
                                        ${eamcetAvailable ? 'EAMCET Seats Available' : 'EAMCET Seats Not Available'}
                                    </span>
                                </div>
                            </div>

                            <div class="p-4 sm:p-5">
                                <h3 class="font-black text-base text-slate-900 leading-snug">${escapeHtmlAttr(uni.name)}</h3>
                                <p class="text-xs text-slate-600 mt-1 flex items-start gap-1.5">
                                    <i class="fa-solid fa-location-dot text-sky-600 mt-0.5 shrink-0"></i>
                                    <span>${escapeHtmlAttr(uni.address || '')}</span>
                                </p>
                                ${campusPills}

                                ${eamcetAvailable ? `
                                    <div class="mt-3 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-1.5">
                                        <div class="flex items-center justify-between">
                                            <span class="text-[11px] font-black uppercase tracking-wider text-emerald-900">
                                                <i class="fa-solid fa-landmark mr-1"></i> AP EAMCET Quota
                                            </span>
                                            <span class="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-extrabold">Available</span>
                                        </div>
                                        <div class="flex justify-between items-center text-xs py-1 border-b border-emerald-200/80">
                                            <span class="text-emerald-900 font-semibold">Tuition Fee</span>
                                            <strong class="text-emerald-800">Reimbursement by Govt of AP</strong>
                                        </div>
                                        <div class="flex justify-between items-center text-xs pt-0.5">
                                            <span class="text-emerald-900 font-semibold">Hostel Fee Only</span>
                                            <strong class="text-slate-900">₹${Number(uni.hostel_fee || 0).toLocaleString('en-IN')}/yr</strong>
                                        </div>
                                    </div>
                                ` : ''}

                                ${mgmtAvailable ? `
                                    <div class="mt-3 p-3 rounded-2xl bg-sky-50/70 border border-sky-200 space-y-1.5">
                                        <div class="flex items-center justify-between">
                                            <span class="text-[11px] font-black uppercase tracking-wider text-sky-900">Management Quota Tuition</span>
                                            <span class="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 text-[10px] font-bold">Direct Seat</span>
                                        </div>
                                        <div class="space-y-1 max-h-40 overflow-y-auto pr-1">
                                            ${branchRows}
                                        </div>
                                        <div class="grid grid-cols-2 gap-2 pt-1.5 text-xs">
                                            <div class="p-2 rounded-xl bg-amber-50 border border-amber-100">
                                                <span class="text-[10px] text-amber-800 block font-semibold">Hostel Fee</span>
                                                <strong class="text-amber-900">₹${Number(uni.hostel_fee || 0).toLocaleString('en-IN')}/yr</strong>
                                            </div>
                                            <div class="p-2 rounded-xl bg-white border border-sky-100">
                                                <span class="text-[10px] text-sky-800 block font-semibold">Application Fee</span>
                                                <strong class="text-sky-900">₹${Number(uni.application_fee || 0).toLocaleString('en-IN')}</strong>
                                            </div>
                                        </div>
                                    </div>
                                ` : ''}

                                ${scholarshipBreakdownHtml}
                                ${calculatorWidgetHtml}
                            </div>
                        </div>

                        <div class="p-4 sm:p-5 pt-0">
                            <button type="button" onclick="openScholarshipModal('${safeUniName}', 'Get Direct Admission')" class="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer">
                                <i class="fa-solid fa-award"></i> Scholarship Form
                            </button>
                        </div>
                    </div>
                `;
            }

            const badgeClass = isEntranceAndDirect
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-emerald-50 text-emerald-800 border-emerald-200';

            return `
                <div data-uni-name="${dataUniName}" data-uni-id="${dataUniId}" class="bg-white rounded-3xl border border-sky-100 overflow-hidden shadow-sm hover:shadow-lg hover:border-sky-300 transition duration-300 flex flex-col justify-between">
                    <div>
                        <div class="relative aspect-[16/9] w-full overflow-hidden bg-sky-50">
                            <img src="${escapeHtmlAttr(uni.image)}" alt="${dataUniName}" class="w-full h-full object-cover object-center">
                            <div class="absolute inset-0 bg-gradient-to-t from-slate-900/55 via-transparent to-transparent"></div>
                            <span class="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-xl text-[10px] font-bold bg-white/95 text-sky-800 border border-sky-100 shadow-xs">${escapeHtmlAttr(statesDisplay)}</span>
                            <div class="absolute top-2.5 right-2.5 flex flex-wrap justify-end gap-1">
                                ${uni.nirf ? `<span class="text-[10px] font-mono font-bold text-slate-900 bg-white/95 px-2 py-0.5 rounded-lg border border-slate-200">NIRF #${escapeHtmlAttr(uni.nirf)}</span>` : ''}
                                <span class="text-[10px] font-bold px-2 py-0.5 rounded-lg border ${badgeClass}">${escapeHtmlAttr(mode)}</span>
                            </div>
                        </div>

                        <div class="p-4 sm:p-5">
                            <h3 class="font-black text-base text-slate-900 leading-snug">${escapeHtmlAttr(uni.name)}</h3>
                            <p class="text-xs text-slate-600 mt-1 flex items-start gap-1.5">
                                <i class="fa-solid fa-location-dot text-sky-600 mt-0.5 shrink-0"></i>
                                <span>${escapeHtmlAttr(uni.address || '')}</span>
                            </p>
                            ${campusPills}

                            <div class="mt-4 p-3 rounded-2xl bg-sky-50/70 border border-sky-100">
                                <p class="text-[11px] font-bold text-sky-800 mb-2 uppercase tracking-wide">Branch Tuition Fees (Tuition Per Year &amp; 4 Years Fee):</p>
                                <div class="space-y-1 max-h-40 overflow-y-auto pr-1">
                                    ${branchRows}
                                </div>
                            </div>

                            <div class="mt-3 grid grid-cols-2 gap-2 text-xs">
                                <div class="p-2.5 rounded-xl bg-amber-50/70 border border-amber-100">
                                    <span class="text-[10px] text-amber-800 block font-semibold">Hostel Fee</span>
                                    <strong class="text-amber-900 text-xs">₹${Number(uni.hostel_fee || 0).toLocaleString('en-IN')}/yr</strong>
                                </div>
                                <div class="p-2.5 rounded-xl bg-sky-50/70 border border-sky-100">
                                    <span class="text-[10px] text-sky-800 block font-semibold">Application Fee</span>
                                    <strong class="text-sky-900 text-xs">₹${Number(uni.application_fee || 0).toLocaleString('en-IN')}</strong>
                                </div>
                            </div>

                            ${scholarshipBreakdownHtml}
                            ${calculatorWidgetHtml}
                        </div>
                    </div>

                    <div class="p-4 sm:p-5 pt-0">
                        <button type="button" onclick="openScholarshipModal('${safeUniName}', 'Get Direct Admission')" class="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer">
                            <i class="fa-solid fa-award"></i> Scholarship Form
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    }

    function openScholarshipModal(uniName = '', assistanceType = '') {
        syncAssistanceTypeSelectOptions();

        if (!state.currentStudent) {
            const saved = restoreStudentSessionFromStorage();
            if (!saved) {
                state.pendingPostLoginAction = {
                    type: 'scholarship_form',
                    uniName: uniName || '',
                    assistanceType: assistanceType || 'Get Direct Admission'
                };
                const formLabel = assistanceType || 'Get Direct Admission';
                openAuthModal('login', `Please sign in or register first to access ${formLabel}.`);
                showToast('Login Required', `Please login or register first to open ${formLabel}.`, 'error');
                return;
            }
        }

        if (typeof window.openGtechFormModal === 'function') {
            const modeMap = {
                'Apply Entrance Exam': 'application',
                'EAMCET Counselling Help': 'application',
                'Visiting Application': 'visiting',
                'Education Loan': 'loan'
            };
            window.openGtechFormModal({
                mode: modeMap[assistanceType] || 'scholarship',
                targetName: uniName || ''
            });
            const assistSelect = document.getElementById('guide-assistance');
            if (assistSelect && assistanceType) assistSelect.value = assistanceType;
            return;
        }

        const modal = document.getElementById('scholarship-app-modal');
        if (!modal) return;

        const uniInput = document.getElementById('guide-uni');
        const assistSelect = document.getElementById('guide-assistance');
        const banner = document.getElementById('guide-mode-banner');

        if (uniInput) uniInput.value = uniName || '';
        if (assistSelect && assistanceType) assistSelect.value = assistanceType;

        populateCampusSelectForUniversity(uniName);

        const activeType = assistSelect?.value || assistanceType || 'Get Direct Admission';
        if (banner) {
            if (activeType === 'Apply Entrance Exam') {
                banner.textContent = 'Entrance Exam Application Support Only: We assist with entrance exam applications only—not direct admissions.';
                banner.classList.remove('hidden');
            } else if (activeType === 'EAMCET Counselling Help') {
                banner.textContent = 'AP EAMCET Quota: Tuition fee is reimbursement by Govt of AP. Only Hostel Fee applies.';
                banner.classList.remove('hidden');
            } else {
                banner.classList.add('hidden');
            }
        }

        prefillGuidanceFormWithStudent();
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    function closeScholarshipApplicationModal() {
        const modal = document.getElementById('scholarship-app-modal');
        if (modal) {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }
        renderTopUniversitiesSection();
    }

    function closeScholarshipModal() {
        closeScholarshipApplicationModal();
    }

    function prefillGuidanceFormWithStudent() {
        const stu = state.currentStudent || restoreStudentSessionFromStorage();
        if (!stu) return;
        const nameEl = document.getElementById('guide-name');
        const phoneEl = document.getElementById('guide-phone');
        const emailEl = document.getElementById('guide-email');
        if (nameEl && !nameEl.value) nameEl.value = stu.full_name || stu.name || '';
        if (phoneEl && !phoneEl.value) phoneEl.value = stu.mobile || stu.phone || '';
        if (emailEl && !emailEl.value) emailEl.value = stu.email || '';
    }

    async function handleGuidanceSubmission(e) {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        const submitBtn = document.getElementById('btn-submit-guidance');
        const submitLabelEl = document.getElementById('btn-submit-guidance-label');
        const previousBtnText = submitLabelEl?.textContent || 'SUBMIT APPLICATION';
        if (submitBtn && submitBtn.dataset.submitting === 'true') return;

        const name = document.getElementById('guide-name')?.value.trim() || '';
        const phone = (document.getElementById('guide-phone')?.value || '').replace(/\D+/g, '').trim();
        const email = (document.getElementById('guide-email')?.value || '').trim().toLowerCase();
        const course = document.getElementById('guide-course')?.value || '';
        const rawUni = document.getElementById('guide-uni')?.value.trim() || '';
        const campusWrap = document.getElementById('guide-campus-wrap');
        const selectedCampus = (campusWrap && !campusWrap.classList.contains('hidden'))
            ? (document.getElementById('guide-campus')?.value || '').trim()
            : '';
        const preferredUni = selectedCampus
            ? `${rawUni || 'University'} (${selectedCampus} Campus)`
            : rawUni;

        const activeFormMode = window.currentFormMode || '';
        let assistanceType = document.getElementById('guide-assistance')?.value || 'Get Direct Admission';
        if (activeFormMode === 'visiting') assistanceType = 'Visiting Application';
        else if (activeFormMode === 'loan') assistanceType = 'Education Loan';

        const inter1st = document.getElementById('guide-inter-1st')?.value.trim() || '';
        const inter2nd = document.getElementById('guide-inter-2nd')?.value.trim() || '';
        const interTotal = document.getElementById('guide-inter-total')?.value.trim() || '';
        const pcm600 = document.getElementById('guide-pcm-600')?.value.trim() || '';
        const jeeMarks = document.getElementById('guide-jee')?.value.trim() || '';
        const eamcetRank = document.getElementById('guide-eamcet')?.value.trim() || '';

        if (!name || !phone || !email || !course || !assistanceType) {
            showToast('Missing Details', 'Please fill out all required fields.', 'error');
            return;
        }

        const gtechId = getPersistentGtechIdForEmail(email, state.currentStudent?.student_id);
        const marksSummary = formatMarksSummaryText({
            inter1st,
            inter2nd,
            interTotal,
            pcm600,
            jeeMarks,
            eamcetRank
        });

        const targetUniversityName = preferredUni || 'General Scholarship Pool';

        const payload = {
            id: Date.now(),
            gtech_id: gtechId,
            name,
            phone,
            email,
            branch: course,
            uni: targetUniversityName,
            assistance_type: assistanceType,
            inter_1st_marks: inter1st || null,
            inter_2nd_marks: inter2nd || null,
            inter_marks: interTotal || null,
            pcm_marks: pcm600 || null,
            jee_score: marksSummary,
            eamcet_rank: eamcetRank || null,
            referral_code: state.currentStudent?.referred_by_code || state.incomingReferralCode || null,
            status: 'Submitted to University'
        };

        try {
            if (submitBtn) {
                submitBtn.dataset.submitting = 'true';
                submitBtn.disabled = true;
                if (submitLabelEl) submitLabelEl.textContent = 'Submitting & Sending Mail...';
            }

            if (_supabase) {
                let { error } = await _supabase.from('inquiries').insert([payload]);
                if (error) {
                    const coreFallback = {
                        id: payload.id,
                        name: payload.name,
                        phone: payload.phone,
                        email: payload.email,
                        branch: payload.branch,
                        uni: payload.uni,
                        jee_score: `${assistanceType} • Marks Applied: ${marksSummary} • Gtech ID: ${gtechId}`,
                        referral_code: payload.referral_code,
                        status: 'Submitted to University'
                    };
                    const retryRes = await _supabase.from('inquiries').insert([coreFallback]);
                    error = retryRes.error;
                }
                if (error) {
                    console.warn('Supabase inquiry insert warning:', error.message);
                }
            }

            state.inquiries.unshift(payload);

            await Promise.allSettled([
                sendStudentUniversitySubmissionEmail({
                    studentName: name,
                    gtechId,
                    phone,
                    email,
                    course,
                    universityOrExam: targetUniversityName,
                    requestType: assistanceType,
                    marksApplied: marksSummary
                }),
                notifyAdminApplicationSubmitted({
                    studentName: name,
                    gtechId,
                    phone,
                    email,
                    course,
                    universityOrExam: targetUniversityName,
                    requestType: assistanceType,
                    marksApplied: marksSummary,
                    status: 'Submitted to University'
                })
            ]);

            const formEl = document.getElementById('guidance-inquiry-form');
            if (formEl && typeof formEl.reset === 'function') formEl.reset();
            syncAssistanceTypeSelectOptions();
            if (document.getElementById('guide-inter-total')) document.getElementById('guide-inter-total').value = '';
            document.getElementById('guide-campus-wrap')?.classList.add('hidden');
            prefillGuidanceFormWithStudent();
            closeScholarshipApplicationModal();
            renderTopUniversitiesSection();

            if (typeof window.openExpertCallbackPopup === 'function') {
                window.openExpertCallbackPopup(targetUniversityName, email);
            } else {
                showToast(
                    'Application Submitted to University',
                    `Confirmation email sent to ${email} for ${targetUniversityName}.`,
                    'success'
                );
            }
        } finally {
            if (submitBtn) {
                submitBtn.dataset.submitting = 'false';
                submitBtn.disabled = false;
                if (submitLabelEl) submitLabelEl.textContent = previousBtnText;
            }
        }
    }

    function openAuthModal(mode = 'login', noticeText = '') {
        const authScreen = document.getElementById('auth-first-screen');
        if (authScreen) {
            if (typeof window.openFirstScreen === 'function') {
                window.openFirstScreen(mode);
            } else if (typeof window.switchFirstScreenMode === 'function') {
                syncPageScreenVisibility(false);
                window.switchFirstScreenMode(mode);
            }
            return;
        }

        const modal = document.getElementById('student-auth-modal');
        if (!modal) return;
        const noticeBox = document.getElementById('auth-redirect-notice');
        const noticeMsg = document.getElementById('auth-redirect-notice-text');

        if (noticeBox && noticeMsg) {
            if (noticeText) {
                noticeMsg.textContent = noticeText;
                noticeBox.classList.remove('hidden');
            } else {
                noticeBox.classList.add('hidden');
            }
        }

        modal.classList.remove('hidden');
        modal.classList.add('flex');
        switchStudentAuthMode(mode);
    }

    function closeAuthModal() {
        const modal = document.getElementById('student-auth-modal');
        if (!modal) return;
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    function continueAfterAuth() {
        closeAuthModal();
        syncPageScreenVisibility(true);
        if (state.pendingPostLoginAction && state.pendingPostLoginAction.type === 'scholarship_form') {
            const pending = state.pendingPostLoginAction;
            state.pendingPostLoginAction = null;
            openScholarshipModal(pending.uniName, pending.assistanceType);
        } else {
            openStudentDashboardModal('dashboard');
        }
    }

    function switchStudentAuthMode(mode) {
        const regView = document.getElementById('register-view');
        const loginView = document.getElementById('login-view');
        const regTab = document.getElementById('mode-tab-register');
        const loginTab = document.getElementById('mode-tab-login');
        if (!regView || !loginView) return;

        document.getElementById('reg-error-msg')?.classList.add('hidden');
        document.getElementById('login-error-msg')?.classList.add('hidden');

        if (mode === 'register') {
            loginView.classList.add('hidden');
            regView.classList.remove('hidden');
            if (regTab) regTab.className = 'flex-1 py-2 px-3 rounded-xl bg-sky-600 text-white transition';
            if (loginTab) loginTab.className = 'flex-1 py-2 px-3 rounded-xl text-slate-700 hover:text-sky-700 transition';
            if (state.incomingReferralCode) {
                const refInput = document.getElementById('reg-referral');
                if (refInput && !refInput.value) refInput.value = state.incomingReferralCode;
            }
        } else {
            regView.classList.add('hidden');
            loginView.classList.remove('hidden');
            if (loginTab) loginTab.className = 'flex-1 py-2 px-3 rounded-xl bg-sky-600 text-white transition';
            if (regTab) regTab.className = 'flex-1 py-2 px-3 rounded-xl text-slate-700 hover:text-sky-700 transition';
        }
    }

    function showInlineError(elId, message) {
        const el = document.getElementById(elId);
        if (!el) return;
        el.textContent = message;
        el.classList.remove('hidden');
    }

    async function isEmailAlreadyRegistered(email) {
        if (_supabase) {
            const { data, error } = await _supabase
                .from('student_profiles')
                .select('id, email')
                .eq('email', email)
                .maybeSingle();
            if (!error && data && data.email) return true;
        }

        try {
            const regMap = JSON.parse(localStorage.getItem(REGISTERED_KEY) || '{}') || {};
            return Boolean(regMap[String(email || '').trim().toLowerCase()]);
        } catch (_) {
            return false;
        }
    }

    async function requestEmailOtp(email, purpose, extra = {}) {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanPurpose = purpose === 'login' ? 'login' : 'register';
        if (!cleanEmail) {
            throw new Error('Email address is required to send OTP.');
        }

        const gtechId = getPersistentGtechIdForEmail(cleanEmail, extra.gtechId || '');
        const endpoint = OTP_BACKEND_URL || '/api/mail';
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'send-otp',
                email: cleanEmail,
                purpose: cleanPurpose,
                gtechId,
                ...extra
            })
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body.ok === false || body.sent === false) {
            throw new Error(body.message || body.error || `Unable to send OTP (${res.status}).`);
        }

        const returnedToken = body.otpToken || body.token || '';
        if (returnedToken) {
            state.otpTokens[cleanPurpose] = returnedToken;
        }
        return body;
    }

    async function verifyEmailOtpCode(email, code, purpose) {
        const cleanEmail = String(email || '').trim().toLowerCase();
        const cleanCode = String(code || '').replace(/\D/g, '').trim();
        const cleanPurpose = purpose === 'login' ? 'login' : 'register';
        const token = state.otpTokens[cleanPurpose] || '';

        if (!cleanEmail || !/^\d{6}$/.test(cleanCode)) {
            throw new Error('Please enter a valid 6-digit OTP code.');
        }

        const endpoint = OTP_BACKEND_URL || '/api/mail';
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'verify-otp',
                email: cleanEmail,
                code: cleanCode,
                purpose: cleanPurpose,
                token
            })
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body.verified !== true || body.ok === false) {
            throw new Error(body.message || body.error || `Invalid or expired OTP code (${res.status}).`);
        }
        return body;
    }

    async function handleSendRegistrationOtp(e) {
        if (e) e.preventDefault();
        const errId = 'reg-error-msg';
        document.getElementById(errId)?.classList.add('hidden');

        const fullName = document.getElementById('reg-name')?.value.trim() || '';
        const phone = (document.getElementById('reg-phone')?.value || '').replace(/\D+/g, '').trim();
        const email = (document.getElementById('reg-email')?.value || '').trim().toLowerCase();
        const referralCode = (document.getElementById('reg-referral')?.value || '').trim().toUpperCase();
        const sendBtn = document.getElementById('btn-send-reg-otp');

        if (!fullName || !phone || !email) {
            showInlineError(errId, 'Student Name, Phone Number, and Email Address are required.');
            return;
        }

        if (phone.length < 10) {
            showInlineError(errId, 'Please enter a valid mobile number.');
            return;
        }

        try {
            if (sendBtn) {
                sendBtn.disabled = true;
                const span = sendBtn.querySelector('span');
                if (span) span.textContent = 'Checking & Sending...';
            }

            const exists = await isEmailAlreadyRegistered(email);
            if (exists) {
                showInlineError(errId, 'This email address is already registered. Please use Email Login.');
                return;
            }

            const gtechId = await generateNextGtechId(email);
            state.pendingRegistration = {
                full_name: fullName,
                mobile: phone,
                email,
                gtech_id: gtechId,
                referred_by_code: referralCode || state.incomingReferralCode || null
            };
            localStorage.setItem('gtech_pending_reg', JSON.stringify(state.pendingRegistration));

            await requestEmailOtp(email, 'register', {
                name: fullName,
                phone,
                gtechId,
                referral: referralCode || state.incomingReferralCode || ''
            });
            clearOtpBoxes('reg-otp-box');
            document.getElementById('reg-otp-panel')?.classList.remove('hidden');
            document.querySelector('.reg-otp-box')?.focus();
            startOtpCountdown('reg', 60);
            showToast('OTP Sent', `A 6-digit verification OTP has been sent to ${email}.`, 'success');
        } catch (err) {
            showInlineError(errId, err.message || 'Failed to send verification OTP.');
            showToast('OTP Error', err.message || 'Failed to send verification OTP.', 'error');
        } finally {
            if (sendBtn) {
                sendBtn.disabled = false;
                const span = sendBtn.querySelector('span');
                if (span) span.textContent = 'SEND OTP';
            }
        }
    }

    async function handleVerifyRegistrationOtp() {
        const errId = 'reg-error-msg';
        document.getElementById(errId)?.classList.add('hidden');

        const code = getOtpCodeFromBoxes('reg-otp-box');
        const regData = state.pendingRegistration || JSON.parse(localStorage.getItem('gtech_pending_reg') || 'null');
        const verifyBtn = document.getElementById('btn-verify-reg-otp');

        if (!regData || !regData.email) {
            showInlineError(errId, 'Please enter your registration details and click SEND OTP first.');
            return;
        }

        if (!/^\d{6}$/.test(code)) {
            showInlineError(errId, 'Please enter all 6 digits of the email OTP.');
            return;
        }

        try {
            if (verifyBtn) {
                verifyBtn.disabled = true;
                verifyBtn.textContent = 'Verifying...';
            }

            const alreadyExists = await isEmailAlreadyRegistered(regData.email);
            if (alreadyExists) {
                showInlineError(errId, 'This email is already registered. Switch to Email Login to sign in.');
                return;
            }

            await verifyEmailOtpCode(regData.email, code, 'register');

            const gtechId = await generateNextGtechId(regData.email);
            const earlyOfferQualified = isBeforeMarch16_2027();
            const earlyOfferText = earlyOfferQualified
                ? '₹2,000 OFF Unlocked (₹1,000 Admission Fee + ₹1,000 College Fee before March 16, 2027)'
                : null;

            const newStudent = {
                id: gtechId,
                student_id: gtechId,
                full_name: regData.full_name,
                mobile: regData.mobile,
                email: regData.email,
                referral_code: gtechId,
                referred_by_code: regData.referred_by_code || null,
                early_offer_eligible: earlyOfferQualified,
                early_offer_discount: earlyOfferQualified ? 2000 : 0,
                early_offer_note: earlyOfferText
            };

            let inserted = null;
            if (_supabase) {
                let { data: insData, error } = await _supabase
                    .from('student_profiles')
                    .insert([newStudent])
                    .select()
                    .maybeSingle();

                if (error) {
                    const minimalStudent = {
                        id: gtechId,
                        full_name: regData.full_name,
                        mobile: regData.mobile,
                        email: regData.email,
                        referred_by_code: regData.referred_by_code || null
                    };
                    const retry = await _supabase
                        .from('student_profiles')
                        .insert([minimalStudent])
                        .select()
                        .maybeSingle();
                    insData = retry.data;
                    error = retry.error;
                }

                if (error) {
                    if (error.code === '23505' || (error.message && error.message.toLowerCase().includes('duplicate'))) {
                        showInlineError(errId, 'An account with this email already exists. Please login instead.');
                        return;
                    }
                    throw new Error(error.message);
                }
                inserted = insData;
            }

            const profile = saveStudentSession({
                ...newStudent,
                ...(inserted || {}),
                student_id: inserted?.student_id || inserted?.id || gtechId
            });
            if (typeof profile.early_offer_eligible !== 'boolean') {
                profile.early_offer_eligible = earlyOfferQualified;
            }

            state.pendingRegistration = null;
            state.otpTokens.register = '';
            localStorage.removeItem('gtech_pending_reg');

            updateHeaderForLoggedInStudent(profile);
            prefillGuidanceFormWithStudent();
            syncPageScreenVisibility(true);

            await notifyAdminRegistration({
                studentName: profile.full_name,
                gtechId: profile.student_id,
                phone: profile.mobile,
                email: profile.email,
                referralCode: profile.referred_by_code || '',
                marksSummary: 'Not Provided (Registration)'
            });

            showToast(
                'Congrats! Welcome to Gtech Family',
                earlyOfferQualified
                    ? `Gtech ID ${profile.student_id} created! ₹1,000 admission + ₹1,000 college fee discount unlocked.`
                    : `Gtech ID ${profile.student_id} generated!`,
                'success'
            );

            if (earlyOfferQualified) {
                setTimeout(() => {
                    openEarlyOfferModal(profile.student_id);
                }, 400);
            } else {
                continueAfterAuth();
            }
        } catch (err) {
            showInlineError(errId, err.message || 'Invalid OTP code.');
        } finally {
            if (verifyBtn) {
                verifyBtn.disabled = false;
                verifyBtn.textContent = 'Verify & Complete Registration';
            }
        }
    }

    async function handleSendLoginOtp(e) {
        if (e) e.preventDefault();
        const errId = 'login-error-msg';
        document.getElementById(errId)?.classList.add('hidden');

        const email = (document.getElementById('login-email')?.value || '').trim().toLowerCase();
        const sendBtn = document.getElementById('btn-send-login-otp');

        if (!email) {
            showInlineError(errId, 'Please enter your registered email address.');
            return;
        }

        try {
            if (sendBtn) {
                sendBtn.disabled = true;
                const span = sendBtn.querySelector('span');
                if (span) span.textContent = 'Checking Email...';
            }

            let profile = null;
            if (_supabase) {
                const { data, error } = await _supabase
                    .from('student_profiles')
                    .select('*')
                    .eq('email', email)
                    .maybeSingle();
                if (!error && data) profile = data;
            }
            if (!profile) {
                try {
                    const regMap = JSON.parse(localStorage.getItem(REGISTERED_KEY) || '{}') || {};
                    if (regMap[email]) profile = regMap[email];
                } catch (_) {}
            }

            if (!profile) {
                showInlineError(errId, 'This email is not registered with GTECH. Please register first.');
                return;
            }

            const gtechId = getPersistentGtechIdForEmail(email, profile.student_id || profile.id || '');
            state.pendingLoginEmail = email;
            await requestEmailOtp(email, 'login', {
                name: profile.full_name || 'Student',
                gtechId
            });
            clearOtpBoxes('login-otp-box');
            document.getElementById('login-otp-panel')?.classList.remove('hidden');
            document.querySelector('.login-otp-box')?.focus();
            startOtpCountdown('login', 60);
            showToast('Login OTP Sent', `A 6-digit login OTP has been sent to ${email}.`, 'success');
        } catch (err) {
            showInlineError(errId, err.message || 'Could not send login OTP.');
            showToast('OTP Error', err.message || 'Could not send login OTP.', 'error');
        } finally {
            if (sendBtn) {
                sendBtn.disabled = false;
                const span = sendBtn.querySelector('span');
                if (span) span.textContent = 'SEND LOGIN OTP';
            }
        }
    }

    async function handleVerifyLoginOtp() {
        const errId = 'login-error-msg';
        document.getElementById(errId)?.classList.add('hidden');

        const email = ((document.getElementById('login-email')?.value || state.pendingLoginEmail) || '').trim().toLowerCase();
        const code = getOtpCodeFromBoxes('login-otp-box');
        const verifyBtn = document.getElementById('btn-verify-login-otp');

        if (!email) {
            showInlineError(errId, 'Please enter your registered email address.');
            return;
        }

        if (!/^\d{6}$/.test(code)) {
            showInlineError(errId, 'Please enter the 6-digit OTP sent to your email.');
            return;
        }

        try {
            if (verifyBtn) {
                verifyBtn.disabled = true;
                verifyBtn.textContent = 'Verifying...';
            }

            let profile = null;
            if (_supabase) {
                const { data, error } = await _supabase
                    .from('student_profiles')
                    .select('*')
                    .eq('email', email)
                    .maybeSingle();
                if (!error && data) profile = data;
            }
            if (!profile) {
                try {
                    const regMap = JSON.parse(localStorage.getItem(REGISTERED_KEY) || '{}') || {};
                    if (regMap[email]) profile = regMap[email];
                } catch (_) {}
            }

            if (!profile) {
                showInlineError(errId, 'Unregistered email address. Please register first.');
                return;
            }

            await verifyEmailOtpCode(email, code, 'login');

            const savedProfile = saveStudentSession(profile);
            state.otpTokens.login = '';

            updateHeaderForLoggedInStudent(savedProfile);
            prefillGuidanceFormWithStudent();
            syncPageScreenVisibility(true);
            showToast('Welcome Back', `Signed in as ${savedProfile.full_name} (${savedProfile.student_id}).`, 'success');
            continueAfterAuth();
        } catch (err) {
            showInlineError(errId, err.message || 'Invalid OTP code.');
        } finally {
            if (verifyBtn) {
                verifyBtn.disabled = false;
                verifyBtn.textContent = 'Verify & Continue';
            }
        }
    }

    async function resendOtp(type) {
        if (type === 'register') {
            await handleSendRegistrationOtp(null);
        } else {
            await handleSendLoginOtp(null);
        }
    }

    function resetHeaderToLoggedOut() {
        const dashBtn = document.getElementById('header-dashboard-btn');
        const loginBtn = document.getElementById('header-login-btn');
        if (dashBtn && loginBtn) {
            dashBtn.classList.add('hidden');
            loginBtn.classList.remove('hidden');
        }
    }

    function updateHeaderForLoggedInStudent(profile) {
        const norm = normalizeStudentProfile(profile);
        const dashBtn = document.getElementById('header-dashboard-btn');
        const loginBtn = document.getElementById('header-login-btn');
        const nameSpan = document.getElementById('header-student-name');
        if (dashBtn && loginBtn && nameSpan && norm) {
            dashBtn.classList.remove('hidden');
            loginBtn.classList.add('hidden');
            nameSpan.textContent = `${norm.full_name} (${norm.student_id})`;
        }
    }

    function listenToAuthChanges() {
        if (!_supabase?.auth?.onAuthStateChange) return;
        _supabase.auth.onAuthStateChange(async (event, session) => {
            if (event === 'SIGNED_IN' && session?.user) {
                state.authUser = session.user;
                const email = (session.user.email || '').trim().toLowerCase();
                if (!email) return;

                const { data: profile } = await _supabase
                    .from('student_profiles')
                    .select('*')
                    .eq('email', email)
                    .maybeSingle();

                if (profile) {
                    const saved = saveStudentSession(profile);
                    updateHeaderForLoggedInStudent(saved);
                    prefillGuidanceFormWithStudent();
                    syncPageScreenVisibility(true);
                }
            } else if (event === 'SIGNED_OUT') {
                state.authUser = null;
                state.currentStudent = null;
                state.financeRecord = null;
                localStorage.removeItem(SESSION_KEY);
                resetHeaderToLoggedOut();
                syncPageScreenVisibility(false);
            }
        });
    }

    function restoreStudentSessionFromStorage() {
        const saved = localStorage.getItem(SESSION_KEY);
        if (!saved) return null;
        try {
            const parsed = JSON.parse(saved);
            if (parsed && (parsed.email || parsed.full_name || parsed.name || parsed.gtech_id || parsed.student_id)) {
                return saveStudentSession(parsed);
            }
        } catch (_) {
            localStorage.removeItem(SESSION_KEY);
        }
        return null;
    }

    async function restoreStudentSession() {
        const profile = restoreStudentSessionFromStorage();
        if (profile) {
            updateHeaderForLoggedInStudent(profile);
            prefillGuidanceFormWithStudent();
            syncPageScreenVisibility(true);
            return;
        }

        syncPageScreenVisibility(false);
    }

    function closeStudentDashboardModal() {
        const modal = document.getElementById('student-dashboard-modal');
        if (!modal) return;
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    async function handleStudentLogout() {
        if (_supabase?.auth?.signOut) {
            await _supabase.auth.signOut().catch(() => {});
        }
        state.authUser = null;
        state.currentStudent = null;
        state.financeRecord = null;
        localStorage.removeItem(SESSION_KEY);
        resetHeaderToLoggedOut();
        closeStudentDashboardModal();
        if (typeof window.openFirstScreen === 'function') {
            window.openFirstScreen('login');
        } else {
            syncPageScreenVisibility(false);
        }
        showToast('Signed Out', 'You have signed out of your student portal.', 'success');
    }

    function switchDashboardSection(tabName) {
        state.activeDashboardTab = tabName;
        const tabs = ['dashboard', 'referral'];

        tabs.forEach(t => {
            const sectionEl = document.getElementById(`dash-section-${t}`);
            const btnEl = document.getElementById(`dash-tab-btn-${t}`);
            if (!sectionEl || !btnEl) return;

            if (t === tabName) {
                sectionEl.classList.remove('hidden');
                btnEl.className = 'px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-indigo-600 text-white text-[10px] sm:text-xs font-extrabold whitespace-nowrap shrink-0 shadow-xs transition flex items-center gap-1';
            } else {
                sectionEl.classList.add('hidden');
                btnEl.className = 'px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-slate-700 hover:bg-white text-[10px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition flex items-center gap-1';
            }
        });
    }

    async function fetchStudentFinancialDetails(student) {
        if (!_supabase || !student || !student.email) return null;

        const { data, error } = await _supabase
            .from('student_finances')
            .select('*')
            .eq('email', student.email.toLowerCase())
            .maybeSingle();

        if (error) {
            console.warn('Financial record fetch note:', error.message);
            return null;
        }
        return data || null;
    }

    async function fetchReferredStudents(myCode) {
        if (!_supabase || !myCode) return [];
        const { data, error } = await _supabase
            .from('student_profiles')
            .select('id, student_id, full_name, created_at, referred_by_code')
            .eq('referred_by_code', myCode);

        if (error) {
            console.warn('Referral lookup note:', error.message);
            return [];
        }
        return data || [];
    }

    function isDirectAdmissionApplication(app, matchedUni = null) {
        if (matchedUni && isEntranceExamOnlyMode(matchedUni)) {
            return false;
        }
        const assist = String(app?.assistance_type || '').toLowerCase();
        const statusText = String(app?.status || '').toLowerCase();
        if (assist.includes('entrance') || assist.includes('eamcet')) {
            return false;
        }
        if (!assist && (statusText.includes('entrance') || String(app?.uni || '').toLowerCase().includes('entrance'))) {
            return false;
        }
        return true;
    }

    function getUniversityWiseApplications(student) {
        const myApps = state.inquiries.filter(inq =>
            (inq.email && student.email && inq.email.toLowerCase() === student.email.toLowerCase()) ||
            (inq.phone && student.mobile && String(inq.phone).includes(String(student.mobile)))
        );

        const groupedMap = new Map();
        myApps.forEach(app => {
            const uniName = (app.uni || 'General Scholarship Pool').trim() || 'General Scholarship Pool';
            const cleanTargetName = uniName.replace(/\s*\(.*Campus\)\s*$/i, '').trim().toLowerCase();
            const matchedUni = state.universities.find(
                u => u.name && u.name.trim().toLowerCase() === cleanTargetName
            );

            if (!isDirectAdmissionApplication(app, matchedUni)) {
                return;
            }

            const key = uniName.toLowerCase();
            if (!groupedMap.has(key)) {
                groupedMap.set(key, {
                    uniName,
                    applications: []
                });
            }
            groupedMap.get(key).applications.push(app);
        });

        return Array.from(groupedMap.values());
    }

    function openUniversityStatusModal(uniName) {
        const modal = document.getElementById('university-status-modal');
        const titleEl = document.getElementById('uni-status-modal-title');
        const bodyEl = document.getElementById('uni-status-modal-body');
        if (!modal || !titleEl || !bodyEl) return;

        const cleanTargetName = String(uniName || '').replace(/\s*\(.*Campus\)\s*$/i, '').trim().toLowerCase();
        const matchedUni = state.universities.find(
            u => u.name && u.name.trim().toLowerCase() === cleanTargetName
        );
        const isEntranceOnly = matchedUni ? isEntranceExamOnlyMode(matchedUni) : false;

        const fin = state.financeRecord || {};
        const stuApps = state.currentStudent ? getUniversityWiseApplications(state.currentStudent) : [];
        const group = stuApps.find(g => g.uniName.toLowerCase() === String(uniName || '').trim().toLowerCase());
        const latestApp = group?.applications?.[0] || {};

        const rawAdminStatus = String(
            fin.scholarship_status || latestApp.scholarship_status || latestApp.status || 'Under Review'
        ).trim();

        const approvedAmount = Number(fin.scholarship_amount || latestApp.scholarship_amount || 0);
        const isScholarshipApproved =
            rawAdminStatus.toLowerCase().includes('approv') ||
            Boolean(fin.scholarship_approved === true || latestApp.scholarship_approved === true) ||
            approvedAmount > 0;

        titleEl.textContent = uniName;

        let feeStructureHtml = '';
        if (isEntranceOnly) {
            const appFeeText = matchedUni?.application_fee
                ? formatINR(matchedUni.application_fee)
                : (fin.application_fee ? formatINR(fin.application_fee) : 'As per university');
            feeStructureHtml = `
                <div class="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 space-y-1">
                    <span class="font-bold text-indigo-900 block">Entrance Exam Only Mode</span>
                    ${matchedUni?.entrance_exam_name ? `<span class="text-[11px] text-indigo-800 block">Entrance Exam: <strong>${escapeHtmlAttr(matchedUni.entrance_exam_name)}</strong></span>` : ''}
                    <span class="text-[11px] text-indigo-800 block">Application Fee: <strong>${escapeHtmlAttr(appFeeText)}</strong></span>
                </div>
            `;
        } else if (matchedUni && matchedUni.branches) {
            const branches = parseBranchesObject(matchedUni.branches);
            const entries = Object.entries(branches);
            const branchRowsHtml = entries.length > 0
                ? entries.map(([branch, fee]) => {
                    const yrFee = Number(fee || 0);
                    const bRules = hasAdminScholarshipSlabs(matchedUni) ? getBranchRulesListForUni(matchedUni, branch) : [];
                    const bRuleNote = bRules.length > 0
                        ? `<span class="block text-[10px] font-bold text-purple-800">Scholarship: ${bRules.map(r => `${escapeHtmlAttr(formatRuleRange(r))} → ${escapeHtmlAttr(formatRuleBenefit(r))}`).join(', ')}</span>`
                        : '';
                    return `
                        <div class="flex items-center justify-between py-1.5 border-b border-sky-100 last:border-none gap-2">
                            <div>
                                <span class="font-bold text-slate-700">${escapeHtmlAttr(branch)}</span>
                                ${bRuleNote}
                            </div>
                            <span class="font-extrabold text-indigo-700 text-right shrink-0">${formatINR(yrFee)}/yr <span class="text-[10px] text-slate-500 font-semibold">(${formatINR(yrFee * 4)} / 4 Years)</span></span>
                        </div>
                    `;
                }).join('')
                : `<p class="text-slate-500">Fee structure will be updated by admin shortly.</p>`;

            const hostelFeeText = matchedUni?.hostel_fee
                ? `${formatINR(matchedUni.hostel_fee)}/yr`
                : (fin.hostel_fee ? formatINR(fin.hostel_fee) : 'As per university');

            const appFeeText = matchedUni?.application_fee
                ? formatINR(matchedUni.application_fee)
                : (fin.application_fee ? formatINR(fin.application_fee) : 'As per university');

            feeStructureHtml = `
                <div class="max-h-40 overflow-y-auto pr-1">${branchRowsHtml}</div>
                <div class="grid grid-cols-2 gap-2 pt-2">
                    <div class="p-2 rounded-xl bg-amber-50 border border-amber-200">
                        <span class="text-[10px] text-amber-800 font-semibold block">Hostel Fee</span>
                        <strong class="text-slate-900">${escapeHtmlAttr(hostelFeeText)}</strong>
                    </div>
                    <div class="p-2 rounded-xl bg-sky-50 border border-sky-200">
                        <span class="text-[10px] text-sky-800 font-semibold block">Application Fee</span>
                        <strong class="text-slate-900">${escapeHtmlAttr(appFeeText)}</strong>
                    </div>
                </div>
            `;
        } else if (fin.total_university_fee) {
            const yrFee = Number(fin.total_university_fee || 0);
            feeStructureHtml = `
                <div class="flex items-center justify-between py-1.5">
                    <span class="font-bold text-slate-700">University Tuition Fee</span>
                    <span class="font-extrabold text-indigo-700">${formatINR(yrFee)}/yr (${formatINR(yrFee * 4)} / 4 Years)</span>
                </div>
            `;
        } else {
            feeStructureHtml = `<p class="text-slate-500">Fee structure will be updated by admin shortly.</p>`;
        }

        const slabSummaryHtml = (!isEntranceOnly && matchedUni)
            ? buildScholarshipBreakdownHtml(matchedUni, latestApp.branch || '')
            : '';

        const offerBadgeHtml = state.currentStudent?.early_offer_eligible
            ? `<div class="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200 text-[11px] font-bold text-indigo-900">
                 Early Registration Offer (Before March 16, 2027): ₹1,000/- off Admission Fee + ₹1,000/- off College Fee (₹2,000 OFF).
               </div>`
            : '';

        const scholarshipCardHtml = (!isEntranceOnly && matchedUni && hasAdminScholarshipSlabs(matchedUni))
            ? `
                <div class="p-4 rounded-2xl ${isScholarshipApproved ? 'bg-emerald-50 border border-emerald-300' : 'bg-amber-50 border border-amber-200'} space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-[10px] font-bold uppercase tracking-wider ${isScholarshipApproved ? 'text-emerald-800' : 'text-amber-800'}">Scholarship Status</span>
                        <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${isScholarshipApproved ? 'bg-emerald-600 text-white' : 'bg-amber-100 text-amber-900 border border-amber-300'}">${escapeHtmlAttr(isScholarshipApproved ? 'Approved' : rawAdminStatus)}</span>
                    </div>
                    ${isScholarshipApproved
                        ? `<div class="pt-1">
                            <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-800 block">Approved Scholarship Amount</span>
                            <strong class="text-xl font-black text-emerald-800">${formatINR(approvedAmount)}</strong>
                           </div>`
                        : `<p class="text-[11px] text-amber-800">Scholarship amount will become visible once approved by admin.</p>`
                    }
                </div>
            `
            : '';

        bodyEl.innerHTML = `
            <div class="p-3.5 rounded-2xl bg-sky-50/80 border border-sky-200 space-y-1">
                <span class="text-[10px] font-bold uppercase tracking-wider text-sky-800 block">University Name</span>
                <strong class="text-sm font-black text-slate-900 block">${escapeHtmlAttr(uniName)}</strong>
                ${matchedUni?.address ? `<span class="text-[11px] text-slate-600 block">${escapeHtmlAttr(matchedUni.address)}</span>` : ''}
            </div>

            <div class="p-3.5 rounded-2xl bg-white border border-sky-200 space-y-2">
                <span class="text-[10px] font-bold uppercase tracking-wider text-indigo-800 block">Fee Structure</span>
                ${feeStructureHtml}
            </div>

            ${slabSummaryHtml}
            ${offerBadgeHtml}
            ${scholarshipCardHtml}
        `;

        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }

    function closeUniversityStatusModal() {
        const modal = document.getElementById('university-status-modal');
        if (!modal) return;
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

    function renderStudentDashboard() {
        const stu = state.currentStudent || restoreStudentSessionFromStorage();
        if (!stu) return;

        const gtechCode = getPersistentGtechIdForEmail(stu.email, stu.student_id || stu.id || '');
        const myRefCode = String(stu.referral_code || gtechCode).toUpperCase();

        document.getElementById('dash-topbar-name').textContent = stu.full_name || 'Student Portal';
        document.getElementById('dash-topbar-id').textContent = `Gtech ID: ${gtechCode}`;
        document.getElementById('student-welcome-name').textContent = `Hello, ${stu.full_name}!`;
        document.getElementById('student-dash-id').textContent = gtechCode;

        const offerCard = document.getElementById('dash-early-offer-card');
        if (offerCard) {
            const showOffer = Boolean(stu.early_offer_eligible) || (Number(stu.early_offer_discount || 0) > 0);
            offerCard.classList.toggle('hidden', !showOffer);
        }

        const uniGroups = getUniversityWiseApplications(stu);
        const uniListEl = document.getElementById('applied-scholarship-universities-list');

        if (uniGroups.length === 0) {
            uniListEl.innerHTML = `<p class="text-xs text-slate-500 p-3.5 rounded-2xl bg-sky-50/60 border border-sky-100">No direct admission applications submitted yet. Click "+ Get Direct Admission" to get started.</p>`;
        } else {
            uniListEl.innerHTML = uniGroups.map(group => {
                const safeUni = escapeJsSingleQuote(group.uniName);
                const cleanTargetName = group.uniName.replace(/\s*\(.*Campus\)\s*$/i, '').trim().toLowerCase();
                const matchedUni = state.universities.find(
                    u => u.name && u.name.trim().toLowerCase() === cleanTargetName
                );
                const slabsHtml = matchedUni ? buildScholarshipBreakdownHtml(matchedUni, group.applications[0]?.branch || '') : '';
                const coursesText = group.applications
                    .map(a => `${a.assistance_type || 'Get Direct Admission'} (${a.branch || 'Course'})`)
                    .join(' • ');

                return `
                    <div class="p-4 rounded-2xl bg-sky-50/60 border border-sky-200/80 space-y-2.5">
                        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div class="min-w-0">
                                <strong class="text-sm font-black text-slate-900 block break-words">${escapeHtmlAttr(group.uniName)}</strong>
                                <p class="text-[11px] text-slate-600 mt-0.5">${escapeHtmlAttr(coursesText)}</p>
                            </div>
                            <button type="button" onclick="openUniversityStatusModal('${safeUni}')" class="self-start sm:self-center px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold shadow-xs transition flex items-center gap-1.5 shrink-0 cursor-pointer">
                                <i class="fa-solid fa-circle-info text-[11px]"></i>
                                <span>Status</span>
                            </button>
                        </div>
                        ${slabsHtml}
                    </div>
                `;
            }).join('');
        }

        const admStatusEl = document.getElementById('applied-universities-admission-status');
        const stageBadge = document.getElementById('dash-current-stage-badge');

        if (uniGroups.length === 0) {
            stageBadge.textContent = 'No Applications';
            admStatusEl.innerHTML = `<p class="text-xs text-slate-500 p-3.5 rounded-2xl bg-sky-50/60 border border-sky-100">Your direct admission status will appear here once you apply.</p>`;
        } else {
            const latestStatus = uniGroups[0].applications[0]?.status || 'Submitted to University';
            stageBadge.textContent = latestStatus;

            admStatusEl.innerHTML = uniGroups.map(group => {
                const latest = group.applications[0] || {};
                const admState = latest.admission_status || latest.status || 'Submitted to University';
                return `
                    <div class="p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div class="min-w-0">
                            <strong class="text-slate-900 font-extrabold block">${escapeHtmlAttr(group.uniName)}</strong>
                            <span class="text-[11px] text-slate-600">${escapeHtmlAttr(latest.branch || 'Program')} • ${escapeHtmlAttr(latest.assistance_type || 'Get Direct Admission')}</span>
                        </div>
                        <span class="self-start sm:self-center px-3 py-1 rounded-full bg-indigo-100 text-indigo-800 font-extrabold text-[10px] border border-indigo-200 shrink-0">${escapeHtmlAttr(admState)}</span>
                    </div>
                `;
            }).join('');
        }

        const fin = state.financeRecord || {};
        const visibleReferralAmount = Number(fin.referral_earnings || 0);
        const shareLink = `${window.location.origin}${window.location.pathname}?ref=${encodeURIComponent(myRefCode)}`;

        document.getElementById('my-referral-code-text').textContent = myRefCode;
        document.getElementById('my-referral-link-input').value = shareLink;
        document.getElementById('ref-tab-amount').textContent = formatINR(visibleReferralAmount);

        const referralInquiries = state.inquiries.filter(inq =>
            inq.referral_code && String(inq.referral_code).toUpperCase() === myRefCode
        );

        const referredCount = Math.max(state.referredStudents.length, referralInquiries.length);
        document.getElementById('ref-tab-pending-count').textContent = String(referredCount);

        const refListEl = document.getElementById('my-referred-students-list');
        if (state.referredStudents.length === 0 && referralInquiries.length === 0) {
            refListEl.innerHTML = `<p class="text-xs text-slate-500 p-3 rounded-xl bg-slate-50 border border-slate-200">No referred students yet. Share your referral code to earn up to ₹30,000/- added to tuition after your friend's admission is done.</p>`;
        } else {
            const items = state.referredStudents.length > 0
                ? state.referredStudents.map(rs => ({
                    name: rs.full_name || 'Referred Student',
                    id: rs.student_id || rs.id || '',
                    status: 'Registered'
                }))
                : referralInquiries.map(ri => ({
                    name: ri.name || 'Referred Applicant',
                    id: ri.branch || '',
                    status: ri.status || 'In Process'
                }));

            refListEl.innerHTML = items.map(item => `
                <div class="p-3 rounded-xl bg-sky-50/60 border border-sky-200 flex items-center justify-between gap-2 text-xs">
                    <div>
                        <strong class="text-slate-900 block">${escapeHtmlAttr(item.name)}</strong>
                        ${item.id ? `<span class="text-[11px] font-mono text-slate-600">${escapeHtmlAttr(item.id)}</span>` : ''}
                    </div>
                    <span class="px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-800 font-bold text-[10px]">${escapeHtmlAttr(item.status)}</span>
                </div>
            `).join('');
        }
    }

    async function openStudentDashboardModal(defaultTab = 'dashboard') {
        const stu = state.currentStudent || restoreStudentSessionFromStorage();
        if (!stu) {
            openAuthModal('login');
            return;
        }

        syncPageScreenVisibility(true);
        const myCode = getPersistentGtechIdForEmail(stu.email, stu.referral_code || stu.student_id || stu.id || '');

        await fetchInquiriesFromSupabase();
        state.financeRecord = await fetchStudentFinancialDetails(stu);
        state.referredStudents = await fetchReferredStudents(myCode);

        const modal = document.getElementById('student-dashboard-modal');
        if (modal) {
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }

        switchDashboardSection(defaultTab);
        renderStudentDashboard();
    }

    function copyMyReferralCode() {
        const code = document.getElementById('my-referral-code-text')?.textContent || '';
        if (!code) return;
        navigator.clipboard.writeText(code).then(() => {
            showToast('Code Copied', `Referral code ${code} copied to clipboard.`, 'success');
        });
    }

    function copyMyReferralLink() {
        const link = document.getElementById('my-referral-link-input')?.value || '';
        if (!link) return;
        navigator.clipboard.writeText(link).then(() => {
            showToast('Link Copied', 'Referral link copied to clipboard.', 'success');
        });
    }

    function shareReferralWhatsApp() {
        const code = document.getElementById('my-referral-code-text')?.textContent || '';
        const link = document.getElementById('my-referral-link-input')?.value || '';
        const msg = encodeURIComponent(`Join Gtech Admissions for B.Tech, Degree & Medical admissions, scholarships, and free campus visits! Register before March 16, 2027 for ₹2,000 OFF and use my Referral Code ${code} (up to ₹30,000/- tuition benefit): ${link}`);
        window.open(`https://wa.me/?text=${msg}`, '_blank', 'noopener');
    }

    function shareReferralInstagram() {
        const link = document.getElementById('my-referral-link-input')?.value || '';
        if (link) {
            navigator.clipboard.writeText(link).catch(() => {});
        }
        showToast('Ready for Instagram', 'Your referral link is copied—paste it into your Instagram DM or Bio!', 'success');
        window.open('https://www.instagram.com/', '_blank', 'noopener');
    }

    function subscribeToUniversityScholarshipChanges() {
        if (!_supabase?.channel) return;
        _supabase
            .channel('gtech-universities-scholarship-sync')
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'universities' },
                async () => {
                    await fetchUniversitiesFromSupabase();
                }
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'top_universities' },
                async () => {
                    await fetchTopUniversitiesFromSupabase();
                }
            )
            .subscribe();
    }

    function subscribeToStudentMailUpdates() {
        if (!_supabase?.channel) return;
        _supabase
            .channel('gtech-student-updates')
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'inquiries' },
                async (payload) => {
                    const updated = payload.new || {};
                    const old = payload.old || {};
                    if (!updated.email) return;

                    if (updated.status && updated.status !== old.status) {
                        if (state.currentStudent && state.currentStudent.email?.toLowerCase() === updated.email.toLowerCase()) {
                            await fetchInquiriesFromSupabase();
                            renderStudentDashboard();
                        }
                    }
                }
            )
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'student_finances' },
                async (payload) => {
                    const fin = payload.new || {};
                    const old = payload.old || {};
                    if (!fin.email) return;

                    const referralChanged = Number(fin.referral_earnings || 0) !== Number(old.referral_earnings || 0);
                    const scholarshipChanged = Number(fin.scholarship_amount || 0) !== Number(old.scholarship_amount || 0);
                    const statusChanged = String(fin.scholarship_status || '') !== String(old.scholarship_status || '');

                    if (referralChanged || scholarshipChanged || statusChanged || payload.eventType === 'INSERT') {
                        if (state.currentStudent && state.currentStudent.email?.toLowerCase() === fin.email.toLowerCase()) {
                            state.financeRecord = fin;
                            renderStudentDashboard();
                        }
                    }
                }
            )
            .subscribe();
    }

    Object.assign(window, {
        setTopUniversitiesByAdmin,
        showToast,
        hideToast,
        openEarlyOfferModal,
        closeEarlyOfferModal,
        sanitizeNumericInput,
        calculateIntermediateTotal,
        handleOtpBoxInput,
        handleOtpBoxKeydown,
        handleGlobalBudgetChange,
        applyGlobalMarksFilter,
        clearGlobalMarksFilter,
        handleScholarshipOptionChange,
        checkStudentScholarship,
        openScholarshipCongratsModal,
        closeScholarshipCongratsModal,
        proceedWithScholarshipApplication,
        openScholarshipModal,
        closeScholarshipApplicationModal,
        closeScholarshipModal,
        handleGuidanceSubmission,
        openAuthModal,
        closeAuthModal,
        continueAfterAuth,
        switchStudentAuthMode,
        handleSendRegistrationOtp,
        handleVerifyRegistrationOtp,
        handleSendLoginOtp,
        handleVerifyLoginOtp,
        resendOtp,
        handleStudentLogout,
        openStudentDashboardModal,
        closeStudentDashboardModal,
        switchDashboardSection,
        openUniversityStatusModal,
        closeUniversityStatusModal,
        copyMyReferralCode,
        copyMyReferralLink,
        shareReferralWhatsApp,
        shareReferralInstagram,
        setStateFilter,
        updateCardScoreAndRefresh,
        jumpToUniversityCard,
        nextSlide,
        prevSlide,
        renderUniversities,
        renderTopUniversitiesSection,
        populateCampusSelectForUniversity
    });

    let gtechPortalInitialized = false;
    async function initGtechPortal() {
        if (gtechPortalInitialized) return;
        gtechPortalInitialized = true;

        try {
            ensureFilterBarVisible();
            reorderFilterButtonsEntranceFirst();
            syncAssistanceTypeSelectOptions();
            ensureTopUniversitiesContainer();

            const searchInput = document.getElementById('uni-search');
            if (searchInput) searchInput.value = '';

            detectIncomingReferralLink();
            handleScholarshipOptionChange();
            listenToAuthChanges();
            await restoreStudentSession();
            await fetchUniversitiesFromSupabase();
            await fetchInquiriesFromSupabase();
            await loadActiveCarousel();
            subscribeToStudentMailUpdates();
            subscribeToUniversityScholarshipChanges();

            setInterval(() => {
                nextSlide();
            }, 4500);
        } catch (err) {
            console.error('Portal initialization error:', err);
        }
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', initGtechPortal, { once: true });
    } else {
        initGtechPortal();
    }
})();
