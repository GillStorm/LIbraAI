const API_URL = import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`;

// Token and Session helpers
export const getStoredToken = () => localStorage.getItem('libra_token');
export const getStoredUser = () => {
    try {
        const u = localStorage.getItem('libra_user');
        return u ? JSON.parse(u) : null;
    } catch {
        return null;
    }
};

export const setAuthSession = (token, user) => {
    localStorage.setItem('libra_token', token);
    localStorage.setItem('libra_user', JSON.stringify(user));
};

export const clearAuthSession = () => {
    localStorage.removeItem('libra_token');
    localStorage.removeItem('libra_user');
};

const authHeaders = () => {
    const token = getStoredToken();
    return token ? { 'Authorization': `Bearer ${token}` } : {};
};

// Generic fetch wrapper
async function apiRequest(endpoint, options = {}) {
    const headers = {
        ...authHeaders(),
        ...(options.headers || {})
    };

    const controller = new AbortController();
    const timeoutMs = options.timeoutMs || 30000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
        response = await fetch(`${API_URL}${endpoint}`, {
            ...options,
            headers,
            signal: options.signal || controller.signal
        });
    } catch (networkErr) {
        clearTimeout(timer);
        if (networkErr.name === 'AbortError') {
            throw new Error(`Request to ${endpoint} timed out after ${timeoutMs / 1000}s. Please try again.`);
        }
        throw new Error(`Cannot reach the LibraAI backend at ${API_URL}. Verify the FastAPI server is running.`);
    }
    clearTimeout(timer);

    if (!response.ok) {
        let errorMsg = `Request failed (${response.status})`;
        try {
            const errData = await response.json();
            errorMsg = errData.detail || errData.message || errorMsg;
        } catch {
            // Ignore JSON parse error on non-json error responses
        }
        if (response.status === 401) {
            clearAuthSession();
            window.dispatchEvent(new CustomEvent('libra:auth-expired'));
            errorMsg = 'Your session has expired. Please sign in again.';
        }
        const err = new Error(errorMsg);
        err.status = response.status;
        throw err;
    }

    return response.json();
}

// ================= AUTH API =================
export const login = async (email, password) => {
    const formData = new URLSearchParams();
    formData.append('username', email);
    formData.append('password', password);

    const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData,
    });

    if (!response.ok) {
        let msg = 'Login failed';
        try {
            const err = await response.json();
            msg = err.detail || msg;
        } catch {}
        throw new Error(msg);
    }

    const data = await response.json();
    setAuthSession(data.access_token, {
        id: data.user_id,
        name: data.name,
        role: data.role,
        email: email
    });
    return data;
};

export const register = async (userData) => {
    return apiRequest('/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData)
    });
};

export const getMe = async () => apiRequest('/auth/me');
export const getUsers = async () => apiRequest('/auth/users');

// ================= BOOKS API =================
export const getBooks = async (params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.category_id) query.append('category_id', params.category_id);
    if (params.author_id) query.append('author_id', params.author_id);
    if (params.available_only) query.append('available_only', 'true');
    if (params.limit) query.append('limit', params.limit);

    return apiRequest(`/books/?${query.toString()}`);
};

export const getBookDetail = async (bookId) => apiRequest(`/books/${bookId}`);
export const getCategories = async () => apiRequest('/books/categories');
export const getAuthors = async () => apiRequest('/books/authors');

export const createBook = async (bookData) => {
    return apiRequest('/books/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookData)
    });
};

export const updateBook = async (bookId, bookData) => {
    return apiRequest(`/books/${bookId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookData)
    });
};

export const deleteBook = async (bookId) => {
    return apiRequest(`/books/${bookId}`, { method: 'DELETE' });
};

export const addBookCopy = async (bookId, copyData) => {
    return apiRequest(`/books/${bookId}/copies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(copyData)
    });
};

// ================= CIRCULATION API =================
export const borrowBook = async (bookId, dueDays = 14) => {
    return apiRequest('/circulation/borrow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: bookId, due_days: dueDays })
    });
};

export const returnBook = async (transactionId) => {
    return apiRequest(`/circulation/return/${transactionId}`, { method: 'POST' });
};

export const getMyLoans = async (activeOnly = false) => {
    return apiRequest(`/circulation/my-loans?active_only=${activeOnly}`);
};

export const getAllLoans = async (activeOnly = false) => {
    return apiRequest(`/circulation/all-loans?active_only=${activeOnly}`);
};

export const getOverdueLoans = async () => apiRequest('/circulation/overdue');

export const reserveBook = async (bookId) => {
    return apiRequest('/circulation/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ book_id: bookId })
    });
};

export const getMyReservations = async () => apiRequest('/circulation/my-reservations');
export const getAllReservations = async () => apiRequest('/circulation/reservations');

export const cancelReservation = async (reservationId) => {
    return apiRequest(`/circulation/reservations/${reservationId}/cancel`, { method: 'POST' });
};

export const getMyFines = async () => apiRequest('/circulation/my-fines');
export const getAllFines = async (unpaidOnly = false) => {
    return apiRequest(`/circulation/fines?unpaid_only=${unpaidOnly}`);
};

export const payFine = async (fineId) => {
    return apiRequest(`/circulation/fines/${fineId}/pay`, { method: 'POST' });
};

// ================= RESEARCH PAPERS API =================
export const getDomains = async () => apiRequest('/papers/domains');
export const getTopics = async (domainId = null) => {
    const query = domainId ? `?domain_id=${domainId}` : '';
    return apiRequest(`/papers/topics${query}`);
};

export const getPapers = async (params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.domain_id) query.append('domain_id', params.domain_id);
    if (params.year) query.append('year', params.year);
    if (params.paper_type) query.append('paper_type', params.paper_type);
    if (params.access_level) query.append('access_level', params.access_level);
    query.append('limit', params.limit || 200);

    return apiRequest(`/papers/?${query.toString()}`);
};

export const getPaperDetail = async (paperId) => apiRequest(`/papers/${paperId}`);

export const semanticSearch = async (query, filters = {}) => {
    const params = new URLSearchParams();
    params.append('query', query);
    if (filters.year_min) params.append('year_min', filters.year_min);
    if (filters.domain_id) params.append('domain_id', filters.domain_id);
    params.append('limit', filters.limit || 10);

    return apiRequest(`/papers/search?${params.toString()}`);
};

export const uploadPaper = async (formData) => {
    const token = getStoredToken();
    const headers = token ? { 'Authorization': `Bearer ${token}` } : {};

    const response = await fetch(`${API_URL}/papers/upload`, {
        method: 'POST',
        headers,
        body: formData
    });

    if (!response.ok) {
        let msg = 'Upload failed';
        try {
            const err = await response.json();
            msg = err.detail || msg;
        } catch {}
        throw new Error(msg);
    }
    return response.json();
};

export const uploadPaperWithProgress = (formData, onProgress) => {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${API_URL}/papers/upload`);

        const token = getStoredToken();
        if (token) {
            xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        }

        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && typeof onProgress === 'function') {
                const percent = Math.round((event.loaded / event.total) * 100);
                onProgress(percent);
            }
        };

        xhr.onload = () => {
            let parsed = null;
            try {
                parsed = JSON.parse(xhr.responseText);
            } catch {}

            if (xhr.status >= 200 && xhr.status < 300) {
                resolve(parsed);
            } else {
                reject(new Error((parsed && (parsed.detail || parsed.message)) || `Upload failed (${xhr.status})`));
            }
        };

        xhr.onerror = () => reject(new Error('Network error during document upload.'));
        xhr.send(formData);
    });
};

export const recordPaperInteraction = async (paperId, interactionType) => {
    return apiRequest(`/papers/${paperId}/interact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paper_id: paperId, interaction_type: interactionType })
    });
};

export const removeSavedPaper = async (paperId) => {
    return apiRequest(`/papers/${paperId}/save`, { method: 'DELETE' });
};

export const getSavedPapers = async () => apiRequest('/papers/saved');
export const getPaperDownloadUrl = (paperId) => `${API_URL}/papers/${paperId}/download`;

export const accessPaperDocument = async (paper) => {
    // External arXiv or web URL: still verify access rules if needed via backend or open directly for PUBLIC
    if (paper.document_url && paper.document_url.startsWith('http') && (!paper.access_level || paper.access_level === 'PUBLIC')) {
        window.open(paper.document_url, '_blank', 'noopener,noreferrer');
        return;
    }

    const response = await fetch(`${API_URL}/papers/${paper.id}/download`, {
        headers: { ...authHeaders() }
    });

    if (!response.ok) {
        let errorMsg = `Document access denied (${response.status})`;
        try {
            const errData = await response.json();
            errorMsg = errData.detail || errorMsg;
        } catch {}
        throw new Error(errorMsg);
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
        const payload = await response.json();
        if (payload.document_url) {
            window.open(payload.document_url, '_blank', 'noopener,noreferrer');
            return;
        }
    }

    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
    setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60000);
};

// ================= RECOMMENDATIONS & INTERESTS =================
export const getRecommendations = async () => apiRequest('/recommendations/');
export const getUserInterests = async () => apiRequest('/recommendations/interests');

export const addUserInterest = async (interestData) => {
    return apiRequest('/recommendations/interests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(interestData)
    });
};

export const deleteUserInterest = async (interestId) => {
    return apiRequest(`/recommendations/interests/${interestId}`, { method: 'DELETE' });
};

// ================= ANALYTICS =================
export const getAnalyticsSummary = async () => apiRequest('/analytics/summary');
export const getDomainAnalytics = async () => apiRequest('/analytics/domains');

// ================= KNOWLEDGE DOMAINS (MILESTONES 3–5) =================
export const getKnowledgeDomains = async (params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.append('search', params.search);
    if (params.sort) query.append('sort', params.sort);
    if (params.include_inactive) query.append('include_inactive', 'true');
    const qs = query.toString();
    return apiRequest(`/domains/${qs ? `?${qs}` : ''}`);
};

export const getKnowledgeDomainDetail = async (domainId, params = {}) => {
    const query = new URLSearchParams();
    if (params.approved_only) query.append('approved_only', 'true');
    if (params.include_rejected) query.append('include_rejected', 'true');
    const qs = query.toString();
    return apiRequest(`/domains/${domainId}${qs ? `?${qs}` : ''}`);
};

export const createKnowledgeDomain = async (payload) => {
    return apiRequest('/domains/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
};

export const updateKnowledgeDomain = async (domainId, payload) => {
    return apiRequest(`/domains/${domainId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
};

export const archiveKnowledgeDomain = async (domainId) => {
    return apiRequest(`/domains/${domainId}`, { method: 'DELETE' });
};

export const getDomainReviewQueue = async (params = {}) => {
    const query = new URLSearchParams();
    if (params.review_status) query.append('review_status', params.review_status);
    if (params.domain_id) query.append('domain_id', params.domain_id);
    if (params.resource_type) query.append('resource_type', params.resource_type);
    if (params.limit) query.append('limit', params.limit);
    const qs = query.toString();
    return apiRequest(`/domains/admin/review-queue${qs ? `?${qs}` : ''}`);
};

export const assignBookToDomain = async (domainId, payload) => {
    return apiRequest(`/domains/${domainId}/books`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
};

export const updateBookDomainMapping = async (domainId, bookId, payload) => {
    return apiRequest(`/domains/${domainId}/books/${bookId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
};

export const removeBookFromDomain = async (domainId, bookId) => {
    return apiRequest(`/domains/${domainId}/books/${bookId}`, { method: 'DELETE' });
};

export const assignPaperToDomain = async (domainId, payload) => {
    return apiRequest(`/domains/${domainId}/papers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
};

export const updatePaperDomainMapping = async (domainId, paperId, payload) => {
    return apiRequest(`/domains/${domainId}/papers/${paperId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
};

export const removePaperFromDomain = async (domainId, paperId) => {
    return apiRequest(`/domains/${domainId}/papers/${paperId}`, { method: 'DELETE' });
};

export const getDomainsForBook = async (bookId) => apiRequest(`/domains/by-book/${bookId}`);
export const getDomainsForPaper = async (paperId) => apiRequest(`/domains/by-paper/${paperId}`);

// ================= UNIFIED DISCOVERY & ADVANCED (MILESTONES 6 & 9) =================
export const unifiedSearch = async (query, filters = {}) => {
    const params = new URLSearchParams();
    params.append('query', query);
    if (filters.domain_id) params.append('domain_id', filters.domain_id);
    if (filters.resource_type) params.append('resource_type', filters.resource_type);
    if (filters.year) params.append('year', filters.year);
    if (filters.year_min) params.append('year_min', filters.year_min);
    params.append('page', filters.page || 1);
    params.append('page_size', filters.page_size || 12);
    return apiRequest(`/discovery/search?${params.toString()}`);
};

export const getSearchHistory = async (limit = 15) => apiRequest(`/discovery/search-history?limit=${limit}`);

export const comparePapers = async (paperA, paperB) => {
    return apiRequest(`/discovery/compare?paper_a=${paperA}&paper_b=${paperB}`);
};

export const getKnowledgeGraph = async (params = {}) => {
    const query = new URLSearchParams();
    if (params.domain_id) query.append('domain_id', params.domain_id);
    if (params.max_papers) query.append('max_papers', params.max_papers);
    const qs = query.toString();
    return apiRequest(`/discovery/graph${qs ? `?${qs}` : ''}`);
};

export const askResearchAssistant = async (payload) => {
    return apiRequest('/discovery/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
};

// ================= AI KNOWLEDGE PATHWAYS (MILESTONE 7) =================
export const getPathways = async (domainId = null) => {
    const qs = domainId ? `?domain_id=${domainId}` : '';
    return apiRequest(`/pathways/${qs}`);
};

export const getDomainPathway = async (domainId) => apiRequest(`/pathways/domain/${domainId}`);
export const getMyPathways = async () => apiRequest('/pathways/my');
export const getPathwayDetail = async (pathwayId) => apiRequest(`/pathways/${pathwayId}`);

export const savePathway = async (pathwayId) => {
    return apiRequest(`/pathways/${pathwayId}/save`, { method: 'POST' });
};

export const unsavePathway = async (pathwayId) => {
    return apiRequest(`/pathways/${pathwayId}/save`, { method: 'DELETE' });
};

export const setPathwayStepCompleted = async (pathwayId, stepId, completed = true) => {
    return apiRequest(`/pathways/${pathwayId}/steps/${stepId}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed })
    });
};

// ================= DOMAIN PREFERENCES & UNIFIED RECS (MILESTONE 8) =================
export const getDomainPreferences = async () => apiRequest('/recommendations/domain-preferences');

export const addDomainPreference = async (domainId) => {
    return apiRequest('/recommendations/domain-preferences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain_id: domainId })
    });
};

export const deleteDomainPreference = async (domainId) => {
    return apiRequest(`/recommendations/domain-preferences/${domainId}`, { method: 'DELETE' });
};

export const getUnifiedRecommendations = async (domainId = null) => {
    const qs = domainId ? `?domain_id=${domainId}` : '';
    return apiRequest(`/recommendations/unified${qs}`);
};
