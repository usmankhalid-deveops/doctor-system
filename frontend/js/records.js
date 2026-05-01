/**
 * HealthCare+ Health Records Module
 * Handles fetching, uploading, deleting, filtering, and downloading health records
 * Uses the auth.js module for authenticated API requests
 */

// API endpoints
const RECORDS_API = '/records';

/**
 * Fetch all health records for the current user (patient)
 * Doctors can fetch records for a specific patient (by patientId)
 * @param {object} filters - Optional filters (type, dateFrom, dateTo, patientId)
 * @returns {Promise<Array>}
 */
async function fetchHealthRecords(filters = {}) {
    try {
        let url = RECORDS_API;
        const queryParams = new URLSearchParams();
        
        if (filters.type) queryParams.append('type', filters.type);
        if (filters.dateFrom) queryParams.append('dateFrom', filters.dateFrom);
        if (filters.dateTo) queryParams.append('dateTo', filters.dateTo);
        if (filters.patientId) queryParams.append('patientId', filters.patientId);
        if (filters.limit) queryParams.append('limit', filters.limit);
        
        if (queryParams.toString()) {
            url += `?${queryParams.toString()}`;
        }
        
        const response = await window.auth.apiRequest(url);
        const data = await response.json();
        return data.records || [];
    } catch (error) {
        console.error('Error fetching health records:', error);
        throw error;
    }
}

/**
 * Fetch a single health record by ID
 * @param {number|string} recordId
 * @returns {Promise<object>}
 */
async function fetchHealthRecordById(recordId) {
    try {
        const response = await window.auth.apiRequest(`${RECORDS_API}/${recordId}`);
        const data = await response.json();
        return data.record;
    } catch (error) {
        console.error('Error fetching health record:', error);
        throw error;
    }
}

/**
 * Upload a new health record
 * Uses FormData for file upload
 * @param {FormData} formData - Contains title, type, date, doctor, description, file
 * @returns {Promise<object>}
 */
async function uploadHealthRecord(formData) {
    try {
        const token = window.auth.getToken();
        const response = await fetch(`${window.auth.API_BASE_URL || 'http://localhost:5000/api'}${RECORDS_API}`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`
                // Do NOT set Content-Type - browser sets it with boundary for FormData
            },
            body: formData
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Upload failed');
        }
        return data.record;
    } catch (error) {
        console.error('Error uploading health record:', error);
        throw error;
    }
}

/**
 * Delete a health record
 * @param {number|string} recordId
 * @returns {Promise<object>}
 */
async function deleteHealthRecord(recordId) {
    try {
        const response = await window.auth.apiRequest(`${RECORDS_API}/${recordId}`, {
            method: 'DELETE'
        });
        
        const data = await response.json();
        if (!response.ok) {
            throw new Error(data.error || 'Deletion failed');
        }
        return data;
    } catch (error) {
        console.error('Error deleting health record:', error);
        throw error;
    }
}

/**
 * Download a health record file
 * @param {number|string} recordId
 * @param {string} filename - Suggested filename
 */
async function downloadHealthRecord(recordId, filename) {
    try {
        const token = window.auth.getToken();
        const response = await fetch(`${window.auth.API_BASE_URL || 'http://localhost:5000/api'}${RECORDS_API}/${recordId}/download`, {
            headers: {
                'Authorization': `Bearer ${token}`
            }
        });
        
        if (!response.ok) {
            throw new Error('Download failed');
        }
        
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename || `health_record_${recordId}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
    } catch (error) {
        console.error('Error downloading health record:', error);
        throw error;
    }
}

/**
 * Get human-readable type label
 * @param {string} type - e.g., 'prescription', 'lab', 'diagnosis'
 * @returns {string}
 */
function getRecordTypeLabel(type) {
    const labels = {
        'prescription': 'Prescription',
        'lab': 'Lab Report',
        'diagnosis': 'Diagnosis'
    };
    return labels[type] || type;
}

/**
 * Get icon class for record type
 * @param {string} type
 * @returns {string}
 */
function getRecordTypeIcon(type) {
    const icons = {
        'prescription': 'fa-prescription-bottle',
        'lab': 'fa-flask',
        'diagnosis': 'fa-stethoscope'
    };
    return icons[type] || 'fa-file-medical';
}

/**
 * Format record for display
 * @param {object} record
 * @returns {object}
 */
function formatRecordForDisplay(record) {
    return {
        ...record,
        formattedDate: new Date(record.record_date || record.date).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric'
        }),
        typeLabel: getRecordTypeLabel(record.type),
        typeIcon: getRecordTypeIcon(record.type)
    };
}

/**
 * Render health records into a container
 * @param {Array} records - List of records
 * @param {string} containerId - HTML element ID
 * @param {object} callbacks - { onDelete, onDownload, onViewDetails }
 */
function renderHealthRecords(records, containerId, callbacks = {}) {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    if (!records || records.length === 0) {
        container.innerHTML = '<div class="empty-state"><i class="fas fa-folder-open"></i><p>No health records found.</p></div>';
        return;
    }
    
    const html = records.map(record => {
        const formatted = formatRecordForDisplay(record);
        let actionsHtml = '';
        
        if (callbacks.onDownload) {
            actionsHtml += `<button class="btn-outline btn-sm" data-id="${record.id}" data-action="download"><i class="fas fa-download"></i> Download</button>`;
        }
        if (callbacks.onDelete) {
            actionsHtml += `<button class="btn-danger btn-sm" data-id="${record.id}" data-action="delete"><i class="fas fa-trash"></i> Delete</button>`;
        }
        if (callbacks.onViewDetails) {
            actionsHtml += `<button class="btn-outline btn-sm" data-id="${record.id}" data-action="details">Details</button>`;
        }
        
        return `
            <div class="record-card" data-id="${record.id}">
                <div class="record-info">
                    <div class="record-title">
                        <i class="fas ${formatted.typeIcon}"></i> ${record.title}
                        <span class="badge badge-${record.type}">${formatted.typeLabel}</span>
                    </div>
                    <div class="record-meta">
                        <span><i class="far fa-calendar-alt"></i> ${formatted.formattedDate}</span>
                        ${record.doctor_name || record.doctor ? `<span><i class="fas fa-user-md"></i> ${record.doctor_name || record.doctor}</span>` : ''}
                    </div>
                    <div class="record-description">
                        ${record.description || 'No description provided.'}
                    </div>
                </div>
                <div class="record-actions">
                    ${actionsHtml}
                </div>
            </div>
        `;
    }).join('');
    
    container.innerHTML = html;
    
    // Attach event listeners
    container.querySelectorAll('[data-action]').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const action = btn.dataset.action;
            const id = parseInt(btn.dataset.id);
            const record = records.find(r => r.id === id);
            
            switch (action) {
                case 'delete':
                    if (callbacks.onDelete) {
                        if (confirm('Are you sure you want to delete this record?')) {
                            await callbacks.onDelete(id);
                        }
                    }
                    break;
                case 'download':
                    if (callbacks.onDownload) {
                        callbacks.onDownload(id, record?.title || `record_${id}`);
                    }
                    break;
                case 'details':
                    if (callbacks.onViewDetails) callbacks.onViewDetails(id);
                    break;
            }
        });
    });
}

/**
 * Filter records by type (client-side helper)
 * @param {Array} records
 * @param {string} type - 'all', 'prescription', 'lab', 'diagnosis'
 * @returns {Array}
 */
function filterRecordsByType(records, type) {
    if (type === 'all') return records;
    return records.filter(record => record.type === type);
}

/**
 * Create FormData for record upload
 * @param {object} data - { title, type, date, doctor, description, file }
 * @returns {FormData}
 */
function createRecordFormData(data) {
    const formData = new FormData();
    formData.append('title', data.title);
    formData.append('type', data.type);
    if (data.date) formData.append('date', data.date);
    if (data.doctor) formData.append('doctor', data.doctor);
    if (data.description) formData.append('description', data.description);
    if (data.file) formData.append('file', data.file);
    return formData;
}

// Export for global use
window.records = {
    fetchHealthRecords,
    fetchHealthRecordById,
    uploadHealthRecord,
    deleteHealthRecord,
    downloadHealthRecord,
    getRecordTypeLabel,
    getRecordTypeIcon,
    formatRecordForDisplay,
    renderHealthRecords,
    filterRecordsByType,
    createRecordFormData
};