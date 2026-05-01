/**
 * HealthCare+ Authentication Module
 * Handles login, registration, logout, token management, and API calls
 * Backend API expected at http://localhost:5000/api
 */

// API base URL – change to your actual backend URL
const API_BASE_URL = 'http://localhost:5000/api';

// Storage keys
const TOKEN_KEY = 'healthcare_token';
const USER_KEY = 'healthcare_user';

/**
 * Store authentication data
 * @param {string} token - JWT token
 * @param {object} user - User object (id, name, role, etc.)
 */
function setAuthData(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * Clear authentication data (logout)
 */
function clearAuthData() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
}

/**
 * Get stored JWT token
 * @returns {string|null}
 */
function getToken() {
    return localStorage.getItem(TOKEN_KEY);
}

/**
 * Get stored user data
 * @returns {object|null}
 */
function getUser() {
    const userStr = localStorage.getItem(USER_KEY);
    return userStr ? JSON.parse(userStr) : null;
}

/**
 * Check if user is logged in
 * @returns {boolean}
 */
function isLoggedIn() {
    return !!getToken();
}

/**
 * Get user role (patient, doctor, admin)
 * @returns {string|null}
 */
function getUserRole() {
    const user = getUser();
    return user ? user.role : null;
}

/**
 * Redirect user based on their role
 */
function redirectToDashboard() {
    const role = getUserRole();
    switch (role) {
        case 'patient':
            window.location.href = '/patient/dashboard.html';
            break;
        case 'doctor':
            window.location.href = '/doctor/dashboard.html';
            break;
        case 'admin':
            window.location.href = '/admin/dashboard.html';
            break;
        default:
            window.location.href = '/login.html';
    }
}

/**
 * Make authenticated API request
 * @param {string} endpoint - API endpoint (e.g., '/appointments')
 * @param {object} options - Fetch options (method, body, etc.)
 * @returns {Promise<Response>}
 */
async function apiRequest(endpoint, options = {}) {
    const url = `${API_BASE_URL}${endpoint}`;
    const token = getToken();
    
    const headers = {
        'Content-Type': 'application/json',
        ...options.headers
    };
    
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }
    
    const config = {
        ...options,
        headers
    };
    
    try {
        const response = await fetch(url, config);
        
        // If unauthorized (401) or forbidden (403), clear auth and redirect to login
        if (response.status === 401 || response.status === 403) {
            clearAuthData();
            window.location.href = '/login.html';
            throw new Error('Session expired. Please login again.');
        }
        
        return response;
    } catch (error) {
        console.error('API request failed:', error);
        throw error;
    }
}

/**
 * User login
 * @param {string} email - User email
 * @param {string} password - User password
 * @param {string} role - User role (patient, doctor, admin)
 * @returns {Promise<object>}
 */
async function login(email, password, role) {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, role })
    });
    
    const data = await response.json();
    
    if (!response.ok) {
        throw new Error(data.error || 'Login failed');
    }
    
    // Store token and user data
    setAuthData(data.token, data.user);
    return data;
}

/**
 * User registration (patient or doctor)
 * @param {object} userData - User details (name, email, password, phone, role, etc.)
 * @returns {Promise<object>}
 */
async function register(userData) {
    const response = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData)
    });
    
    const data = await response.json();
    
    if (!response.ok) {
        throw new Error(data.error || 'Registration failed');
    }
    
    return data;
}

/**
 * Logout user
 */
function logout() {
    clearAuthData();
    window.location.href = '/login.html';
}

/**
 * Check if token is expired (simple JWT decode)
 * @returns {boolean}
 */
function isTokenExpired() {
    const token = getToken();
    if (!token) return true;
    
    try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        const exp = payload.exp * 1000; // convert to milliseconds
        return Date.now() >= exp;
    } catch (e) {
        return true;
    }
}

/**
 * Auto-refresh token (if backend supports refresh tokens)
 * Placeholder – implement based on your backend
 */
async function refreshToken() {
    // Implement refresh token logic if your backend supports it
    console.warn('Token refresh not implemented');
}

/**
 * Attach auth header to fetch (for use in other modules)
 * @param {object} options - Fetch options
 * @returns {object}
 */
function addAuthHeader(options = {}) {
    const token = getToken();
    if (!token) return options;
    
    return {
        ...options,
        headers: {
            ...options.headers,
            'Authorization': `Bearer ${token}`
        }
    };
}

// Export functions for use in other scripts (if using modules)
// For browser global scope, attach to window
window.auth = {
    login,
    register,
    logout,
    getToken,
    getUser,
    getUserRole,
    isLoggedIn,
    isTokenExpired,
    redirectToDashboard,
    apiRequest,
    addAuthHeader,
    clearAuthData,
    setAuthData
};

// Optional: If the page is login/register, auto-redirect if already logged in
// (You can enable this if needed)
// if (window.location.pathname.includes('login.html') || window.location.pathname.includes('register.html')) {
//     if (isLoggedIn() && !isTokenExpired()) {
//         redirectToDashboard();
//     }
// }