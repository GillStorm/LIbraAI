const API_URL = 'http://localhost:8000';

export const login = async (email, password) => {
    const formData = new URLSearchParams();
    formData.append('username', email);
    formData.append('password', password);
    
    const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData,
    });
    
    if (!response.ok) throw new Error('Login failed');
    return response.json();
};

export const semanticSearch = async (query) => {
    const response = await fetch(`${API_URL}/papers/search?query=${encodeURIComponent(query)}`);
    if (!response.ok) throw new Error('Search failed');
    return response.json();
};

export const getBooks = async () => {
    const response = await fetch(`${API_URL}/books/`);
    if (!response.ok) throw new Error('Failed to fetch books');
    return response.json();
};
